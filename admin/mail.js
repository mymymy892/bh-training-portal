/* Staff Dashboard: Sent Emails. Every automated email the portal sends, newest first. Select a line to read the
   email exactly as it went out. "Send again" resends it, and the To and CC addresses can be changed first
   (add one, or take out a wrong one). Emails meant only for leadership are not shown to other staff. */
(function(){
const RESENDFN="https://vlnkonohruekslfoazzx.supabase.co/functions/v1/mail-resend";
const PUB="sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk";
const PAGE=100;
const COLS="id,created_at,source,ref,subject,to_addr,cc_addr,status,error,last_event,attachments,att_names,resent_of,resent_by,no_resend";
let ROWS=[],FIXED={},Q="",STAT="",more=false,reqN=0,loadErr=false,timer=null,VIEW="all",RH=null,RHOME="";
const SRC={"placement-welcome":"New placement: family welcome","placement-records":"New placement: records request","time-away":"Time Away signing request","paper-copy":"Paper copy of a training","training-reminders":"Training reminder or staff notice"};
const srcName=s=>SRC[s]||(s?String(s).replace(/[-_]+/g," ").replace(/^./,c=>c.toUpperCase()):"Automated email");
const when=s=>{const d=new Date(s);return d.toLocaleDateString("en-US",{month:"numeric",day:"numeric",year:"numeric"})+" "+d.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})};
const okAddr=a=>/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(a);
const lead=()=>typeof ME!=="undefined"&&ME&&ME.role==="leadership";
const bad=r=>r.status==="failed"||r.last_event==="bounced";
function pill(r){
 if(bad(r)&&FIXED[r.id])return `<span class="pill ok">Fixed: sent again ${esc(when(FIXED[r.id]))}</span>`;
 if(r.status==="failed")return `<span class="pill over">Did not send</span>`;
 if(r.last_event==="bounced")return `<span class="pill over">Bounced</span>`;
 if(r.last_event==="delivered")return `<span class="pill ok">Delivered</span>`;
 return `<span class="pill ok">Sent</span>`}

async function load(reset){
 const my=++reqN;
 let q=BHC.client().from("mail_log").select(COLS).order("created_at",{ascending:false});
 if(STAT==="failed")q=q.or("status.eq.failed,last_event.eq.bounced");
 if(STAT==="resent")q=q.not("resent_of","is",null);
 const t=Q.trim().toLowerCase().replace(/[%_,()]/g," ").trim();
 if(t)q=q.ilike("search_text","%"+t+"%");
 const from=reset?0:ROWS.length;
 const{data,error}=await q.range(from,from+PAGE-1);
 if(my!==reqN)return false;
 if(error){if(!reset){toast("The older emails did not load. Please try again.");return true}loadErr=true;ROWS=[];return true}
 loadErr=false;ROWS=reset?(data||[]):ROWS.concat(data||[]);more=(data||[]).length===PAGE;
 const ids=ROWS.filter(bad).map(r=>r.id).filter(id=>!FIXED[id]);
 if(ids.length){const f=await BHC.client().from("mail_log").select("resent_of,created_at").in("resent_of",ids).eq("status","sent");
  (f.data||[]).forEach(x=>{if(!FIXED[x.resent_of]||x.created_at<FIXED[x.resent_of])FIXED[x.resent_of]=x.created_at});
  // a scheduled task that tried again on its own and got through also counts as fixed
  const fr=ROWS.filter(r=>bad(r)&&r.ref&&!FIXED[r.id]);const refs=[...new Set(fr.map(r=>r.ref))];
  if(refs.length){const g=await BHC.client().from("mail_log").select("ref,created_at").in("ref",refs).eq("status","sent");
   fr.forEach(r=>{const ok=(g.data||[]).filter(x=>x.ref===r.ref&&x.created_at>r.created_at).map(x=>x.created_at).sort()[0];if(ok)FIXED[r.id]=ok})}}
 if(my!==reqN)return false;
 return true}

