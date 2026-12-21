/* Staff Dashboard: CLASS updates and home verification reports (Ms. Orr, December 21, 2026).
   Any change made in CLASS keeps two things here: the date it was updated, and the home verification report CLASS prints
   afterward (its title is "Agency Home Report"). Going forward only. Staff with Manage families; families never see these.
   The family's own verification certificate is separate and stays on their portal page. */
(function(){
let TODO=null,REPS=[];
const c=()=>BHC.client();
const D=s=>new Date(String(s).slice(0,10)+"T12:00");
const day=s=>s?D(s).toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}):"";
const flipName=h=>{h=String(h||"");const i=h.indexOf(",");return i<0?h:h.slice(0,i)};
const DOC={closing:"Closing",transfer:"Transfer",addendum:"Home study addendum"};
const KINDS={Initial:"Newly verified",Active:"Returned to active",Inactive:"Went inactive",Change:"Change to the verification",Closed:"Closed"};
const back90=d=>{const x=D(d);x.setDate(x.getDate()-90);return x.toLocaleDateString("en-CA")};
const today=()=>new Date().toLocaleDateString("en-CA",{timeZone:"America/Chicago"});
const keyOf=t=>t.paperwork_id?"w"+t.paperwork_id:"r"+t.id;
window.classLoad=async function(){TODO=null;REPS=[];if(!can("manage_families"))return;
 try{const[a,b]=await Promise.all([c().rpc("class_todo"),c().from("class_reports").select("*").order("event_date",{ascending:false}).range(0,4999)]);if(a.error||b.error)throw(a.error||b.error);TODO=a.data||[];REPS=b.data||[]}catch(e){console.warn("class_todo",e.message)}};
