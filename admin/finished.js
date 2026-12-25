/* What came in: a daily snapshot on Today (Ms. Orr, Dec 21, 2026), so nobody has to keep up with another email.
   Finished trainings and uploaded documents, by home, for today, yesterday and the last 7 days, and whether the Trackers were updated.
   Counted by when it reached the portal, so a training taken last week and recorded today shows today. */
(function(){
"use strict";
let ROWS=null,LOGS={},RUN=null,ERR="",tab="",all=false,seq=0,timer=null;
const OPEN=new Set();const c=()=>BHC.client();const ttl=x=>{const i=(window.CERT_INFO||{})[x.course_code];if(i&&i.head&&!/^(TST|T3C)/.test(x.course_code))return i.head;const k=CAT.find(z=>z.code===x.course_code);return k?k.title:x.course_title||x.course_code};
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
 if(area("families"))jobs.push(c().from("doc_uploads").select("id,home_label,home_key,item,status,submitted_at,reviewed_at,reviewed_name,new_due").neq("status","replaced").or(`status.eq.submitted,submitted_at.gte.${since},reviewed_at.gte.${since}`).limit(1000).then(r=>{if(r.error)throw r.error;(r.data||[]).forEach(x=>out.push({k:"d",ref:"d:"+x.id,at:x.submitted_at,home:x.home_label||x.home_key,what:x.item,st:x.status,rev:x.reviewed_at,revBy:x.reviewed_name,due:x.new_due}))}));
 /* a child's appointment paperwork, plus anything still waiting for a hand change on the Trackers however old it is */
 if(area("children"))jobs.push((async()=>{const k=await c().from("tracker_log").select("ref").like("ref","k:%").eq("status","check").limit(200);const ids=((k&&k.data)||[]).map(x=>x.ref.slice(2)).filter(x=>/^\d+$/.test(x));
  const r=await c().from("child_records").select("id,placement_id,home_label,kind,other_kind,status,source,submitted_at,submitted_name,reviewed_at,reviewed_name,rec_key,next_due").or(`status.eq.submitted,submitted_at.gte.${since},reviewed_at.gte.${since}${ids.length?`,id.in.(${ids.join(",")})`:""}`).limit(1000);if(r.error)throw r.error;const L=r.data||[];if(!L.length)return;
  const p=await c().from("placements").select("id,child_name").in("id",[...new Set(L.map(x=>x.placement_id))]);if(p.error)throw p.error;const N=Object.fromEntries((p.data||[]).map(x=>[x.id,x.child_name]));
  L.forEach(x=>out.push({k:"c",id:x.id,ref:"k:"+x.id,at:x.submitted_at,home:x.home_label,what:(x.other_kind||(window.CR_KIND||{})[x.kind]||x.kind)+" paperwork for "+String(N[x.placement_id]||"a child").split(",").map(z=>z.trim()).reverse().join(" "),st:x.status,rev:x.reviewed_at,revBy:x.reviewed_name,rec:x.rec_key,due:x.next_due,staff:x.source==="staff"}))})());
 const done=await Promise.allSettled(jobs);const bad=done.find(x=>x.status==="rejected");if(bad)ERR=(bad.reason&&bad.reason.message)||"unknown";
 const[l,s]=await Promise.all([out.length?c().from("tracker_log").select("ref,status,detail,new_due").in("ref",out.map(x=>x.ref).slice(0,400)):{data:[]},c().rpc("tracker_status")]);
 LOGS={};((l&&l.data)||[]).forEach(x=>LOGS[x.ref]=x);RUN=s&&s.data||null;
 return out.sort((a,b)=>b.at.localeCompare(a.at))}
function homeName(p){if(!p)return "Other";const a=APPROVED.find(x=>x.email===(p.email||"").toLowerCase());if(a&&a.access!=="caregiver")return "Benevolent House staff";return (a&&a.home_label)||p.home_label||"Benevolent House staff"}
const fresh=()=>RUN&&RUN.ran_at&&Date.now()-new Date(RUN.ran_at)<3*36e5&&!RUN.problem;
/* families still applying have no row on the Trackers */
const appl=h=>{const x=homesList().find(z=>z.home===h);return !!x&&x.standing==="Applicant"};
/* where one item stands: "check" needs a person, "ok" is done, "wait" is within the hour, "" does not go on the Trackers */
function st(x){const l=LOGS[x.ref];if((x.k==="t"&&!ONTRK.has(x.code))||(x.k==="d"&&x.st!=="accepted")||(x.k==="c"&&(x.st!=="accepted"||!x.rec)))return "";
 if(l)return l.status==="check"?"check":"ok";return !appl(x.home)&&fresh()&&Date.now()-new Date(x.rev||x.at)<36e5?"wait":""}
const TAG={check:`<span class="pill due">Update the Trackers by hand</span>`,ok:`<span class="pill ok">Trackers updated</span>`,wait:`<span class="small muted">Trackers updating</span>`,"":""};
function trk(x){const l=LOGS[x.ref],k=st(x);return TAG[k]+(k==="check"&&l.detail?`<br><span class="small muted">${esc(l.detail)}</span>`:k==="ok"&&l.new_due?`<br><span class="small muted">Next due ${esc(fmtYmd(l.new_due))}</span>`:"")}
const pl=(a,w)=>a+" "+w+(a===1?"":"s");
function line(x,wide){const when=(wide?md(day(x.at))+", ":"")+time(x.at);
 const what=x.k==="t"?`${x.email?`<a href="#" data-pname="${esc(x.email)}" data-pn="${esc(x.who)}">${esc(x.who)}</a>`:`<b>${esc(x.who)}</b>`} finished <b>${esc(x.what)}</b>${day(x.on)!==day(x.at)?` <span class="small muted">(training date ${esc(md(day(x.on)))})</span>`:""}`
  :x.st==="submitted"?`<b>${esc(x.what)}</b> uploaded, waiting for review`
  :x.st==="returned"?`<b>${esc(x.what)}</b> was sent back to the family`:`<b>${esc(x.what)}</b> is on file${x.revBy?` <span class="small muted">(${esc(x.revBy)})</span>`:""}`;
 return `<li class="fn-r"><div>${what}<br><span class="small muted">${esc(when)}</span></div><div class="fn-t">${trk(x)}</div></li>`}
/* one line per home; select it for the names and dates */
function homeRow(h,L,wide){const n=k=>L.filter(x=>x.k===k||(k==="d"&&x.k==="c")).length,ks=L.map(st);const k=ks.includes("check")?"check":ks.includes("wait")?"wait":ks.includes("ok")?"ok":"";
 const sum=[n("t")?pl(n("t"),"training")+" finished":"",n("d")?pl(n("d"),"document"):""].filter(Boolean).join(", ");
 return `<details class="fn-d" data-fnd="${esc(h)}"${OPEN.has(h)?" open":""}><summary><span class="fn-s"><b>${esc(h)}</b><span>${sum}</span></span><span class="fn-t">${TAG[k]}</span></summary><ul class="fn-l">${L.map(x=>line(x,wide)).join("")}</ul>${homesList().some(z=>z.home===h)?`<p class="fn-o"><a href="#" data-fnh="${esc(h)}">Open this home's page</a></p>`:""}</details>`}
function draw(){const el=document.getElementById("finished");if(!el)return;const MAX=6;
 const css=`<style>.fn-l{list-style:none;margin:0;padding:0 0 0 22px}.fn-o{margin:4px 0 12px 22px}.fn-r{display:flex;justify-content:space-between;gap:4px 18px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--line)}.fn-r>div:first-child{flex:1 1 260px;min-width:0}.fn-t:empty{display:none}.fn-d{border-top:1px solid var(--line)}.fn-d>summary{display:flex;align-items:center;gap:6px 14px;padding:10px 0;cursor:pointer;list-style:none}.fn-d>summary::-webkit-details-marker{display:none}.fn-d>summary:before{content:"";flex:none;width:8px;height:8px;border-right:2px solid var(--brown);border-bottom:2px solid var(--brown);transform:rotate(-45deg);margin-left:2px}.fn-d[open]>summary:before{transform:rotate(45deg)}.fn-d>summary:hover{background:#FAF6F1}.fn-d>summary:focus-visible{outline:3px solid var(--brown);outline-offset:2px}.fn-s{flex:1;display:flex;flex-wrap:wrap;gap:2px 14px;min-width:0}.fn-w{background:var(--amber-bg);border-left:4px solid #C98A1B;padding:10px 14px;margin:14px 0}.fn-w ul{list-style:none;margin:6px 0 0;padding:0}.fn-w li{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 14px;padding:6px 0}@media(max-width:700px){.fn-d>summary{flex-wrap:wrap}.fn-d>summary>.fn-t{flex:1 0 100%;padding-left:24px}.fn-w .btn{width:100%;text-align:center;justify-content:center}.fn-l{padding-left:0}.fn-o{margin-left:0}}</style>`;
 const wrap=b=>`${css}<div class="card" id="fnCard"><h2 style="margin-top:0">What came in</h2>${b}</div>`;
 if(!ROWS){el.innerHTML=wrap(`<p class="muted" style="margin:0">Loading…</p>`);return}
 const t=back(0),y=back(1),w=back(6);const T=[["t","Today",x=>day(x.at)===t],["y","Yesterday",x=>day(x.at)===y],["w","Last 7 days",x=>day(x.at)>=w]];
 if(!tab)tab=(T.find(z=>ROWS.some(z[2]))||T[0])[0];
 const cur=T.find(z=>z[0]===tab),L=ROWS.filter(cur[2]),by={};L.forEach(x=>(by[x.home]=by[x.home]||[]).push(x));
 const n=k=>L.filter(x=>x.k===k||(k==="d"&&x.k==="c")).length;
 /* these stay here, whatever day it is, until a person takes care of them */
 const W=ROWS.filter(x=>x.k!=="t"&&x.st==="submitted").sort((a,b)=>a.at.localeCompare(b.at)),C=ROWS.filter(x=>st(x)==="check");
 const ago=v=>{const d=Math.round((new Date(t+"T12:00:00Z")-new Date(day(v)+"T12:00:00Z"))/864e5);return d<1?"today":d===1?"yesterday":d+" days ago"};
 const head=[W.length?pl(W.length,"document")+" waiting for review":"",C.length?pl(C.length,"date")+" to change on the Trackers by hand":""].filter(Boolean).join(", ");
 const wait=head?`<div class="fn-w"><b>${head}</b><ul>${W.map(x=>`<li><span><b>${esc(x.home)}</b>: ${esc(x.what)}, uploaded ${ago(x.at)}</span><button type="button" class="btn sm noprint" data-fnrev="${x.k==="c"?x.id:""}">Review</button></li>`).join("")}${C.map(x=>`<li><span><b>${esc(x.home)}</b>: ${esc(x.what)}${x.who?" ("+esc(x.who)+")":""}. <span class="small">${esc((LOGS[x.ref]||{}).detail||"")}</span></span></li>`).join("")}</ul></div>`:"";
 const run=RUN&&RUN.ran_at;
 const foot=!run?"":fresh()?`<p class="small muted" style="margin:12px 0 0">The Trackers update on their own. Last checked ${esc(day(run)===t?"today":md(day(run)))} at ${esc(time(run))}.</p>`
  :`<p class="small" style="margin:12px 0 0;border-left:4px solid #C98A1B;padding-left:10px"><b>The Trackers have not updated on their own since ${esc(md(day(run)))}, ${esc(time(run))}.</b> ${RUN.problem?"The last try stopped: "+esc(RUN.problem)+". ":""}Until this clears, check the Trackers dates for anything listed here.</p>`;
 const H=Object.keys(by).sort((a,b)=>a.localeCompare(b)),show=all?H:H.slice(0,MAX);
 el.innerHTML=wrap(`${wait}<div class="tabs" role="tablist" aria-label="Which days">${T.map(([k,l,f])=>`<button type="button" role="tab" aria-selected="${k===tab}" data-fn="${k}">${l} (${ROWS.filter(f).length})</button>`).join("")}</div>
 ${ERR?`<p class="small" style="color:var(--red)">Some of this could not load (${esc(ERR)}). Refresh the page to try again.</p>`:""}
 ${L.length?`<p style="margin:0 0 8px">${[n("t")?pl(n("t"),"training")+" finished":"",n("d")?pl(n("d"),"document"):""].filter(Boolean).join(" and ")} from ${pl(H.length,"home")}. <span class="small muted">Select a home for names and dates.</span></p>
 ${show.map(h=>homeRow(h,by[h],tab==="w")).join("")}${H.length>show.length?`<p style="margin:10px 0 0"><button type="button" class="btn ghost sm" id="fnAll">Show all ${H.length} homes</button></p>`:""}`
 :`<p class="muted" style="margin:0">Nothing ${tab==="t"?"yet today":tab==="y"?"came in yesterday":"in the last 7 days"}.</p>`}${foot}`);
 el.querySelectorAll("[data-fn]").forEach(b=>b.onclick=()=>{tab=b.dataset.fn;all=false;draw();const f=document.querySelector(`#finished [data-fn="${tab}"]`);f&&f.focus()});
 el.querySelectorAll("[data-fnd]").forEach(d=>d.ontoggle=()=>{d.open?OPEN.add(d.dataset.fnd):OPEN.delete(d.dataset.fnd)});
 const fa=document.getElementById("fnAll");if(fa)fa.onclick=()=>{all=true;draw();const d=el.querySelectorAll(".fn-d>summary")[MAX];d&&d.focus()};
 el.querySelectorAll("[data-fnh]").forEach(a=>a.onclick=e=>{e.preventDefault();const x=homesList().find(z=>z.home===a.dataset.fnh);if(x)homeHistory(x)});
 el.querySelectorAll("[data-fnrev]").forEach(b=>b.onclick=()=>b.dataset.fnrev?window.renderChildRecs(+b.dataset.fnrev):window.renderRenewals("rev"))}
window.renderFinished=async function(){const my=++seq;clearTimeout(timer);const el=document.getElementById("finished");if(!el)return;if(!can("view_training")&&!anyArea()){el.innerHTML="";return}
 draw();let r;try{r=await fetchAll()}catch(e){r=[];ERR=e.message}
 if(my!==seq)return;ROWS=r;draw();
 /* a dashboard left open stays current */
 timer=setTimeout(()=>{if(document.getElementById("finished"))window.renderFinished()},10*6e4)};
})();