window.renderMail=async function(){DN.at("mail",null,"Sent Emails");
 $("#view").innerHTML=nav("mail")+`<style>.ml{width:100%;border-collapse:collapse}.ml th,.ml td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.ml tr.r{cursor:pointer}.ml tr.r:hover,.ml tr.r:focus{background:#F4F1EA;outline:none}.mls{font-size:.85rem;color:var(--muted)}
 .mlo{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-start;justify-content:center;z-index:50;padding:24px;overflow:auto}.mlb{background:#fff;border-radius:12px;max-width:820px;width:100%;padding:18px 20px}.mlb iframe{width:100%;height:60vh;border:1px solid var(--line);border-radius:8px;background:#fff}
 .chip{display:inline-flex;align-items:center;gap:6px;background:#EEF3EF;border:1px solid #C9D8CE;border-radius:999px;padding:3px 6px 3px 10px;margin:3px 4px 3px 0}.chip button{border:0;background:#9A2F1F;color:#fff;border-radius:999px;width:22px;height:22px;cursor:pointer;font-weight:bold;line-height:1}
 .mlrow{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:4px 0 10px}.mlrow input{flex:1;min-width:220px}</style>
 <h1>Sent Emails</h1><p class="lead">Every email the portal sends automatically, newest first. Select a line to read the email exactly as it went out. If someone says they did not get it, you can send it again, and you can fix or add an address first.</p>
 <div class="mlrow"><input id="mlQ" type="search" placeholder="Search by email address or subject" value="${esc(Q)}" aria-label="Search sent emails">
 <select id="mlS" aria-label="Show"><option value="">All emails</option><option value="byhome"${VIEW==="byhome"?" selected":""}>Reminders by home</option><option value="failed"${STAT==="failed"?" selected":""}>Did not send or bounced</option><option value="resent"${STAT==="resent"?" selected":""}>Sent again</option></select></div>
 <div id="mlList"><div class="card">Loading…</div></div>`;
 wireNav();
 const qi=$("#mlQ");qi.oninput=()=>{Q=qi.value;clearTimeout(timer);timer=setTimeout(async()=>{if(await load(true))drawList()},350)};
 $("#mlS").onchange=async e=>{const v=e.target.value;$("#mlList").innerHTML=`<div class="card">Loading…</div>`;if(v==="byhome"){VIEW="byhome";qi.style.display="none";drawHomes();return}
  VIEW="all";qi.style.display="";STAT=v;if(await load(true))drawList()};
 if(VIEW==="byhome"){qi.style.display="none";drawHomes();return}
 if(await load(true))drawList()};

/* ---------- Reminders by home (Dec 17, 2026, Ms. Orr): pick a home and see every item the weekly reminder emails
   have named, each date it went out, and when the next reminder is due if the item is still open. Built only from the
   reminder emails themselves, so it always matches what the family actually received. Schedule (reminders.py):
   60 days before (driver's license and pet vaccination only), 30 days, 7 days, then weekly once past due; emails go on Tuesdays. */
