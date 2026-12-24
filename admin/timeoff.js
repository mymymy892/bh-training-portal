/* Staff Dashboard: Time Off (leadership only). Approve or deny staff requests, see everyone's totals for the year,
   enter each person's official start date (time off is figured from it), and record time off for someone. */
(function(){
let EMP={},ROWS=[],STAFF=[];
const c=()=>BHC.client();
const md=s=>{const p=String(s).slice(0,10).split("-");return p[1]+"/"+p[2]+"/"+p[0]};
const ST={pending:"Waiting",approved:"Approved",denied:"Not approved",cancelled:"Cancelled"};
async function load(){
 const[e,r,p]=await Promise.all([c().from("staff_employment").select("*"),c().from("time_off").select("*").order("first_day",{ascending:false}).limit(1000),c().from("approved_people").select("email,full_name,access,active").in("access",["staff","leadership"]).eq("active",true)]);
 if(r.error)throw r.error;if(e.error)throw e.error;
 EMP={};(e.data||[]).forEach(x=>EMP[x.email]=x);ROWS=r.data||[];
 const seen=new Set();STAFF=[];(p.data||[]).forEach(x=>{const em=(x.email||"").toLowerCase();if(!seen.has(em)){seen.add(em);STAFF.push({email:em,name:x.full_name||em})}});
 Object.values(EMP).forEach(x=>{if(!seen.has(x.email)){seen.add(x.email);STAFF.push({email:x.email,name:x.full_name||x.email})}});
 STAFF.sort((a,b)=>a.name.localeCompare(b.name));
 window.TO_COUNT=ROWS.filter(x=>x.status==="pending").length}
window.toNeeds=async link=>{await load();return ROWS.filter(x=>x.status==="pending").sort((a,b)=>a.first_day.localeCompare(b.first_day)).map(r=>({k:"to",red:(new Date(r.first_day+"T12:00:00")-Date.now())/864e5<=3,html:`${link("to:",esc(nameOf(r.email)))} asked for ${md(r.first_day)}${r.last_day!==r.first_day?" to "+md(r.last_day):""} off (${esc(TO.KINDS[r.kind]||r.kind)}).`}))};
const nameOf=em=>(STAFF.find(s=>s.email===em)||{}).name||em;
window.renderTimeoff=async function(){DN.at("timeoff",null,"Staff Time Off");$("#view").innerHTML=nav("timeoff")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(x){$("#view").innerHTML=nav("timeoff")+`<div class="card">Time off could not load: ${esc(x.message||x)}</div>`;wireNav();return}draw()};
function draw(){const pend=ROWS.filter(r=>r.status==="pending").sort((a,b)=>a.first_day.localeCompare(b.first_day));const Y=new Date().getFullYear();
 const kinds=Object.entries(TO.KINDS);
 let h=nav("timeoff")+`<h1>Time Off</h1><p class="lead">Staff ask for time off in the portal. Approve or deny it here, and each person gets an email. Totals follow the Employee Handbook and are figured from each person's official start date.</p>`;
 h+=`<h2>Waiting for approval</h2>`+(pend.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Staff</th><th>Dates</th><th>Type</th><th>Hours</th><th>Available</th><th></th></tr></thead><tbody>${pend.map(r=>{const B=TO.balances(EMP[r.email],ROWS.filter(x=>x.email===r.email),new Date());const av=!B.ready?"Start date needed":r.kind==="vacation"?(B.fullTime?(B.vacation.available+" vacation hours"):"Part-time"):r.kind==="sick"?(B.fullTime?(B.sick.available+" sick hours"):"Part-time"):"";
  return `<tr><td><b>${esc(nameOf(r.email))}</b></td><td>${md(r.first_day)}${r.last_day!==r.first_day?" to "+md(r.last_day):""}</td><td>${esc(TO.KINDS[r.kind])}${r.note?`<br><span class="small muted">${esc(r.note)}</span>`:""}</td><td>${Number(r.hours)}</td><td class="small">${esc(av)}<br><span class="muted">(includes this request)</span></td><td><span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-ok="${r.id}">Approve</button><button class="btn ghost sm" data-no="${r.id}">Deny</button></span></td></tr>`}).join("")}</tbody></table></div>`:`<div class="card">Nothing is waiting.</div>`);
 h+=`<h2>Staff totals for ${Y}</h2><p class="small muted">Enter each person's official start date (first day worked). Pending requests count against what is available.</p><div class="tscroll"><table class="hometable"><thead><tr><th>Staff</th><th>Start date</th><th>Full-time</th><th>Vacation available</th><th>Vacation used</th><th>Sick available</th><th>Sick used</th><th>Other used</th><th></th></tr></thead><tbody>${STAFF.map((s,i)=>{const e=EMP[s.email]||{};const B=TO.balances(e.start_date?e:null,ROWS.filter(x=>x.email===s.email),new Date());const u=B.used||{};const oth=B.ready?TO.r1(u.bereavement.approved+u.jury.approved+u.unpaid.approved):"";
  return `<tr><td><b>${esc(s.name)}</b><br><span class="small muted">${esc(s.email)}</span>${B.ready&&B.notes.length?`<br><span class="small">${esc(B.notes[0])}</span>`:""}</td><td><input type="date" id="sd${i}" value="${e.start_date||""}" style="max-width:160px"></td><td><input type="checkbox" id="ft${i}" ${e.full_time===false?"":"checked"}></td>
  <td>${B.ready&&B.fullTime?`<b>${B.vacation.available}</b> <span class="small muted">of ${B.vacation.earned} earned</span>`:"—".replace("—","")}</td><td>${B.ready?u.vacation.approved:""}</td><td>${B.ready&&B.fullTime?`<b>${B.sick.available}</b> <span class="small muted">of ${B.sick.yearly}</span>`:""}</td><td>${B.ready?u.sick.approved:""}</td><td>${oth}</td><td><button class="btn ghost sm" data-save="${i}">Save</button></td></tr>`}).join("")}</tbody></table></div>`;
 h+=`<h2>Record time off for someone</h2><div class="card"><p class="small">For time called in by phone, or entered after the fact. It is saved as approved.</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px 16px">
  <div><label for="rp"><b>Staff</b></label><select id="rp">${STAFF.map(s=>`<option value="${esc(s.email)}">${esc(s.name)}</option>`).join("")}</select></div>
  <div><label for="rk"><b>Type</b></label><select id="rk">${kinds.map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></div>
  <div><label for="rf"><b>First day</b></label><input type="date" id="rf"></div><div><label for="rl"><b>Last day</b></label><input type="date" id="rl"></div>
  <div><label for="rh"><b>Hours</b></label><input id="rh" inputmode="decimal"></div></div><label for="rn"><b>Note (optional)</b></label><input id="rn" style="width:100%">
  <p class="small" id="rer" style="color:var(--red)"></p><button class="btn" id="rgo">Record time off</button></div>`;
 const recent=ROWS.filter(r=>r.status!=="pending").slice(0,40);
 h+=`<h2>Recent decisions</h2>`+(recent.length?`<div class="tscroll"><table class="hometable"><tbody>${recent.map(r=>`<tr><td>${esc(nameOf(r.email))}</td><td>${md(r.first_day)}${r.last_day!==r.first_day?" to "+md(r.last_day):""}</td><td>${esc(TO.KINDS[r.kind])}</td><td>${Number(r.hours)} hours</td><td>${ST[r.status]}${r.decision_note?`<br><span class="small muted">${esc(r.decision_note)}</span>`:""}</td><td>${r.status==="approved"&&TO.parse(r.first_day)>new Date()?`<button class="btn ghost sm" data-cx="${r.id}">Cancel</button>`:""}</td></tr>`).join("")}</tbody></table></div>`:`<div class="card">No time off recorded yet.</div>`);
 $("#view").innerHTML=h;wireNav();
 document.querySelectorAll("[data-ok]").forEach(b=>b.onclick=()=>decide(b.dataset.ok,"approved",""));
 document.querySelectorAll("[data-no]").forEach(b=>b.onclick=()=>{const n=prompt("Say why it is not approved (she will see this):");if(n===null)return;if(!n.trim()){toast("Please give a reason.");return}decide(b.dataset.no,"denied",n)});
 document.querySelectorAll("[data-cx]").forEach(b=>b.onclick=()=>{const n=prompt("Cancel this approved time off? Add a note she will see:");if(n===null)return;decide(b.dataset.cx,"cancelled",n)});
 document.querySelectorAll("[data-save]").forEach(b=>b.onclick=async()=>{const i=b.dataset.save,s=STAFF[i];const sd=$("#sd"+i).value||null;
  const{error}=await c().from("staff_employment").upsert({email:s.email,full_name:s.name,start_date:sd,full_time:$("#ft"+i).checked,updated_at:new Date().toISOString()});if(error){toast(error.message);return}toast("Saved");renderTimeoff()});
 const fill=()=>{const f=$("#rf").value,l=$("#rl").value||f;if(f&&l>=f)$("#rh").value=TO.weekdayHours(f,l)||""};$("#rf").onchange=()=>{if(!$("#rl").value||$("#rl").value<$("#rf").value)$("#rl").value=$("#rf").value;fill()};$("#rl").onchange=fill;
 $("#rgo").onclick=async()=>{const er=$("#rer");er.textContent="";const f=$("#rf").value,l=$("#rl").value||f,hrs=Number($("#rh").value);if(!f||l<f||!(hrs>0)){er.textContent="Fill in the dates and hours.";return}
  const{error}=await c().rpc("to_record",{p_email:$("#rp").value,p_kind:$("#rk").value,p_first:f,p_last:l,p_hours:hrs,p_note:$("#rn").value});if(error){er.textContent=error.message;return}toast("Recorded");renderTimeoff()}}
async function decide(id,status,note){const{error}=await c().rpc("to_decide",{p_id:Number(id),p_status:status,p_note:note||null});if(error){toast(error.message);return}
 try{const ses=await BHC.session();await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/timeoff-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({id:Number(id),event:"decision"})})}catch(e){}
 toast(status==="approved"?"Approved. She will get an email.":status==="denied"?"Not approved. She will get an email.":"Cancelled. She will get an email.");renderTimeoff()}
/* open straight to Time Off from the request email link */
if(location.hash==="#timeoff"){let n=0;const t=setInterval(()=>{n++;const b=document.querySelector("#navTo");if(b){clearInterval(t);b.click()}else if(n>40)clearInterval(t)},500)}
})();
