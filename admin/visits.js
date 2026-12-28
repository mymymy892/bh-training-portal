/* Staff Dashboard: Visit Notes (Ms. Orr, December 23, 2026). Every monthly and 7-day visit note, when it is due and who has it now,
   so nobody waits for the Friday email to find out. The list comes from the case note system at each of its checks
   (ops/visit-notes-v1.sql, ops/builder/visit_sync.py). Approvals happen in Paperwork and show here right away. */
(function(){
let ROWS=[],SYNC=null,ok=false,seq=0;
const c=()=>BHC.client(),Z="America/Chicago",ymd=()=>new Date().toLocaleDateString("en-CA",{timeZone:Z}),D=s=>new Date(String(s).slice(0,10)+"T12:00:00");
const ord=n=>n+(n%100>10&&n%100<14?"th":["th","st","nd","rd"][n%10]||"th");
const day=s=>`${D(s).toLocaleDateString("en-US",{weekday:"long"})}, ${D(s).toLocaleDateString("en-US",{month:"long"})} ${ord(D(s).getDate())}`;
const left=s=>Math.round((D(s)-D(ymd()))/864e5),first=n=>String(n||"").trim().split(/\s+/)[0],nk=n=>String(n||"").trim().toLowerCase();
const time=t=>new Date(t).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZone:Z}),fam=h=>String(h||"").split(",")[0]+" home";
const cm=r=>r.case_manager||"Haddie Mashburn",meCM=r=>nk(cm(r))===nk(typeof ME!=="undefined"&&ME?ME.full_name:"");
const what=r=>r.kind==="seven"?"7-day report":"Monthly note";
async function load(){const{data,error}=await c().rpc("visit_view");if(error)throw error;ROWS=(data&&data.rows)||[];SYNC=data&&data.synced;ok=true;count()}
const held=r=>r.state==="waiting"||r.state==="signoff";
/* who has it: the case manager until her note is in, the portal while it is written, leadership to approve */
function who(r){if(held(r))return meCM(r)?{me:true,n:"You"}:{n:first(cm(r))};if(r.state==="approval")return LEAD()?{me:true,n:"You"}:{n:"Leadership"};if(r.state==="writing"||r.state==="changes")return{portal:true,n:"Portal"};return{}}
const step=r=>r.state==="waiting"?(r.started?"finish and sign the note":"write the note"):r.state==="signoff"?"get the caregiver's sign-off":r.state==="approval"?"read it and approve it":r.state==="writing"?"writing the finished note":r.state==="changes"?"making the changes you asked for".replace("you",LEAD()?"you":"leadership"):r.state==="upcoming"?"visit is on the calendar":"";
const late=r=>held(r)&&left(r.due_on)<0,mine=r=>!!who(r).me,open=r=>!["approved","upcoming"].includes(r.state);
function count(){const L=ROWS.filter(open);window.VN_COUNT=L.filter(r=>mine(r)&&held(r)).length+(LEAD()?L.filter(r=>late(r)&&!mine(r)).length:0)}
const dueTxt=r=>{if(!held(r))return"";const n=left(r.due_on);return n<0?`<span class="pill over">${-n} ${n===-1?"day":"days"} late</span>`:n===0?`<span class="pill due">due today</span>`:n===1?`<span class="pill due">due tomorrow</span>`:"due "+esc(day(r.due_on))};
const missing=()=>SYNC&&SYNC.month===ymd().slice(0,7)?SYNC.missing||[]:[];
/* one line per home and visit, for the Today page */
const group=L=>{const m=new Map();L.forEach(r=>{const k=r.home+"|"+r.visit_on+"|"+r.kind+"|"+r.state;if(!m.has(k))m.set(k,[]);m.get(k).push(r)});return[...m.values()]};
const lineOf=g=>`${esc(fam(g[0].home))}: ${(g[0].kind==="seven"?"7-day report":"visit note")+(g.length>1?"s":"")} for ${esc(g.map(r=>first(r.child)).join(" and "))}${g[0].state==="signoff"?", caregiver's sign-off needed":""} ${dueTxt(g[0])}`;
const anVn=g=>AN("visit|"+[g[0].home,g[0].visit_on,g[0].kind].join("|"),(g[0].kind==="seven"?"7-day report":"Visit note")+" for "+g.map(r=>first(r.child)).join(" and "),g[0].visit_on);
window.visitsToday=async function(){try{await load()}catch(e){return null}const L=ROWS.filter(open),me=L.filter(r=>mine(r)&&held(r)),lt=LEAD()?L.filter(r=>late(r)&&!mine(r)):[],ms=new Date().getDate()>=20?missing():[],out=[];
 group(me).forEach(g=>out.push(lineOf(g)+"."+anVn(g)));if(lt.length)group(lt).slice(0,5).forEach(g=>out.push(`<b style="color:var(--red)">Past due with ${esc(who(g[0]).n)}:</b> ${lineOf(g)}.${anVn(g)}`));
 if(ms.length)out.push(`No visit on the calendar yet this month: ${ms.slice(0,6).map(m=>esc(fam(m.home))).join(", ")}${ms.length>6?" and more":""}.`);
 if(!out.length)return null;return{red:lt.length>0||me.some(late),html:out.map(t=>`<div style="margin-top:6px">${t}</div>`).join("")+` <a href="#" data-vngo="1">Open Visit Notes</a>`}};