const RD=s=>{const m=/(\d{2})\/(\d{2})\/(\d{4})/.exec(s||"");return m?new Date(+m[3],+m[1]-1,+m[2]):null};
const fmtD=d=>d?d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",year:"numeric"}):"";
const day0=d=>{const x=new Date(d);x.setHours(0,0,0,0);return x};
const tueOnOrAfter=d=>{const x=day0(d);x.setDate(x.getDate()+((2-x.getDay()+7)%7));return x};
const addD=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const LONGRE=/\b(dl|driver'?s? licen[cs]e|vaccination)\b/i;
function homeOf(r){const m=/,\s*(.+?)\s+Home\s*$/i.exec(r.subject||"");if(m)return m[1];
 const g=/Good (?:morning|afternoon|evening),\s*([^,<]+),/i.exec(r.html||"");return "Staff: "+(g?g[1].trim():(r.to_addr||[""])[0])}
function nextReminder(it,today){
 const due=it.due,thr=LONGRE.test(it.name)?[60,30,7]:[30,7],last=it.sends[it.sends.length-1].date;
 if(today>due){let n=tueOnOrAfter(addD(last,6));if(n<today)n=tueOnOrAfter(today);return{when:n,why:"weekly while past due"}}
 for(const t of thr){const start=addD(due,-t);if(it.sends.some(x=>(due-x.date)/864e5<=t))continue;
  const n=tueOnOrAfter(start<today?today:start);if(n<=due)return{when:n,why:t+" days before"}}
 return{when:tueOnOrAfter(addD(due,1)),why:"past due"}}
async function drawHomes(){
 const box=$("#mlList");if(!box)return;
 if(!RH){let all=[],from=0;for(;;){const{data,error}=await BHC.client().from("mail_log").select("id,created_at,subject,to_addr,status,last_event,html").eq("source","family-reminders").order("created_at",{ascending:true}).range(from,from+499);
   if(error){box.innerHTML=`<div class="card">The reminder emails did not load. Please refresh the page.</div>`;return}
   all=all.concat(data||[]);if(!data||data.length<500)break;from+=500}
  RH={};all.forEach(r=>{if(!/^Reminder:/i.test(r.subject||""))return;const h=homeOf(r),doc=new DOMParser().parseFromString(r.html||"","text/html");
   const H=RH[h]=RH[h]||{emails:[],items:{}};H.emails.push(r);
   doc.querySelectorAll("li").forEach(li=>{const b=li.querySelector("b");if(!b)return;const name=b.textContent.trim(),txt=li.textContent.replace(name,""),due=RD(txt);if(!due)return;
    const k=name.toLowerCase()+"|"+due.toISOString().slice(0,10);const it=H.items[k]=H.items[k]||{name,due,sends:[]};
    it.sends.push({date:day0(r.created_at),id:r.id,label:/past due/i.test(txt)?"past due":/now open/i.test(txt)?"now open":"coming due",bad:r.status==="failed"||r.last_event==="bounced"})})})}
 const homes=Object.keys(RH).sort((a,b)=>{const sa=a.startsWith("Staff: "),sb=b.startsWith("Staff: ");return sa!==sb?(sa?1:-1):a.localeCompare(b)});
 if(!homes.length){box.innerHTML=`<div class="card">No reminder emails have been logged yet.</div>`;return}
 if(!RHOME||!RH[RHOME])RHOME=homes[0];
 const H=RH[RHOME],today=day0(new Date()),items=Object.values(H.items).sort((a,b)=>a.due-b.due||a.name.localeCompare(b.name));
 box.innerHTML=`<div class="card"><div class="mlrow"><label for="mlH2"><b>Home</b></label><select id="mlH2">${homes.map(h=>`<option${h===RHOME?" selected":""}>${esc(h)}</option>`).join("")}</select></div>
  <p class="mls">Every item named in this home's reminder emails, the dates each one went out, and the next reminder if it is still open. Reminders go out on Tuesdays: 60 days before (driver's licenses and pet vaccinations only), 30 days before, 7 days before, then every week once past due. An item that is turned in or updated in the Trackers stops, so a "next reminder" date here only happens if it is still open. Select a date to read that email.</p></div>
  <div class="card" style="padding:0;overflow:auto"><table class="ml"><thead><tr><th>Item</th><th>Due</th><th>Reminders sent</th><th>Next reminder if still open</th></tr></thead><tbody>
  ${items.map(it=>{const nx=nextReminder(it,today);return`<tr><td>${esc(it.name)}</td><td style="white-space:nowrap">${esc(fmtD(it.due))}${today>it.due?`<div class="mls" style="color:#9A2F1F">past due</div>`:""}</td>
   <td>${it.sends.map(x=>`<a href="#" data-mid="${x.id}" style="white-space:nowrap">${esc(fmtD(x.date))}</a>${x.bad?` <span class="pill over">did not reach them</span>`:""}`).join("<br>")}</td>
   <td style="white-space:nowrap">${esc(fmtD(nx.when))}<div class="mls">${esc(nx.why)}</div></td></tr>`}).join("")}
  </tbody></table></div>`;
 $("#mlH2").onchange=e=>{RHOME=e.target.value;drawHomes()};
 box.querySelectorAll("[data-mid]").forEach(a=>a.onclick=e=>{e.preventDefault();openMail(+a.dataset.mid,a)})}

function drawList(){
 const box=$("#mlList");if(!box)return;
 const rows=STAT==="failed"?ROWS.filter(r=>!FIXED[r.id]):ROWS;
 const y=window.scrollY;
 box.innerHTML=loadErr?`<div class="card">The sent emails did not load. Please refresh the page.</div>`
 :rows.length?`<div class="card" style="padding:0;overflow:auto"><table class="ml"><thead><tr><th>Sent</th><th>To</th><th>Subject</th><th>Status</th></tr></thead><tbody>
 ${rows.map(r=>`<tr class="r" tabindex="0" data-id="${r.id}"><td style="white-space:nowrap">${esc(when(r.created_at))}</td><td>${esc((r.to_addr||[]).join(", "))}${(r.cc_addr||[]).length?`<div class="mls">CC ${esc(r.cc_addr.join(", "))}</div>`:""}</td><td>${esc(r.subject||"")}<div class="mls">${esc(srcName(r.source))}${r.attachments?" · has an attachment":""}${r.resent_of?` · sent again${r.resent_by?" by "+esc(r.resent_by):""}`:""}</div></td><td>${pill(r)}</td></tr>`).join("")}
 </tbody></table></div>`:`<div class="card">${Q.trim()||STAT?(more?"No match in the newest emails. Select Show older emails to look further back.":"No emails match."):"No emails have been logged yet."}</div>`;
 box.innerHTML+=more?`<p><button class="btn ghost" id="mlMore">Show older emails</button></p>`:"";
 window.scrollTo(0,y);
 $("#mlMore")&&($("#mlMore").onclick=async()=>{const b=$("#mlMore");b.disabled=true;b.textContent="Loading…";if(await load(false))drawList()});
 box.querySelectorAll("tr.r").forEach(tr=>{tr.onclick=()=>openMail(+tr.dataset.id,tr);tr.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openMail(+tr.dataset.id,tr)}}});
}

