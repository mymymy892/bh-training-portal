/* Staff Dashboard: Placements (preview). Live snapshot of homes and children, the New placement form,
   each child's first-30-days status, and the two placement emails. */
(function(){
let PLS=[],ITEMS=[],openPl=null,mode="list",editing=null;
const MAILFN="https://vlnkonohruekslfoazzx.supabase.co/functions/v1/placement-mail";
const CMS=["Haddie Mashburn","Tanya Orr","Christopher Orr"];
const SSCCS=["TFCN","OCOK","EMPOWER","DFPS","Texans Together","Other"];
const dshort=d=>d?new Date(String(d).slice(0,10)+"T12:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const dtime=d=>d?new Date(d).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"";
function ageTxt(dob){if(!dob)return"";const b=new Date(dob+"T12:00"),n=new Date();let m=(n.getFullYear()-b.getFullYear())*12+n.getMonth()-b.getMonth();if(n.getDate()<b.getDate())m--;return m<24?m+" mo":Math.floor(m/12)+" yr"}
const homesActive=()=>[...new Set((typeof APPROVED!=="undefined"?APPROVED:[]).filter(a=>a.access==="caregiver"&&a.active&&a.home_label&&(a.standing||"Active")==="Active").map(a=>a.home_label))];
const allHomes=()=>[...new Set((typeof APPROVED!=="undefined"?APPROVED:[]).filter(a=>a.access==="caregiver"&&a.active&&a.home_label).map(a=>a.home_label))].sort();
const itemsOf=id=>{const m={};ITEMS.filter(i=>i.placement_id===id).forEach(i=>m[i.item]=i);return m};

window.renderPlacements=async function(){
 $("#view").innerHTML=nav("placements")+`<div class="card">Loading…</div>`;wireNav();
 const c=BHC.client();
 if(typeof APPROVED==="undefined"||!APPROVED.length){try{await loadApproved()}catch(e){}}
 const[a,b]=await Promise.all([c.from("placements").select("*").order("placement_date",{ascending:false}),c.from("placement_items").select("*")]);
 if(a.error){$("#view").innerHTML=nav("placements")+`<div class="card">Could not load: ${esc(a.error.message)}</div>`;wireNav();return}
 PLS=a.data||[];ITEMS=b.data||[];draw()};

function census(){
 const open=PLS.filter(p=>!p.discharge_date),now=new Date(),m0=new Date(now.getFullYear(),now.getMonth(),1);
 const homesWith=new Set(open.map(p=>p.home_label)),act=homesActive();
 const tile=(n,l,sub)=>`<div class="pt"><div class="pn">${n}</div><div class="pl">${l}</div>${sub?`<div class="ps">${sub}</div>`:""}</div>`;
 return `<div class="ptiles">${tile(act.length,"Active homes",`${act.filter(h=>homesWith.has(h)).length} with children, ${act.filter(h=>!homesWith.has(h)).length} open`)}${tile(open.length,"Children placed",`${open.filter(p=>p.t3c).length} served under T3C`)}${tile(PLS.filter(p=>new Date(p.placement_date+"T12:00")>=m0).length,"Placed this month","")}${tile(PLS.filter(p=>p.discharge_date&&new Date(p.discharge_date+"T12:00")>=m0).length,"Discharged this month","")}</div>`}

function status30(p){
 const it=window.PL_ITEMS(p),done=itemsOf(p.id),now=new Date();
 if((now-new Date(p.placement_date+"T12:00"))/864e5>75)return null;
 const fam=it.filter(i=>i.who==="family"&&!i.noDue&&!i.optional);
 const late=fam.filter(i=>!done[i.key]?.done_at&&i.due&&i.due<now).length,left=fam.filter(i=>!done[i.key]?.done_at).length;
 return {late,left,total:fam.length}}

function draw(){
 const css=`<style>.ptiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:10px 0 16px}.pt{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px}.pn{font-size:2rem;font-weight:700;color:var(--brown-dk,#5E3920);line-height:1}.pl{font-weight:600;margin-top:4px}.ps{font-size:.85rem;color:var(--muted)}.kid{display:block;width:100%;text-align:left;background:none;border:0;padding:6px 0;font:inherit;cursor:pointer;color:inherit}.kid:hover b{text-decoration:underline}.pgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px 16px}.pgrid label{font-weight:600;font-size:.9rem;display:block;margin:0 0 3px}.pgrid input,.pgrid select{width:100%}.chk2{display:flex;gap:8px;align-items:center;font-weight:400!important}.chk2 input{width:auto!important}</style>`;
 if(mode==="form")return drawForm(css);
 const open=PLS.filter(p=>!p.discharge_date),byHome={};open.forEach(p=>(byHome[p.home_label]=byHome[p.home_label]||[]).push(p));
 const homes=allHomes().filter(h=>byHome[h]||homesActive().includes(h)).sort((x,y)=>(byHome[y]||[]).length-(byHome[x]||[]).length||x.localeCompare(y));
 Object.keys(byHome).forEach(h=>{if(!homes.includes(h))homes.push(h)});
 $("#view").innerHTML=nav("placements")+css+`<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><h1 style="margin-bottom:0">Placements <span class="pill due" style="vertical-align:middle">Preview</span></h1><p class="lead" style="margin-top:4px">Always current. Updated the moment a placement or discharge is entered.</p></div><button class="btn" id="plNew">New placement</button></div>
 ${census()}
 <div class="tscroll"><table class="hometable"><thead><tr><th>Home</th><th>Children</th><th>First 30 days</th></tr></thead><tbody>
 ${homes.map(h=>{const kids=(byHome[h]||[]).sort((a,b)=>a.placement_date<b.placement_date?1:-1);
  return `<tr><td data-l="Home"><b>${esc(h)}</b>${kids.length?"":`<br><span class="small muted">No children placed</span>`}</td><td data-l="Children">${kids.map(p=>`<button class="kid" data-pl="${p.id}"><b>${esc(p.child_name)}</b> <span class="small muted">${esc(ageTxt(p.child_dob))} · placed ${esc(dshort(p.placement_date))} · ${esc([p.sscc,p.service_level].filter(Boolean).join(" "))}${p.t3c?" · T3C":""}</span></button>`).join("")}</td>
  <td data-l="First 30 days">${kids.map(p=>{const s=status30(p);return `<div class="small" style="padding:6px 0">${s?(s.late?`<span class="pill over">${s.late} past due</span> `:"")+(s.left?`<span class="pill due">${s.left} of ${s.total} open</span>`:`<span class="pill ok">Complete</span>`):`<span class="muted">Past 30 days</span>`}</div>`}).join("")}</td></tr>`}).join("")}
 </tbody></table></div>
 <p class="small muted">Recently discharged: ${PLS.filter(p=>p.discharge_date).slice(0,5).map(p=>esc(p.child_name)+" ("+esc(dshort(p.discharge_date))+")").join(", ")||"none yet"}</p>
 <div id="plDetail"></div>`;
 wireNav();
 $("#plNew").onclick=()=>{editing=null;mode="form";draw()};
 document.querySelectorAll("[data-pl]").forEach(b=>b.onclick=()=>{openPl=+b.dataset.pl;detail()});
 if(openPl)detail()}

function detail(){
 const p=PLS.find(x=>x.id===openPl);if(!p)return;
 const it=window.PL_ITEMS(p),done=itemsOf(p.id),now=new Date();
 const box=$("#plDetail");
 box.innerHTML=`<div class="card" id="plCard"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 style="margin:0">${esc(p.child_name)}</h2><span><button class="btn ghost sm" id="plEdit">Edit</button> ${p.discharge_date?"":`<button class="btn ghost sm" id="plDis">Discharge</button>`} <button class="btn ghost sm" id="plClose">Close</button></span></div>
 <p class="small muted">${esc(p.home_label)} · born ${esc(dshort(p.child_dob))} · placed ${esc(dshort(p.placement_date))}${p.new_to_care?" · new to care (removed "+esc(dshort(p.removal_date||p.placement_date))+")":""} · ${esc([p.sscc,p.service_level].filter(Boolean).join(" "))}${p.t3c?" · T3C":""} · case manager ${esc(p.case_manager||"not set")}</p>
 <p class="small">Caseworker: ${esc(p.cw_name||"not set")}${p.cw_phone?" · "+esc(p.cw_phone):""}${p.cw_email?" · "+esc(p.cw_email):""}${p.cw_sup_name?"<br>Supervisor: "+esc(p.cw_sup_name)+(p.cw_sup_email?" · "+esc(p.cw_sup_email):""):""}</p>
 <h3>Emails</h3>
 <table class="hometable"><tbody>
 <tr><td>Welcome to the family</td><td>${p.welcome_sent_at?`Sent ${esc(dtime(p.welcome_sent_at))} to ${esc(p.welcome_sent_to)}`:p.welcome_error?`<span class="pill over">Not sent</span> ${esc(p.welcome_error)}`:`<span class="pill due">Not sent</span>`} ${p.discharge_date?"":`<button class="btn ghost sm" data-mail="welcome">${p.welcome_sent_at?"Send again":"Send now"}</button>`}</td></tr>
 <tr><td>Records request to the caseworker</td><td>${p.records_sent_at?`Sent ${esc(dtime(p.records_sent_at))} to ${esc(p.records_sent_to)}`:p.records_error?`<span class="pill over">Not sent</span> ${esc(p.records_error)}`:`<span class="pill due">Not sent</span>`} ${p.discharge_date?"":`<button class="btn ghost sm" data-mail="records">${p.records_sent_at?"Send again":"Send now"}</button>`}</td></tr>
 </tbody></table>
 <h3>First 30 days</h3>
 <table class="hometable"><thead><tr><th>Item</th><th>Due</th><th>Status</th></tr></thead><tbody>
 ${it.map(i=>{const d=done[i.key];const isDone=!!(d&&d.done_at);const late=!isDone&&i.due&&i.due<now&&!i.noDue&&!i.optional;
  return `<tr><td>${esc(i.label)}${i.optional?' <span class="small muted">(if needed)</span>':""}</td><td>${i.noDue?"":i.timed?esc(dtime(i.due)):esc(window.PL_FMT(i.due))}</td><td>${i.who==="staff"?"":isDone?`<span class="pill ok">Done ${esc(dshort(d.done_at))}</span>`:late?`<span class="pill over">Past due</span>`:`<span class="pill due">Open</span>`}${d&&d.note?`<br><span class="small">${esc(d.note)}</span>`:""}${d&&d.file_path?` <button class="btn ghost sm" data-file="${esc(d.file_path)}">Open file</button>`:""}${i.who==="staff"?"":` <button class="btn ghost sm" data-tog="${i.key}|${isDone?0:1}">${isDone?"Undo":"Mark done"}</button>`}</td></tr>`}).join("")}
 </tbody></table></div>`;
 $("#plCard").scrollIntoView({block:"start"});
 $("#plClose").onclick=()=>{openPl=null;box.innerHTML=""};
 $("#plEdit").onclick=()=>{editing=p;mode="form";draw()};
 $("#plDis")&&($("#plDis").onclick=async()=>{const d=prompt("Discharge date (MM/DD/YYYY):",new Date().toLocaleDateString("en-US"));if(!d)return;const m=d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(!m){toast("Use MM/DD/YYYY");return}const r=prompt("Reason (optional):","")||"";
  const{error}=await BHC.client().rpc("pl_discharge",{p_id:p.id,p_date:`${m[3]}-${m[1].padStart(2,"0")}-${m[2].padStart(2,"0")}`,p_reason:r});if(error){toast(error.message);return}toast("Discharge saved");openPl=null;renderPlacements()});
 document.querySelectorAll("[data-mail]").forEach(b=>b.onclick=()=>sendMail(p,b.dataset.mail));
 document.querySelectorAll("[data-tog]").forEach(b=>b.onclick=async()=>{const[k,on]=b.dataset.tog.split("|");const{error}=await BHC.client().rpc("pl_item",{p_id:p.id,p_item:k,p_file:null,p_note:null,p_done:on==="1"});if(error){toast(error.message);return}renderPlacements()});
 document.querySelectorAll("[data-file]").forEach(b=>b.onclick=async()=>{const w=window.open("","_blank");const{data,error}=await BHC.client().storage.from("certificates").createSignedUrl(b.dataset.file,300);if(error||!data){if(w)w.close();toast("Could not open the file");return}w.location=data.signedUrl});
}

async function sendMail(p,kind){
 const who=kind==="welcome"?"the family's email addresses on file":(p.cw_email||"(no caseworker email)")+(p.cw_sup_email?", copy to "+p.cw_sup_email:"");
 if(!confirm((kind==="welcome"?"Send the welcome email to ":"Send the records request to ")+who+"?"))return;
 try{const ses=await BHC.session();const r=await fetch(MAILFN,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({placement_id:p.id,kind})});const j=await r.json();toast(j.sent?"Sent to "+j.to:"Not sent: "+(j.error||"unknown"))}catch(e){toast("Not sent")}
 renderPlacements()}

function drawForm(css){
 const p=editing||{};const v=k=>esc(p[k]==null?"":p[k]);
 const sd=p.seven_day_at?new Date(new Date(p.seven_day_at).getTime()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,16):"";
 $("#view").innerHTML=nav("placements")+css+`<h1>${editing?"Edit placement":"New placement"}</h1>
 <p class="lead">${editing?"":"Saving this starts the family's first-30-days checklist and updates the snapshot. You choose below whether to send the two emails now."}</p>
 <div class="card"><h3 style="margin-top:0">Child</h3><div class="pgrid">
  <div><label for="f_name">Child's name (Last, First)</label><input id="f_name" value="${v("child_name")}"></div>
  <div><label for="f_dob">Date of birth</label><input id="f_dob" type="date" value="${v("child_dob")}"></div>
  <div><label for="f_sex">Sex</label><select id="f_sex"><option value=""></option>${["F","M"].map(s=>`<option ${p.sex===s?"selected":""}>${s}</option>`).join("")}</select></div>
  <div><label for="f_id">DFPS Person ID</label><input id="f_id" value="${v("dfps_id")}"></div>
  <div><label for="f_county">County</label><input id="f_county" value="${v("county")}"></div></div>
 <h3>Placement</h3><div class="pgrid">
  <div><label for="f_home">Foster home</label><select id="f_home"><option value="">Choose a home</option>${allHomes().map(h=>`<option ${p.home_label===h?"selected":""}>${esc(h)}</option>`).join("")}</select></div>
  <div><label for="f_pd">Placement date</label><input id="f_pd" type="date" value="${v("placement_date")}"></div>
  <div><label for="f_sscc">SSCC</label><select id="f_sscc"><option value=""></option>${SSCCS.map(s=>`<option ${p.sscc===s?"selected":""}>${s}</option>`).join("")}</select></div>
  <div><label for="f_lvl">Service level or T3C Service Package</label><input id="f_lvl" value="${v("service_level")}"></div>
  <div><label class="chk2"><input type="checkbox" id="f_t3c" ${p.t3c?"checked":""}> Served under T3C</label></div>
  <div><label class="chk2"><input type="checkbox" id="f_new" ${p.new_to_care?"checked":""}> First placement after coming into care</label></div>
  <div id="remBox"><label for="f_rem">Date the child came into care (removal)</label><input id="f_rem" type="date" value="${v("removal_date")}"></div>
  <div><label class="chk2"><input type="checkbox" id="f_3d" ${p.three_day_needed?"checked":""}> Caseworker says a 3-Day Medical Exam is needed</label></div></div>
 <h3>People</h3><div class="pgrid">
  <div><label for="f_cm">Benevolent House case manager</label><select id="f_cm">${CMS.map(s=>`<option ${p.case_manager===s?"selected":""}>${s}</option>`).join("")}</select></div>
  <div><label for="f_7">7-day visit (date and time)</label><input id="f_7" type="datetime-local" value="${sd}"></div>
  <div><label for="f_cw">Caseworker name</label><input id="f_cw" value="${v("cw_name")}"></div>
  <div><label for="f_cwp">Caseworker phone</label><input id="f_cwp" value="${v("cw_phone")}"></div>
  <div><label for="f_cwe">Caseworker email</label><input id="f_cwe" type="email" value="${v("cw_email")}"></div>
  <div><label for="f_sup">Caseworker's supervisor</label><input id="f_sup" value="${v("cw_sup_name")}"></div>
  <div><label for="f_supe">Supervisor email</label><input id="f_supe" type="email" value="${v("cw_sup_email")}"></div></div>
 ${editing?"":`<h3>Emails</h3><label class="chk2"><input type="checkbox" id="m_w" checked> Send the welcome email and checklist to the family now</label><label class="chk2" style="margin-top:6px"><input type="checkbox" id="m_r" checked> Send the records request to the caseworker now (copy to the supervisor)</label>`}
 <p class="small" id="f_err" style="color:var(--red)"></p>
 <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="f_save">${editing?"Save changes":"Save placement"}</button><button class="btn ghost" id="f_cancel">Cancel</button></p></div>`;
 wireNav();
 const rem=()=>{$("#remBox").style.display=$("#f_new").checked?"":"none"};$("#f_new").onchange=rem;rem();
 $("#f_cancel").onclick=()=>{mode="list";editing=null;draw()};
 $("#f_save").onclick=async()=>{const e=$("#f_err");e.textContent="";
  const q={id:editing?editing.id:"",child_name:$("#f_name").value.trim(),child_dob:$("#f_dob").value,sex:$("#f_sex").value,dfps_id:$("#f_id").value.trim(),county:$("#f_county").value.trim(),
   home_label:$("#f_home").value,placement_date:$("#f_pd").value,sscc:$("#f_sscc").value,service_level:$("#f_lvl").value.trim(),t3c:$("#f_t3c").checked,new_to_care:$("#f_new").checked,
   removal_date:$("#f_new").checked?$("#f_rem").value:"",three_day_needed:$("#f_3d").checked,case_manager:$("#f_cm").value,seven_day_at:$("#f_7").value?new Date($("#f_7").value).toISOString():"",
   cw_name:$("#f_cw").value.trim(),cw_phone:$("#f_cwp").value.trim(),cw_email:$("#f_cwe").value.trim(),cw_sup_name:$("#f_sup").value.trim(),cw_sup_email:$("#f_supe").value.trim()};
  if(!q.child_name||!q.home_label||!q.placement_date){e.textContent="Add the child's name, the home and the placement date.";return}
  if(!q.child_dob){e.textContent="Add the child's date of birth, so the due dates are right.";return}
  const okE=s=>!s||/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);if(!okE(q.cw_email)||!okE(q.cw_sup_email)){e.textContent="Check the email addresses.";return}
  const sendW=!editing&&$("#m_w").checked,sendR=!editing&&$("#m_r").checked;
  if(sendR&&!q.cw_email){e.textContent="Add the caseworker's email, or uncheck the records request.";return}
  $("#f_save").disabled=true;const{data,error}=await BHC.client().rpc("pl_save",{p:q});$("#f_save").disabled=false;
  if(error){e.textContent="Could not save: "+error.message;return}
  const ses=await BHC.session();const msgs=[];
  for(const kind of [sendW?"welcome":null,sendR?"records":null].filter(Boolean)){try{const r=await fetch(MAILFN,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({placement_id:data,kind})});const j=await r.json();msgs.push((kind==="welcome"?"Welcome":"Records request")+(j.sent?" sent":" not sent: "+(j.error||"")))}catch(x){msgs.push(kind+" not sent")}}
  toast(["Saved"].concat(msgs).join(". "));mode="list";editing=null;openPl=data;renderPlacements()};
}
})();
