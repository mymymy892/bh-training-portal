/* Staff Dashboard: medical, dental and therapy paperwork families send for a child (Ms. Orr, December 25, 2026).
   Staff open it, put it on file (which updates the child's health record) or send it back. Tables: ops/child-records-v1.sql */
(function(){
const c=()=>BHC.client();let ROWS=[],PL={},LOGS={},TAB="submitted";
/* whether the Medical Audit tab of the Trackers has caught up with what was put on file */
async function logs(ids){if(!ids.length)return{};const r=await c().from("tracker_log").select("ref,status,detail").like("ref","k:%").limit(2000);return Object.fromEntries(((r&&r.data)||[]).map(x=>[x.ref,x]))}
const trk=(r,L)=>{if(r.status!=="accepted"||!r.rec_key)return"";const l=L["k:"+r.id];return !l?"":l.status==="check"?`<br><span class="pill due">Update the Trackers by hand</span> <span class="small muted">${esc(l.detail||"")}</span>`:`<br><span class="small muted">Trackers updated</span>`};
const KIND={medical:"Medical checkup",sick:"Sick visit, urgent care or ER",dental:"Dental",therapy:"Therapy",medication:"Medication change or psychiatric visit",evaluation:"CANS, ECI or psychological",specialist:"Specialist, vision or hearing",immunization:"Immunizations",other:"Other"};
const KEY={med_annual:"Medical checkup (annual or well child)",med_30day:"Texas Health Steps checkup (30 days)",med_3day:"3-Day Medical Exam",dental_6mo:"6-month dental checkup",dental_initial:"First dental checkup",cans_eci:"CANS or ECI",psych_eval:"Psychological evaluation",tb_test:"TB test",immunizations:"Immunizations (records verified)"};
window.CR_KIND=KIND;const GUESS={medical:"med_annual",dental:"dental_6mo",immunization:"immunizations"},HASNEXT=k=>/^(med_30day|med_annual|dental_)/.test(k);
const fmt=d=>d?new Date(String(d).slice(0,10)+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const day=t=>new Date(t).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"America/Chicago"});
async function load(){const[a,h,b]=await Promise.all([c().from("child_records").select("*").eq("status","submitted").order("submitted_at"),c().from("child_records").select("*").neq("status","submitted").order("submitted_at",{ascending:false}).limit(500),c().from("placements").select("id,child_name,home_label")]);
 if(a.error)throw a.error;if(h.error)throw h.error;if(b.error)throw b.error;ROWS=[...(a.data||[]),...(h.data||[])];LOGS=await logs(ROWS.filter(r=>r.rec_key).map(r=>r.id));PL=Object.fromEntries((b.data||[]).map(p=>[p.id,p]))}
const kindOf=r=>r.other_kind?"Other: "+r.other_kind:KIND[r.kind];
const kid=r=>(PL[r.placement_id]||{}).child_name||"Child";
/* a returned item stops counting once the family sends it again */
const resent=r=>r.status==="returned"&&ROWS.some(x=>x.replaces===r.id),inTab=(r,s)=>r.status===s&&!resent(r);
/* a starting point staff can change: a year after a medical checkup, 6 months after a dental one */
const nextOf=(r,k)=>{if(!HASNEXT(k))return"";const d=new Date(r.visit_date+"T12:00:00Z"),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+(/^dental/.test(k)?6:12));d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return d.toISOString().slice(0,10)};
window.loadCrCount=load;
window.crNeeds=link=>ROWS.filter(r=>r.status==="submitted").map(r=>({k:"kids",since:r.submitted_at,html:`${link("cr:"+r.id,esc(kid(r)))}: ${esc(kindOf(r))} paperwork from ${esc(r.home_label)}, visit on ${esc(fmt(r.visit_date))}.`})).concat(ROWS.filter(r=>r.rec_key&&(LOGS["k:"+r.id]||{}).status==="check").map(r=>({k:"kids",since:r.reviewed_at,html:`${link("cr:"+r.id,esc(kid(r)))}: change this on the Trackers by hand. ${esc(LOGS["k:"+r.id].detail||"")}`})));
function card(r){const edit=area("children","edit"),g=GUESS[r.kind]||"";
 return`<div class="card" id="cr${r.id}"><h3 style="margin:0">${esc(kid(r))}</h3><p style="margin:4px 0"><b>${esc(kindOf(r))}</b>, visit on ${esc(fmt(r.visit_date))}</p>
 <p class="small muted" style="margin:0">${r.source==="staff"?`Added ${esc(day(r.submitted_at))} by ${esc(r.submitted_name||"staff")}, Benevolent House`:`Sent ${esc(day(r.submitted_at))} by ${esc(r.submitted_name||r.home_label)}`} (${esc(r.home_label)})</p>${r.note?`<p style="margin:8px 0 0">${esc(r.note)}</p>`:""}
 <p style="margin:8px 0">${r.files.map((f,i)=>`<button class="btn ghost sm" data-crf="${esc(f)}">Open ${esc(r.names[i]||"file "+(i+1))}</button>`).join(" ")}</p>
 ${r.status==="submitted"&&edit?`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px"><div><label class="small" for="ck${r.id}">Update this health record</label><select id="ck${r.id}" data-crk="${r.id}" style="width:100%"><option value="">Keep it on file only</option>${Object.entries(KEY).map(([k,l])=>`<option value="${k}" ${k===g?"selected":""}>${esc(l)}</option>`).join("")}</select></div>
 <div id="cnw${r.id}" ${HASNEXT(g)?"":"hidden"}><label class="small" for="cn${r.id}">Next one due</label><input type="date" id="cn${r.id}" value="${nextOf(r,g)}" style="width:100%"><span class="small muted">Check this against the visit summary. Young children go more often.</span></div></div>
 <p style="margin:12px 0 0"><button class="btn sm" data-crok="${r.id}">Put on file</button> <button class="btn ghost sm" data-crno="${r.id}">Send back</button></p>
 <div id="cb${r.id}" hidden style="margin-top:8px"><label class="small" for="cr_${r.id}">What does the family need to change?</label><input id="cr_${r.id}" maxlength="500" style="width:100%"><p style="margin:6px 0 0"><button class="btn sm" data-crsend="${r.id}">Send it back to the family</button></p></div>`
 :r.status==="accepted"?`<p class="small" style="margin:0"><span class="pill ok">On file</span> by ${esc(r.reviewed_name||"")} on ${esc(day(r.reviewed_at))}${r.rec_key?`. Updated: ${esc(KEY[r.rec_key]||r.rec_key)}${r.next_due?`, next due ${esc(fmt(r.next_due))}`:""}`:""}${trk(r,LOGS)}</p>`
 :r.status==="returned"?`<p class="small" style="margin:0"><span class="pill due">Sent back</span> ${esc(r.reason||"")}</p>`:""}</div>`}
