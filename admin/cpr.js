/* Staff Dashboard: First Aid and CPR requests (Ms. Orr, December 23, 2026). A caregiver's request emails Haddie and also stays on her
   Needs attention list: first until she enters the class date and time, then after the class until the training record is in.
   Leadership sees the same requests under "With Haddie right now". Data: ops/cpr-requests-v1.sql. */
(function(){
let ROWS=[],ok=false,seq=0;
const c=()=>BHC.client(),Z="America/Chicago",ymd=t=>new Date(t||Date.now()).toLocaleDateString("en-CA",{timeZone:Z});
const allowed=()=>can("record_trainings")||can("manage_families"),mine=()=>allowed()&&!LEAD();
const ord=n=>n+(n%100>10&&n%100<14?"th":["th","st","nd","rd"][n%10]||"th");
const day=t=>{const d=new Date(ymd(t)+"T12:00:00");return`${d.toLocaleDateString("en-US",{weekday:"long"})}, ${d.toLocaleDateString("en-US",{month:"long"})} ${ord(d.getDate())}`};
const time=t=>new Date(t).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZone:Z});
/* business days since, skipping weekends and the office's own days off */
const off=k=>{try{return HOL.closed(k,k).some(x=>!x.half)}catch(e){return false}};
const biz=t=>{let n=0;const d=new Date(ymd(t)+"T12:00:00"),e=ymd();for(let i=0;i<400;i++){d.setDate(d.getDate()+1);const k=d.toLocaleDateString("en-CA");if(k>e)break;if(d.getDay()%6&&!off(k))n++}return n};
window.BIZ=biz;
/* the date n business days after t, counted the same way */
window.BIZBY=(t,n)=>{const d=new Date(ymd(t)+"T12:00:00");for(let i=0;n>0&&i<400;i++){d.setDate(d.getDate()+1);if(d.getDay()%6&&!off(d.toLocaleDateString("en-CA")))n--}return d.toLocaleDateString("en-CA")};
async function load(){const{data,error}=await c().rpc("cpr_view");if(error)throw error;ROWS=data||[];ok=true}
const open=r=>!r.closed_at&&!r.done_on;
const stage=r=>!r.scheduled_at?"new":new Date(r.scheduled_at)>new Date()?"set":"after";
const late=r=>stage(r)==="new"?biz(r.requested_at)>2:stage(r)==="after"&&biz(r.scheduled_at)>3;
const who=r=>`<b>${esc(r.name||r.email)}</b>${r.home?` (${esc(r.home)})`:""}`;
const RANK={new:0,after:1,set:2},list=()=>ROWS.filter(open).sort((a,b)=>RANK[stage(a)]-RANK[stage(b)]||String(a.scheduled_at||a.requested_at).localeCompare(String(b.scheduled_at||b.requested_at)));
const text=r=>{const s=stage(r);return s==="new"?`asked to complete First Aid and CPR on ${esc(day(r.requested_at))}. No class date yet.`:s==="set"?`class is scheduled for ${esc(day(r.scheduled_at))} at ${esc(time(r.scheduled_at))}.`:`class was ${esc(day(r.scheduled_at))} at ${esc(time(r.scheduled_at))}. Add the training record and certificate.`};
/* the PAPH hold practice can be done at the same class */
const hold=r=>{try{const p=PEOPLE.find(x=>x.id===r.person_id);return p&&holdState(p)&&stage(r)!=="after"?" <b>Also needs PAPH hold practice. Do both at this class.</b>":""}catch(e){return""}};
const row=r=>{const s=stage(r);return`<div class="cprow" data-cprow="${r.id}" style="margin:8px 0 16px"><div>${who(r)} ${text(r)}${hold(r)}${late(r)?` <span class="pill over">${s==="new"?"past due, waiting "+biz(r.requested_at)+" business days":"past due, record needed"}</span>`:""}</div>
 <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">${s==="after"&&r.person_id?`<button type="button" class="btn sm" data-cprp="${esc(r.person_id)}">Open their training page</button>`:""}<button type="button" class="btn ${s==="new"?"":"ghost "}sm" data-cprs="${r.id}">${s==="new"?"Mark as scheduled":"Change the date"}</button><button type="button" class="btn ghost sm" data-cprx="${r.id}">No longer needed</button></div><div data-cprf="${r.id}"></div></div>`};
