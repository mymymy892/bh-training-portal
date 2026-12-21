/* What came in: a daily snapshot on Today (Ms. Orr, Dec 21, 2026), so nobody has to keep up with another email.
   Finished trainings and uploaded documents, by home, for today, yesterday and the last 7 days, and whether the Trackers were updated.
   Counted by when it reached the portal, so a training taken last week and recorded today shows today. */
(function(){
"use strict";
let ROWS=null,LOGS={},RUN=null,ERR="",tab="",seq=0,timer=null;
const c=()=>BHC.client();const ttl=x=>{const i=(window.CERT_INFO||{})[x.course_code];if(i&&i.head&&!/^(TST|T3C)/.test(x.course_code))return i.head;const k=CAT.find(z=>z.code===x.course_code);return k?k.title:x.course_title||x.course_code};
const day=v=>window.BH_REMIND.ymd(new Date(v));
const back=n=>{const[a,b,d]=day(Date.now()).split("-").map(Number);return new Date(Date.UTC(a,b-1,d-n,12)).toISOString().slice(0,10)};
const time=v=>new Date(v).toLocaleTimeString("en-US",{timeZone:"America/Chicago",hour:"numeric",minute:"2-digit"});
const md=s=>new Date(String(s).slice(0,10)+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric"});
/* trainings that have a row on the Trackers */
const ONTRK=new Set(["HT","PAPH","SP","ASK","CC","CYB","EC","SCPC","ITP","MC","DFPS-MR","DFPS-PM","DFPS-TIC","DFPS-NOR","DFPS-SA","CPR","TST-Q"]);
async function fetchAll(){const since=new Date(Date.now()-8*864e5).toISOString();const out=[];ERR="";const jobs=[];
 if(can("view_training")){
  jobs.push(c().from("completions").select("id,user_id,course_code,course_title,completed_at,created_at,source,file_path").eq("voided",false).gte("created_at",since).order("created_at",{ascending:false}).limit(1000).then(r=>{if(r.error)throw r.error;(r.data||[]).forEach(x=>{const p=PEOPLE.find(z=>z.id===x.user_id);if(p&&!seesPerson(p))return;
   out.push({k:"t",ref:"c:"+x.id,at:x.created_at,home:homeName(p),who:p?(p.full_name||p.email):"A caregiver",email:p?p.email||"":"",what:ttl(x),on:x.completed_at,code:x.course_code,by:x.source==="live"||x.source==="upload"})})}));
  jobs.push(c().from("legacy_training").select("id,person_name,home_label,course_code,course_title,completed_on,added_at").eq("voided",false).eq("source","staff entry").gte("added_at",since).limit(1000).then(r=>{if(r.error)throw r.error;(r.data||[]).forEach(x=>{const p=PEOPLE.find(z=>nm(z.full_name||"")===nm(x.person_name));
   out.push({k:"t",ref:"l:"+x.id,at:x.added_at,home:p?homeName(p):x.home_label||"Benevolent House staff",who:x.person_name,email:p?p.email||"":"",what:ttl(x),on:x.completed_on+"T12:00:00",code:x.course_code,by:true})})}))}
 if(can("manage_families"))jobs.push(c().from("doc_uploads").select("id,home_label,home_key,item,status,submitted_at,reviewed_at,reviewed_name,new_due").neq("status","replaced").or(`submitted_at.gte.${since},reviewed_at.gte.${since}`).limit(1000).then(r=>{if(r.error)throw r.error;(r.data||[]).forEach(x=>out.push({k:"d",ref:"d:"+x.id,at:x.submitted_at,home:x.home_label||x.home_key,what:x.item,st:x.status,rev:x.reviewed_at,revBy:x.reviewed_name,due:x.new_due}))}));
 const done=await Promise.allSettled(jobs);const bad=done.find(x=>x.status==="rejected");if(bad)ERR=(bad.reason&&bad.reason.message)||"unknown";
 const[l,s]=await Promise.all([out.length?c().from("tracker_log").select("ref,status,detail,new_due").in("ref",out.map(x=>x.ref).slice(0,400)):{data:[]},c().rpc("tracker_status")]);
 LOGS={};((l&&l.data)||[]).forEach(x=>LOGS[x.ref]=x);RUN=s&&s.data||null;
 return out.sort((a,b)=>b.at.localeCompare(a.at))}
function homeName(p){if(!p)return "Other";const a=APPROVED.find(x=>x.email===(p.email||"").toLowerCase());if(a&&a.access!=="caregiver")return "Benevolent House staff";return (a&&a.home_label)||p.home_label||"Benevolent House staff"}
const fresh=()=>RUN&&RUN.ran_at&&Date.now()-new Date(RUN.ran_at)<3*36e5&&!RUN.problem;
function trk(x){const l=LOGS[x.ref];
 if(x.k==="t"&&!ONTRK.has(x.code))return "";
 if(x.k==="d"&&x.st!=="accepted")return "";
 if(l&&l.status==="check")return `<span class="pill due">Update the Trackers by hand</span>${l.detail?`<br><span class="small muted">${esc(l.detail)}</span>`:""}`;
 if(l)return `<span class="pill ok">Trackers updated</span>${l.new_due?`<br><span class="small muted">Next due ${esc(fmtYmd(l.new_due))}</span>`:""}`;
 return fresh()&&Date.now()-new Date(x.rev||x.at)<36e5?`<span class="small muted">Trackers updating</span>`:""}
function line(x,wide){const when=(wide?md(day(x.at))+", ":"")+time(x.at);
 const what=x.k==="t"?`${x.email?`<a href="#" data-pname="${esc(x.email)}" data-pn="${esc(x.who)}">${esc(x.who)}</a>`:`<b>${esc(x.who)}</b>`} finished <b>${esc(x.what)}</b>${day(x.on)!==day(x.at)?` <span class="small muted">(training date ${esc(md(day(x.on)))})</span>`:""}`
  :x.st==="submitted"?`Uploaded <b>${esc(x.what)}</b> <button type="button" class="btn sm noprint" data-fnrev="1">Review</button>`
  :x.st==="returned"?`<b>${esc(x.what)}</b> was sent back to the family`:`<b>${esc(x.what)}</b> is on file${x.revBy?` <span class="small muted">(${esc(x.revBy)})</span>`:""}`;
 return `<li class="fn-r"><div>${what}<br><span class="small muted">${esc(when)}</span></div><div class="fn-t">${trk(x)}</div></li>`}
function draw(){const el=document.getElementById("finished");if(!el)return;
 const css=`<style>.fn-h{margin:16px 0 4px;font-size:1rem}.fn-l{list-style:none;margin:0;padding:0}.fn-r{display:flex;justify-content:space-between;gap:6px 18px;flex-wrap:wrap;padding:9px 0;border-top:1px solid var(--line)}.fn-r>div:first-child{flex:1 1 280px;min-width:0}.fn-t:empty{display:none}</style>`;
 const wrap=b=>`${css}<div class="card" id="fnCard"><h2 style="margin-top:0">What came in</h2>${b}</div>`;
 if(!ROWS){el.innerHTML=wrap(`<p class="muted" style="margin:0">Loading…</p>`);return}
 const t=back(0),y=back(1),w=back(6);const T=[["t","Today",x=>day(x.at)===t],["y","Yesterday",x=>day(x.at)===y],["w","Last 7 days",x=>day(x.at)>=w]];
 if(!tab)tab=(T.find(z=>ROWS.some(z[2]))||T[0])[0];
 const cur=T.find(z=>z[0]===tab),L=ROWS.filter(cur[2]),by={};L.forEach(x=>(by[x.home]=by[x.home]||[]).push(x));
 const n=k=>L.filter(x=>x.k===k).length,pl=(a,s)=>a+" "+s+(a===1?"":"s"),rv=ROWS.filter(x=>x.k==="d"&&x.st==="submitted").length;
 const run=RUN&&RUN.ran_at;
 const foot=!run?"":fresh()?`<p class="small muted" style="margin:12px 0 0">The Trackers update on their own. Last checked ${esc(day(run)===t?"today":md(day(run)))} at ${esc(time(run))}.</p>`
  :`<p class="small" style="margin:12px 0 0;border-left:4px solid var(--amber);padding-left:10px"><b>The Trackers have not updated on their own since ${esc(md(day(run)))}, ${esc(time(run))}.</b> ${RUN.problem?"The last try stopped: "+esc(RUN.problem)+". ":""}Until this clears, check the Trackers dates for anything listed here.</p>`;
 el.innerHTML=wrap(`<p class="small muted" style="margin:0">Trainings finished and documents uploaded, by home.</p>
 <div class="tabs" role="tablist" aria-label="Which days">${T.map(([k,l,f])=>`<button type="button" role="tab" aria-selected="${k===tab}" data-fn="${k}">${l} (${ROWS.filter(f).length})</button>`).join("")}</div>
 ${ERR?`<p class="small" style="color:var(--red)">Some of this could not load (${esc(ERR)}). Refresh the page to try again.</p>`:""}
 ${L.length?`<p style="margin:0"><b>${[n("t")?pl(n("t"),"training")+" finished":"",n("d")?pl(n("d"),"document"):""].filter(Boolean).join(" and ")}</b> from ${pl(Object.keys(by).length,"home").replace("homes","homes")}.${rv?` ${pl(rv,"document")} ${rv===1?"needs":"need"} review.`:""}</p>
 ${Object.keys(by).sort((a,b)=>a.localeCompare(b)).map(h=>`<h3 class="fn-h">${homesList().some(z=>z.home===h)?`<a href="#" data-fnh="${esc(h)}">${esc(h)}</a>`:esc(h)}</h3><ul class="fn-l">${by[h].map(x=>line(x,tab==="w")).join("")}</ul>`).join("")}`
 :`<p class="muted" style="margin:0">Nothing ${tab==="t"?"yet today":tab==="y"?"came in yesterday":"in the last 7 days"}.</p>`}${foot}`);
 el.querySelectorAll("[data-fn]").forEach(b=>b.onclick=()=>{tab=b.dataset.fn;draw();const f=document.querySelector(`#finished [data-fn="${tab}"]`);f&&f.focus()});
 el.querySelectorAll("[data-fnh]").forEach(a=>a.onclick=e=>{e.preventDefault();const x=homesList().find(z=>z.home===a.dataset.fnh);if(x)homeHistory(x)});
 el.querySelectorAll("[data-fnrev]").forEach(b=>b.onclick=()=>window.renderRenewals("rev"))}
window.renderFinished=async function(){const my=++seq;clearTimeout(timer);const el=document.getElementById("finished");if(!el)return;if(!can("view_training")&&!can("manage_families")){el.innerHTML="";return}
 draw();let r;try{r=await fetchAll()}catch(e){r=[];ERR=e.message}
 if(my!==seq)return;ROWS=r;draw();
 /* a dashboard left open stays current */
 timer=setTimeout(()=>{if(document.getElementById("finished"))window.renderFinished()},10*6e4)};
})();