async function openFile(p){const w=window.open("","_blank");const{data,error}=await c().storage.from("child-records").createSignedUrl(p,600);if(error||!data){if(w)w.close();toast("Could not open the file");return}BHC.log("child_record_file","");if(w){w.opener=null;w.location=data.signedUrl}else toast("Allow pop-ups to open this file")}
/* The child's page: what is on file, and Upload paperwork for staff. One step: the file goes on file and the health date updates. */
const TYPES={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",heic:"image/heic",heif:"image/heif",webp:"image/webp"};
const extOf=f=>(f.name.split(".").pop()||"").toLowerCase();
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Chicago"}).format(new Date());
const uuid=()=>crypto.randomUUID();
window.childPaper=async function(box,pid,ids){if(!box||!pid||!area("children"))return;const edit=area("children","edit");
 const r=await c().from("child_records").select("*").in("placement_id",ids).order("visit_date",{ascending:false}).order("id",{ascending:false});
 if(r.error){box.innerHTML=`<div class="card"><h2 style="margin-top:0">Medical, dental and therapy paperwork</h2><p class="small" style="color:var(--red)">Could not load. Please refresh the page.</p></div>`;return}
 const all=r.data||[],TL=await logs(all.filter(x=>x.rec_key).map(x=>x.id)),L=all.filter(x=>!(x.status==="returned"&&all.some(z=>z.replaces===x.id)));
 const row=x=>`<li class="ff-row"><span><b>${esc(kindOf(x))}</b>, ${esc(fmt(x.visit_date))}<br><span class="small muted">${x.source==="staff"?"Added by":"Sent by"} ${esc(x.submitted_name||x.home_label)}, ${esc(day(x.submitted_at))}${x.next_due?`. Next due ${esc(fmt(x.next_due))}`:""}</span>${trk(x,TL)}${x.note?`<br><span class="small">${esc(x.note)}</span>`:""}<br>${x.files.map((f,i)=>`<button class="btn ghost sm" style="margin:6px 6px 0 0" data-pf="${esc(f)}">Open ${esc(x.names[i]||"file "+(i+1))}</button>`).join("")}</span>${x.status==="submitted"?`<button class="btn sm" data-prv="${x.id}">${edit?"Review it":"View it"}</button>`:x.status==="returned"?'<span class="pill due">Sent back to the family</span>':'<span class="pill ok">On file</span>'}</li>`;
 box.innerHTML=`<style>@media(max-width:640px){#cpaper .btn{min-height:44px}}</style><div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start"><div><h2 style="margin:0">Medical, dental and therapy paperwork</h2><p class="small muted" style="margin:4px 0 0">What the family sent and what staff added in the portal. Older paperwork is in the Child File below.</p></div>${edit?'<button class="btn sm noprint" id="pu_open" aria-expanded="false">Upload paperwork</button>':""}</div>
 <div id="pu" hidden style="border-top:1px solid var(--line);margin-top:12px;padding-top:12px"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px"><div><label for="pu_k">What is it?</label><select id="pu_k" style="width:100%"><option value="">Choose one</option>${Object.entries(KIND).map(([k,l])=>`<option value="${k}">${esc(l)}</option>`).join("")}</select></div>
 <div id="pu_ow" hidden><label for="pu_o">Type what it is</label><input id="pu_o" maxlength="80" style="width:100%"></div><div><label for="pu_d">Date of the appointment</label><input type="date" id="pu_d" max="${today()}" style="width:100%"></div></div>
 <div style="margin-top:12px"><label for="pu_f">Photo or PDF</label><input type="file" id="pu_f" multiple accept="application/pdf,image/jpeg,image/png"><p class="small muted" style="margin:4px 0 0">Up to 6 files, 15 MB each.</p></div>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-top:12px"><div><label for="pu_r">Update this health record</label><select id="pu_r" style="width:100%"><option value="">Keep it on file only</option>${Object.entries(KEY).map(([k,l])=>`<option value="${k}">${esc(l)}</option>`).join("")}</select><span class="small muted">If this was not a checkup (a filling, for example), choose Keep it on file only.</span></div>
 <div id="pu_nw" hidden><label for="pu_n">Next one due</label><input type="date" id="pu_n" style="width:100%"><span class="small muted">Check this against the visit summary. Young children go more often.</span></div></div>
 <div style="margin-top:12px"><label for="pu_t">Note for staff (optional)</label><input id="pu_t" maxlength="500" style="width:100%"></div>
 <p id="pu_e" role="alert" style="color:var(--red);font-weight:700;margin:10px 0 0"></p><p style="margin:6px 0 0"><button class="btn sm" id="pu_s">Put on file</button> <button class="btn ghost sm" id="pu_c">Cancel</button></p></div>
 ${L.length?`<ul class="ff-list" style="margin-top:12px">${L.slice(0,5).map(row).join("")}</ul>${L.length>5?`<details><summary class="small" style="cursor:pointer;padding:8px 0">Show the other ${L.length-5}</summary><ul class="ff-list">${L.slice(5).map(row).join("")}</ul></details>`:""}`:'<p class="muted" style="margin:12px 0 0">Nothing has been added in the portal yet.</p>'}</div>`;
 const q=s=>box.querySelector(s);box.querySelectorAll("[data-pf]").forEach(b=>b.onclick=()=>openFile(b.dataset.pf));box.querySelectorAll("[data-prv]").forEach(b=>b.onclick=()=>window.renderChildRecs(+b.dataset.prv));
 if(!edit)return;let touched=false,warned="",key=null,sig="",up=null;
 const show=v=>{q("#pu").hidden=!v;q("#pu_open").hidden=v;q("#pu_open").setAttribute("aria-expanded",String(v))};
 const next=()=>{const k=q("#pu_r").value,d=q("#pu_d").value;q("#pu_nw").hidden=!HASNEXT(k);if(!touched)q("#pu_n").value=d&&HASNEXT(k)?nextOf({visit_date:d},k):""};
 q("#pu_open").onclick=()=>{show(true);q("#pu_k").focus()};const again=async()=>{await window.childPaper(box,pid,ids);const o=q("#pu_open");if(o)o.focus()};q("#pu_c").onclick=again;
 q("#pu_k").onchange=()=>{const k=q("#pu_k").value;q("#pu_ow").hidden=k!=="other";q("#pu_r").value=GUESS[k]||"";touched=false;next();if(k==="other")q("#pu_o").focus()};
 q("#pu_r").onchange=()=>{touched=false;next()};q("#pu_d").onchange=next;q("#pu_n").oninput=()=>touched=true;q("#pu").addEventListener("change",()=>q("#pu_e").textContent="");
 q("#pu_s").onclick=async()=>{const b=q("#pu_s"),no=(t,el)=>{q("#pu_e").textContent=t;if(el)q(el).focus()},k=q("#pu_k").value,o=k==="other"?q("#pu_o").value.trim():"",d=q("#pu_d").value,fs=[...q("#pu_f").files],rk=q("#pu_r").value,n=HASNEXT(rk)?q("#pu_n").value:"",t=q("#pu_t").value;no("");
  if(!k)return no("Choose what it is.","#pu_k");if(k==="other"&&o.length<3)return no("Type what it is.","#pu_o");if(!d)return no("Enter the date of the appointment.","#pu_d");if(d>today())return no("That date has not happened yet. Please check it.","#pu_d");
  if(!fs.length)return no("Choose a photo or PDF first.","#pu_f");if(fs.length>6)return no("Please choose 6 files or fewer.","#pu_f");const bad=fs.find(f=>!TYPES[extOf(f)]),big=fs.find(f=>f.size>15*1024*1024);if(bad)return no(`"${bad.name}" is not a photo or PDF. Save it as a PDF first.`,"#pu_f");if(big)return no(`"${big.name}" is larger than 15 MB.`,"#pu_f");
  if(HASNEXT(rk)&&!n)return no("Enter when the next one is due.","#pu_n");
  const tw=k+o.toLowerCase()+d;if(warned!==tw&&L.some(x=>x.kind===k&&x.visit_date===d&&x.status!=="returned"&&String(x.other_kind||"").toLowerCase()===o.toLowerCase())){warned=tw;return no("This kind of paperwork is already here for that date. If this is something different, press Put on file again.")}
  b.disabled=true;b.textContent="Saving…";q("#pu_c").disabled=true;
  /* one code per set of files, so pressing the button again after a lost connection never saves it twice */
  const sg=JSON.stringify([k,o,d,fs.map(f=>[f.name,f.size,f.lastModified])]);if(sg!==sig){sig=sg;key=uuid();up=null}
  try{if(!up){const ps=[];for(const f of fs){const e=extOf(f),p=`staff/${pid}-${uuid()}.${e}`,u=await c().storage.from("child-records").upload(p,f,{contentType:TYPES[e]});if(u.error)throw u.error;ps.push(p)}up=ps}
   const{data:sv,error}=await c().rpc("cr_staff_add",{p_placement:pid,p_kind:k,p_visit:d,p_files:up,p_names:fs.map(f=>f.name.slice(0,120)),p_note:t||null,p_other:o||null,p_rec:rk||null,p_next:n||null,p_key:key});if(error)throw error;
   toast(!rk?"On file.":!sv||!sv.updated?"On file. The health record was already up to date, so it was not changed.":n&&!sv.next_due?"On file. The next due date was not changed, because a later one is already on file.":"On file, and the health record is updated.");await again()}
  catch(x){no(!x.message||/fetch|network|load failed/i.test(x.message)?"It could not be saved. Check your connection and try again.":x.message);b.disabled=false;b.textContent="Put on file";q("#pu_c").disabled=false}}};
window.renderChildRecs=async function(id){const v=$("#view");if(!area("children"))return window.renderChildren();v.innerHTML=nav("children")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){v.innerHTML=nav("children")+`<div class="card">Could not load: ${esc(e.message||e)}</div>`;wireNav();return}
 if(id){const r=ROWS.find(x=>x.id===+id);if(r)TAB=r.status}
 const n=s=>ROWS.filter(r=>inTab(r,s)).length,L=ROWS.filter(r=>inTab(r,TAB));
 v.innerHTML=nav("children")+`<p class="small" style="margin:0 0 4px"><a href="#" id="crback">Back to Children</a></p><h1>Medical, dental and therapy paperwork</h1><p class="lead">What families send after a child's appointment. Putting it on file updates the child's health record. To add paperwork yourself, open the child from Children and choose Upload paperwork.</p>
 <div class="tabs" role="tablist">${[["submitted","To review"],["returned","Sent back"],["accepted","On file"]].map(([k,l])=>`<button role="tab" aria-selected="${k===TAB}" data-crt="${k}">${l} (${n(k)})</button>`).join("")}</div>${L.map(card).join("")||`<div class="card muted">Nothing here right now.</div>`}`;
 wireNav();$("#crback").onclick=e=>{e.preventDefault();window.renderChildren()};
 const on=(s,f)=>document.querySelectorAll(s).forEach(b=>b.addEventListener(b.tagName==="SELECT"?"change":"click",()=>f(b)));
 on("[data-crt]",b=>{TAB=b.dataset.crt;window.renderChildRecs()});
 on("[data-crf]",b=>openFile(b.dataset.crf));
 on("[data-crk]",b=>{const i=b.dataset.crk;$("#cnw"+i).hidden=!HASNEXT(b.value);$("#cn"+i).value=nextOf(ROWS.find(r=>r.id===+i),b.value)});
 on("[data-crno]",b=>{$("#cb"+b.dataset.crno).hidden=false;$("#cr_"+b.dataset.crno).focus()});
 const review=async(b,a)=>{b.disabled=true;const{error}=await c().rpc("cr_review",a);if(error){b.disabled=false;toast(error.message);return false}return true};
 on("[data-crok]",async b=>{const i=b.dataset.crok,k=$("#ck"+i).value,nx=HASNEXT(k)?$("#cn"+i).value:"";if(HASNEXT(k)&&!nx){toast("Enter when the next one is due.");$("#cn"+i).focus();return}
  if(await review(b,{p_id:+i,p_ok:true,p_key:k,p_next:nx||null,p_reason:null})){toast("On file");window.renderChildRecs()}});
 on("[data-crsend]",async b=>{const i=b.dataset.crsend;if(!await review(b,{p_id:+i,p_ok:false,p_key:null,p_next:null,p_reason:$("#cr_"+i).value}))return;
  let ok=false;try{const s=await BHC.session();const r=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token},body:JSON.stringify({mode:"child_rec_returned",id:+i})});ok=r.ok}catch(e){}
  toast(ok?"Sent back. The family was emailed.":"Sent back, but the email did not go out. Please call the family.");window.renderChildRecs()});
 if(id){const el=document.getElementById("cr"+id);if(el)el.scrollIntoView({block:"center"})}};
})();