const anCp=r=>AN("cprclass|"+r.id,"First Aid and CPR request from "+(r.name||r.email),r.requested_at);
window.cprToday=async function(){if(!allowed())return null;await load();const L=list();if(!L.length)return null;
 if(mine())return{red:L.some(r=>stage(r)==="new"||late(r)),html:`${L.map(r=>row(r)+anCp(r)).join("")}`};
 const lt=L.filter(late);if(!lt.length)return null;return{red:true,html:lt.map(r=>`<b style="color:var(--red)">Past due with Haddie:</b> ${who(r)} ${text(r)}${anCp(r)}`).join("")+` <a href="#" data-cprgo="1">Open</a>`}};
window.cprWith=n=>{if(!ok)return null;const L=list().filter(r=>!window.cmOfHome||window.cmOfHome(r.home).toLowerCase()===String(n).toLowerCase());return{n:L.length,late:L.filter(late).length,lines:L.map(r=>`${who(r)} ${text(r)}${late(r)?' <span class="pill over">past due</span>':""}${anCp(r)}`)}};
window.renderCpr=async function(){const my=++seq;DN.at("cpr",null,"First Aid and CPR");$("#view").innerHTML=nav("cpr")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){if(my===seq){$("#view").innerHTML=nav("cpr")+`<div class="card">Could not load: ${esc(e.message)}</div>`;wireNav()}return}if(my!==seq||CURPAGE!=="cpr")return;
 const L=list(),dn=ROWS.filter(r=>!open(r)).reverse();
 $("#view").innerHTML=nav("cpr")+`<h1>First Aid and CPR Requests</h1><p class="lead">Haddie schedules these. A request stays here until the class is held and the training record is in.</p>
 <div class="card">${L.length?L.map(row).join(`<hr style="border:0;border-top:1px solid var(--line);margin:14px 0 6px">`):`<p style="margin:0">No open requests.</p>`}</div>
 ${dn.length?`<details class="card"><summary><b>Finished (${dn.length})</b></summary>${dn.map(r=>`<p class="small">${who(r)}: ${r.done_on?`training recorded, dated ${esc(day(r.done_on+"T18:00:00Z"))}`:`no longer needed (${esc(r.closed_note||"")}), marked by ${esc(r.closed_by||"")} <button type="button" class="btn ghost sm" data-cpro="${r.id}">Put back on the list</button>`}</p>`).join("")}</details>`:""}`;wireNav()};
const again=()=>CURPAGE==="cpr"?window.renderCpr():renderToday();
async function save(b,fn,args,msg){b.disabled=true;let error;try{error=(await c().rpc(fn,args)).error}catch(e){error=e}if(error){b.disabled=false;toast(error.message);return}toast(msg);again()}
document.addEventListener("click",e=>{const g=k=>e.target.closest(`[data-${k}]`);let b;
 if(b=g("cprgo")){e.preventDefault();window.renderCpr();return}
 if(b=g("cprp")){renderPerson(b.dataset.cprp);return}
 if(b=g("cpro")){save(b,"cpr_reopen",{p_id:+b.dataset.cpro},"Back on the list");return}
 if(b=g("cprcancel")){b.closest("[data-cprf]").innerHTML="";return}
 const s=g("cprs"),x=g("cprx");if(!s&&!x)return;const id=+(s?s.dataset.cprs:x.dataset.cprx),r=ROWS.find(z=>z.id===id),el=(s||x).closest("[data-cprow]").querySelector("[data-cprf]");if(!r||!el)return;
 const at=r.scheduled_at?new Date(r.scheduled_at):null,st="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:10px;padding:12px;background:#FAF6F1;border-radius:8px",act=t=>`<button type="submit" class="btn sm">${t}</button><button type="button" class="btn ghost sm" data-cprcancel="1">Cancel</button>`;
 el.innerHTML=s?`<form data-cprform="when" data-id="${id}" style="${st}"><label>Class date<br><input type="date" name="d" required value="${at?ymd(at):""}" style="width:auto"></label><label>Start time<br><input type="time" name="t" required value="${at?at.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:Z}):""}" style="width:auto"></label>${act("Save")}</form>`
  :`<form data-cprform="why" data-id="${id}" style="${st}"><label style="flex:1 1 240px">Why is it no longer needed?<br><input type="text" name="w" required minlength="3" maxlength="500" style="width:100%"></label>${act("Take it off the list")}</form>`;el.querySelector("input").focus()});
document.addEventListener("submit",e=>{const f=e.target.closest("[data-cprform]");if(!f)return;e.preventDefault();const b=f.querySelector("[type=submit]"),id=+f.dataset.id;if(b.disabled)return;
 if(f.dataset.cprform==="when")save(b,"cpr_schedule",{p_id:id,p_date:f.elements.d.value,p_time:f.elements.t.value},"Scheduled");else save(b,"cpr_close",{p_id:id,p_note:f.elements.w.value},"Taken off the list")});
})();