/* what one closing, transfer or addendum still needs; used by the Paperwork page */
window.classNeeds=w=>(TODO||[]).find(t=>t.paperwork_id===w.id)||null;
window.classReportOf=w=>REPS.find(r=>r.paperwork_id===w.id&&r.path)||null;
/* the same file name staff already use in Google Drive */
const fileName=(home,kind,d,ext)=>{const x=D(d);return `${flipName(home)}, Agency Home Report (${kind})_${x.getMonth()+1}.${x.getDate()}.${x.getFullYear()}.${ext}`};
const TYPES={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",heic:"image/heic",webp:"image/webp"};
async function put(f,pid){const e=(f.name.split(".").pop()||"").toLowerCase();if(!TYPES[e])throw new Error("Choose a PDF or a photo of the report.");if(f.size>15728640)throw new Error("That file is over 15 MB.");
 const s=await BHC.session();const path=`sup/${s.user.id}/PW${pid||0}-${Date.now()}-1.${e}`;const u=await c().storage.from("paperwork").upload(path,f,{upsert:false,contentType:TYPES[e]});if(u.error)throw new Error("The report did not upload. Please try again.");return{path,ext:e}}
async function openRep(path){const t=window.open("","_blank");const{data,error}=await c().storage.from("paperwork").createSignedUrl(path,300);if(error||!data){if(t)t.close();toast("Could not open the report");return}if(t)t.location=data.signedUrl;else location.href=data.signedUrl}
const CSS=`<style>.cu{border-top:1px solid var(--line);padding:12px 0}.cu .cuf{display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-top:8px}.cu .cuf>div{flex:1;min-width:210px}.cu label{font-weight:600;font-size:.9rem;display:block}.cu input{width:100%}</style>`;
function row(t,showHome){const k=keyOf(t),no=(t.paperwork_id&&t.doc==="addendum"&&t.need_date)||(!t.paperwork_id);
 return `<div class="cu" data-cu="${k}"><b>${showHome?esc(t.home)+": ":""}${esc(t.doc?DOC[t.doc]||t.doc:KINDS[t.kind]||t.kind)}</b>, ${esc(day(t.event_date))}${t.why?`<br><span class="small">${esc(t.why)}.</span>`:""}
 <div class="cuf"><div>${t.need_date?`<label for="cud_${k}">Date updated in CLASS</label><input type="date" id="cud_${k}" min="${back90(t.event_date)}" max="${today()}">`:`<span class="small">Updated in CLASS on ${esc(day(t.class_on))}</span>`}</div>
 ${t.need_report?`<div><label for="cuf_${k}">Home verification report</label><input type="file" id="cuf_${k}" accept=".pdf,image/*"></div>`:""}</div>
 <p style="margin:8px 0 0;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-cusave="${k}">Save</button>${no?`<button class="btn ghost sm" data-cuno="${k}">No CLASS update needed</button>`:""}</p><div data-cubox="${k}"></div><p class="small" role="alert" data-cuerr="${k}" style="color:var(--red);margin:4px 0 0"></p></div>`}
window.classCard=function(){if(TODO===null)return `<div class="card" role="status">The CLASS updates list could not load. Refresh the page to try again.</div>`;if(!TODO.length)return"";
 return CSS+`<div class="card" id="classCard"><h2 style="margin-top:0">CLASS updates to finish (${TODO.length})</h2><p class="small" style="margin-top:0">After you update a home in CLASS, enter the date and upload the home verification report (CLASS titles it Agency Home Report). You can save one now and the other later. Changes recorded before December 21, 2026 only need the date.</p>${TODO.map(t=>row(t,true)).join("")}</div>`};
window.classWire=function(done,isDirty){const get=k=>(TODO||[]).find(t=>keyOf(t)===k);
 document.querySelectorAll("[data-cusave]").forEach(b=>b.onclick=async()=>{const k=b.dataset.cusave,t=get(k),e=document.querySelector(`[data-cuerr="${k}"]`),dv=($("#cud_"+k)||{}).value||"",f=(($("#cuf_"+k)||{}).files||[])[0];e.textContent="";if(isDirty&&isDirty()){e.textContent="Save the form below first.";return}
  if(!dv&&!f){e.textContent=t.need_date&&t.need_report?"Add the date, the report, or both.":t.need_date?"Choose the date it was updated in CLASS.":"Choose the report.";return}
  b.disabled=true;b.textContent="Saving…";try{let up=null;if(f)up=await put(f,t.paperwork_id);const on=dv||t.class_on||t.event_date;
   const{error}=await c().rpc("class_save",{p_id:t.paperwork_id?null:t.id,p_paperwork:t.paperwork_id,p_home:t.home,p_kind:t.kind,p_date:dv||null,p_path:up?up.path:null,p_name:up?fileName(t.home,t.kind,on,up.ext):null});if(error)throw error;
   const left=(t.need_date&&!dv)?"Saved. The CLASS date is still needed.":(t.need_report&&!f)?"Saved. The home verification report is still needed.":"Saved";toast(left);await done()}catch(x){b.disabled=false;b.textContent="Save";e.textContent=x.message||"Could not save"}});
 document.querySelectorAll("[data-cuno]").forEach(b=>b.onclick=()=>{const k=b.dataset.cuno,t=get(k),box=document.querySelector(`[data-cubox="${k}"]`);box.innerHTML=`<div style="margin-top:8px"><label for="cun_${k}">Why no CLASS update was needed</label><input id="cun_${k}" type="text" maxlength="500"><p style="margin:6px 0 0"><button class="btn sm">Save the reason</button></p></div>`;$("#cun_"+k).focus();
  box.querySelector("button").onclick=async()=>{const n=$("#cun_"+k).value.trim(),e=document.querySelector(`[data-cuerr="${k}"]`);if(n.length<10){e.textContent="Add a short reason.";return}const{error}=t.paperwork_id?await c().rpc("pw_ccr_skip",{p_id:t.paperwork_id,p_note:n}):await c().rpc("class_skip",{p_id:t.id,p_note:n});if(error){e.textContent=error.message;return}toast("Saved: no CLASS update needed");await done()}});
 document.querySelectorAll("[data-curep]").forEach(b=>b.onclick=()=>openRep(b.dataset.curep))};
/* the family's page: every report on file for this home, what is still needed, and a way to add one */
window.classFamily=async function(x,box){if(!box||!can("manage_families"))return;await window.classLoad();if(!box.isConnected)return;
 if(TODO===null){box.innerHTML=`<div class="card" role="status">Home verification reports could not load. Refresh the page to try again.</div>`;return}
 const need=TODO.filter(t=>t.home===x.home),have=REPS.filter(r=>r.home_label===x.home&&r.path),skipped=REPS.filter(r=>r.home_label===x.home&&r.skip_at);
 if((x.standing==="Applicant"||x.standing==="Withdrawn")&&!need.length&&!have.length){box.innerHTML="";return}
 box.innerHTML=CSS+`<div class="card"><h2 style="margin-top:0">Home verification reports</h2><p class="small muted" style="margin-top:0">The report CLASS prints after each update (Agency Home Report). Only Benevolent House staff see these. The family has their own verification certificate on their portal page.</p>
 ${need.length?`<p style="margin:0"><b>Still needed</b></p>${need.map(t=>row(t,false)).join("")}`:""}
 ${have.length?`<ul style="margin:8px 0;padding-left:20px">${have.map(r=>`<li style="margin:6px 0"><button class="btn ghost sm" data-curep="${esc(r.path)}">Open</button> ${esc(KINDS[r.kind]||r.kind)}, ${esc(day(r.event_date))} <span class="small muted">Uploaded by ${esc(r.up_name||"staff")}, ${esc(new Date(r.up_at).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"America/Chicago"}))}. ${r.filed_at?"Saved in Google Drive.":"Waiting to be saved to Google Drive (weekdays about 12:40 PM and 5:40 PM)."}</span></li>`).join("")}</ul>`:need.length?"":`<p class="muted" style="margin:0">None uploaded yet. Reports from before December 21, 2026 are in Google Drive.</p>`}
 ${skipped.length?`<details class="legend"><summary>No CLASS update was needed (${skipped.length})</summary>${skipped.map(r=>`<p style="margin:6px 0 0">${esc(KINDS[r.kind])}, ${esc(day(r.event_date))}: ${esc(r.skip_note)} (${esc(r.skip_name||"staff")})</p>`).join("")}</details>`:""}
 <p class="noprint" style="margin:10px 0 0"><button class="btn ghost sm" id="cuAdd">Add a report</button></p><div id="cuNew"></div></div>`;
 const again=()=>window.classFamily(x,box);window.classWire(again);
 $("#cuAdd").onclick=()=>{$("#cuAdd").style.display="none";$("#cuNew").innerHTML=`<div class="cu"><div class="cuf"><div><label for="cun_k">What was updated in CLASS</label><select id="cun_k" style="width:100%">${Object.entries(KINDS).map(([k,t])=>`<option value="${k}" ${k==="Change"?"selected":""}>${t}</option>`).join("")}</select></div><div><label for="cun_d">Date updated in CLASS</label><input type="date" id="cun_d" max="${today()}"></div><div><label for="cun_f">Home verification report</label><input type="file" id="cun_f" accept=".pdf,image/*"></div></div><p style="margin:8px 0 0"><button class="btn sm" id="cun_s">Save</button> <button class="btn ghost sm" id="cun_x">Cancel</button></p><p class="small" role="alert" id="cun_e" style="color:var(--red)"></p></div>`;
  $("#cun_x").onclick=()=>{$("#cuNew").innerHTML="";$("#cuAdd").style.display=""};
  $("#cun_s").onclick=async e=>{const d=$("#cun_d").value,f=$("#cun_f").files[0],k=$("#cun_k").value,b=e.target;if(!d||!f){$("#cun_e").textContent="Add both the date and the report.";return}b.disabled=true;try{const up=await put(f,0);const{error}=await c().rpc("class_save",{p_id:null,p_paperwork:null,p_home:x.home,p_kind:k,p_date:d,p_path:up.path,p_name:fileName(x.home,k,d,up.ext)});if(error)throw error;toast("Report saved");await again()}catch(z){b.disabled=false;$("#cun_e").textContent=z.message||"Could not save"}}}};
})();