async function openMail(id,fromRow){
 const{data:r,error}=await BHC.client().from("mail_log").select(COLS+",html").eq("id",id).maybeSingle();
 if(error||!r){toast("Could not open that email.");return}
 const canResend=!!r.html&&!r.no_resend;
 const lc=a=>(a||[]).map(x=>String(x).toLowerCase());
 let to=lc(r.to_addr),cc=lc(r.cc_addr),editing=false,sending=false,focusAfter=null;
 const ov=document.createElement("div");ov.className="mlo";ov.setAttribute("role","dialog");ov.setAttribute("aria-modal","true");ov.setAttribute("aria-labelledby","mlH");
 document.body.appendChild(ov);
 const close=()=>{if(sending)return;ov.remove();document.removeEventListener("keydown",keys);fromRow&&document.body.contains(fromRow)&&fromRow.focus()};
 const keys=e=>{
  if(e.key==="Escape"&&!editing){close();return}
  if(e.key==="Tab"){const f=[...ov.querySelectorAll("button,input,select,iframe,[tabindex]")].filter(x=>!x.disabled);if(!f.length)return;
   const a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}};
 document.addEventListener("keydown",keys);
 ov.onclick=e=>{if(e.target===ov&&!editing)close()};
 const chips=(arr,k)=>arr.map((a,i)=>`<span class="chip">${esc(a)}${editing?`<button type="button" data-rm="${k}:${i}" aria-label="Remove ${esc(a)}">×</button>`:""}</span>`).join("")||`<span class="mls">None</span>`;
 const why=r.no_resend==="link"?"This email has a private link, so it cannot be sent again from here. Please send it again from "+(r.source==="time-away"?"the Time Away page.":"the page where it started.")
  :r.no_resend==="attachment"?"This email had an attachment, so it cannot be sent again from here. Please send it again from the page where it started."
  :r.created_at<"2026-12-08T14:00:00Z"?"This email went out before the Sent Emails tab started saving full copies (8 AM on December 8th), so it can be looked up here but not opened or sent again."
  :"The full text of this email was not saved, so it cannot be sent again from here.";
 const paint=()=>{
  ov.innerHTML=`<div class="mlb">
  <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><h2 id="mlH" style="margin:0">${esc(r.subject||"")}</h2><button class="btn ghost sm" id="mlX">Close</button></div>
  <p class="mls">${esc(when(r.created_at))} · ${esc(srcName(r.source))} · ${pill(r)}${r.resent_of?` · sent again${r.resent_by?" by "+esc(r.resent_by):""}`:""}</p>
  ${bad(r)&&!FIXED[r.id]?`<p style="color:#9A2F1F"><b>This email did not reach the person.</b>${canResend?" You can send it again below.":""}</p>${lead()&&r.error?`<details class="mls"><summary>Details for leadership</summary>${esc(r.error)}</details>`:""}`:""}
  <div><b>To:</b> ${chips(to,"to")}</div>
  <div><b>CC:</b> ${chips(cc,"cc")}</div>
  ${editing?`<div class="mlrow" style="margin-top:8px"><input id="mlAdd" type="email" placeholder="Add an email address" aria-label="Add an email address">
   <select id="mlWhere" aria-label="Add to"><option value="to">Add to To</option><option value="cc">Add to CC</option></select><button class="btn sm" id="mlAddB">Add</button></div>
   <p class="mls">This sends the same email again to the addresses above. If an address was wrong, please also fix it where it is saved (the family's or staff member's profile) so future emails go to the right place.</p>
   <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="mlSend">Send now</button><button class="btn ghost" id="mlCancel">Cancel</button></p>`
  :`<p style="margin:10px 0">${canResend?`<button class="btn" id="mlEdit">Send again</button>`:`<span class="mls">${why}</span>`}</p>`}
  ${r.html?`<iframe id="mlF" title="Email as it was sent" sandbox=""></iframe>`:""}
  ${(r.att_names||[]).length?`<p class="mls">Attachment: ${esc(r.att_names.join(", "))}</p>`:""}
  </div>`;
  if(r.html)$("#mlF").srcdoc=`<base target="_blank">`+r.html;
  $("#mlX").onclick=()=>{if(sending)return;editing=false;close()};
  $("#mlEdit")&&($("#mlEdit").onclick=()=>{editing=true;paint();$("#mlAdd").focus()});
  $("#mlCancel")&&($("#mlCancel").onclick=()=>{editing=false;to=lc(r.to_addr);cc=lc(r.cc_addr);paint();$("#mlEdit")&&$("#mlEdit").focus()});
  ov.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{const[k,i]=b.dataset.rm.split(":");(k==="to"?to:cc).splice(+i,1);paint();
   const nx=ov.querySelector(`[data-rm^="${k}:"]`);(nx||$("#mlAdd")).focus()});
  const add=()=>{const v=$("#mlAdd").value.trim().toLowerCase();if(!v)return;if(!okAddr(v)){toast("Please check that email address.");return}
   if(to.concat(cc).includes(v)){toast("That address is already on this email.");return}
   if(to.length+cc.length>=10){toast("Please send to 10 addresses or fewer.");return}
   const w=$("#mlWhere").value;(w==="cc"?cc:to).push(v);paint();$("#mlWhere").value=w;$("#mlAdd").focus()};
  $("#mlAddB")&&($("#mlAddB").onclick=add);
  $("#mlAdd")&&($("#mlAdd").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();add()}});
  $("#mlSend")&&($("#mlSend").onclick=async()=>{
   if($("#mlAdd").value.trim()){toast("Select Add for the address you typed, or clear the box.");return}
   if(!to.length){toast("Please keep at least one address in To.");return}
   if(!confirm("Send this email again to "+to.join(", ")+(cc.length?", with a copy to "+cc.join(", "):"")+"?"))return;
   const b=$("#mlSend");b.disabled=true;b.textContent="Sending…";sending=true;
   try{const ses=await BHC.session();const x=await fetch(RESENDFN,{method:"POST",headers:{"Content-Type":"application/json",apikey:PUB,Authorization:"Bearer "+(ses&&ses.access_token)},body:JSON.stringify({id:r.id,to,cc})});
    const j=await x.json().catch(()=>({}));if(!x.ok||!j.sent)throw new Error(j.error||"The email did not go out. Please try again.");
    sending=false;editing=false;toast("Sent again to "+to.join(", "));close();if(await load(true))drawList()}
   catch(e){sending=false;b.disabled=false;b.textContent="Send now";toast(e.message||"The email did not go out. Please try again.")}});
 };
 paint();$("#mlX").focus();
}
})();