/* for each case manager's dropdown on leadership's Today page */
window.visitsWith=n=>{if(!ok)return null;const L=ROWS.filter(r=>held(r)&&nk(cm(r))===nk(n)).sort((a,b)=>a.due_on.localeCompare(b.due_on));return{n:L.length,late:L.filter(late).length,lines:group(L).map(g=>lineOf(g)+anVn(g))}};
const btn=(r,k)=>r.state==="approval"&&k==="me"?`<button class="btn sm" data-vnpw="1">Read and approve</button>`:r.state==="waiting"&&r.entry_id?`<a class="btn sm ${k==="me"?"":"ghost"}" href="https://www.jotform.com/edit/${encodeURIComponent(r.entry_id)}" target="_blank" rel="noopener">${k==="me"?(r.started?"Continue the note":"Open the note"):"View"}</a>`:r.placement_id&&area("children")?`<button class="btn ghost sm" data-vnkid="${esc(r.child)}">Child File</button>`:"";
const table=(L,k)=>`<div class="tscroll"><table class="hometable"><thead><tr><th>Child</th><th>Visit</th><th>What is next</th><th>Note due</th><th></th></tr></thead><tbody>${L.map(r=>{const w=who(r);return`<tr><td data-l="Child"><b>${esc(r.child)}</b><br><span class="small muted">${esc(fam(r.home))}</span></td><td data-l="Visit" class="small">${esc(what(r))}<br><span class="muted">${esc(day(r.visit_on))}${r.state==="upcoming"?", "+esc(time(r.visit_at)):""}</span></td><td data-l="What is next" class="small">${r.state==="approved"?`<span class="pill ok">Approved</span>`:`${w.n?`<b>${esc(w.n)}:</b> `:""}${esc(step(r))}${dueTxt(r)&&(late(r)||left(r.due_on)<2)?" "+dueTxt(r):""}`}</td><td data-l="Note due" class="small"><b>${esc(day(r.due_on))}</b><br><span class="muted">3 business days after the visit</span></td><td>${btn(r,k)}</td></tr>`}).join("")}</tbody></table></div>`;
window.renderVisits=async function(){const my=++seq;DN.at("visits",null,"Visit Notes");$("#view").innerHTML=nav("visits")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){if(my===seq){$("#view").innerHTML=nav("visits")+`<div class="card">Could not load: ${esc(e.message)}</div>`;wireNav()}return}if(my!==seq||CURPAGE!=="visits")return;
 const L=ROWS.filter(open).sort((a,b)=>a.due_on.localeCompare(b.due_on)||a.home.localeCompare(b.home)),me=L.filter(mine),rest=L.filter(r=>!mine(r)),lt=rest.filter(late),oth=rest.filter(r=>!late(r)),up=ROWS.filter(r=>r.state==="upcoming"),mo=ymd().slice(0,7),mon=D(ymd()).toLocaleDateString("en-US",{month:"long"}),now=ROWS.filter(r=>r.visit_on.slice(0,7)===mo&&r.state!=="upcoming"),dn=ROWS.filter(r=>r.state==="approved").sort((a,b)=>b.visit_on.localeCompare(a.visit_on)||a.home.localeCompare(b.home)),ms=missing();
 const names=[...new Set(oth.map(r=>who(r)).filter(w=>w.n&&!w.portal).map(w=>w.n))],sec=(t,A,k,note)=>A.length?`<h2 style="margin:22px 0 6px">${t} (${A.length})</h2>${note?`<p class="small muted" style="margin:0 0 8px">${note}</p>`:""}${table(A,k)}`:"";
 $("#view").innerHTML=nav("visits")+`<h1>Visit Notes</h1><p class="lead">Every monthly visit note and 7-day report, when it is due, and whose turn it is. Notes are due 3 business days after the visit.</p>
 ${SYNC?`<p class="small muted" style="margin:0 0 6px">${esc(mon)}: ${now.filter(r=>r.state==="approved").length} of ${now.length} visit notes finished. Last checked ${esc(new Date(SYNC.at).toLocaleString("en-US",{weekday:"long",hour:"numeric",minute:"2-digit",timeZone:Z}))}. The portal checks four times a day, so a note sent since then shows at the next check.</p>${Date.now()-new Date(SYNC.at)>26*36e5?`<div class="card" role="status" style="border-left:5px solid #C98A1B"><b>This list has not been updated in more than a day.</b> Something may need a look on the case note system.</div>`:""}`:`<div class="card" role="status">The first list has not come in yet. It arrives at the case note system's next check.</div>`}
 ${SYNC?`<h2 style="margin:14px 0 6px">For you (${me.length})</h2>${me.length?table(me,"me"):`<div class="card" style="border-left:5px solid var(--green)"><b>Nothing here needs you.</b></div>`}`:""}
 ${sec("Past due with others",lt,"o")}${sec(names.length===1?"With "+esc(names[0]==="Leadership"?"leadership":names[0]):"In progress",oth,"o")}
 ${ms.length?`<h2 style="margin:22px 0 6px">No ${esc(mon)} visit on the calendar yet (${ms.length})</h2><div class="card">${ms.map(m=>`<p style="margin:4px 0"><b>${esc(fam(m.home))}</b>: ${esc((m.kids||[]).map(first).join(", "))}</p>`).join("")}</div>`:""}
 ${sec("Coming up",up,"o","From the visit calendar. The note opens on the day of the visit.")}
 ${dn.length?`<details class="card" style="margin-top:22px"><summary><b>Finished (${dn.length})</b></summary>${table(dn,"o")}</details>`:""}`;
 wireNav();document.querySelectorAll("[data-vnpw]").forEach(b=>b.onclick=()=>window.renderPaperwork());document.querySelectorAll("[data-vnkid]").forEach(b=>b.onclick=()=>window.openChildFile(b.dataset.vnkid,""))};
document.addEventListener("click",e=>{const a=e.target.closest("[data-vngo]");if(a){e.preventDefault();window.renderVisits()}});
})();
