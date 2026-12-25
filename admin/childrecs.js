/* Staff Dashboard: medical, dental and therapy paperwork families send for a child (Ms. Orr, December 25, 2026).
   Staff open it, put it on file (which updates the child's health record) or send it back. Tables: ops/child-records-v1.sql */
(function(){
const c=()=>BHC.client();let ROWS=[],PL={},TAB="submitted";
const KIND={medical:"Medical checkup",sick:"Sick visit, urgent care or ER",dental:"Dental",therapy:"Therapy",medication:"Medication change or psychiatric visit",evaluation:"CANS, ECI or psychological",specialist:"Specialist, vision or hearing",immunization:"Immunizations",other:"Other"};
const KEY={med_annual:"Medical checkup (annual or well child)",med_30day:"Texas Health Steps checkup (30 days)",med_3day:"3-Day Medical Exam",dental_6mo:"6-month dental checkup",dental_initial:"First dental checkup",cans_eci:"CANS or ECI",psych_eval:"Psychological evaluation",tb_test:"TB test",immunizations:"Immunizations (records verified)"};
const GUESS={medical:"med_annual",dental:"dental_6mo",immunization:"immunizations"},HASNEXT=k=>/^(med_30day|med_annual|dental_)/.test(k);
const fmt=d=>d?new Date(String(d).slice(0,10)+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const day=t=>new Date(t).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"America/Chicago"});
async function load(){const[a,h,b]=await Promise.all([c().from("child_records").select("*").eq("status","submitted").order("submitted_at"),c().from("child_records").select("*").neq("status","submitted").order("submitted_at",{ascending:false}).limit(500),c().from("placements").select("id,child_name,home_label")]);
 if(a.error)throw a.error;if(h.error)throw h.error;if(b.error)throw b.error;ROWS=[...(a.data||[]),...(h.data||[])];PL=Object.fromEntries((b.data||[]).map(p=>[p.id,p]))}
const kindOf=r=>r.other_kind?"Other: "+r.other_kind:KIND[r.kind];
const kid=r=>(PL[r.placement_id]||{}).child_name||"Child";
/* a returned item stops counting once the family sends that kind again */
const resent=r=>r.status==="returned"&&ROWS.some(x=>x.placement_id===r.placement_id&&x.kind===r.kind&&x.id>r.id&&x.status!=="returned"),inTab=(r,s)=>r.status===s&&!resent(r);
/* a starting point staff can change: a year after a medical checkup, 6 months after a dental one */
const nextOf=(r,k)=>{if(!HASNEXT(k))return"";const d=new Date(r.visit_date+"T12:00:00Z"),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+(/^dental/.test(k)?6:12));d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return d.toISOString().slice(0,10)};
window.loadCrCount=load;
window.crNeeds=link=>ROWS.filter(r=>r.status==="submitted").map(r=>({k:"kids",since:r.submitted_at,html:`${link("cr:"+r.id,esc(kid(r)))}: ${esc(kindOf(r))} paperwork from ${esc(r.home_label)}, visit on ${esc(fmt(r.visit_date))}.`}));
function card(r){const edit=area("children","edit"),g=GUESS[r.kind]||"";
 return`<div class="card" id="cr${r.id}"><h3 style="margin:0">${esc(kid(r))}</h3><p style="margin:4px 0"><b>${esc(kindOf(r))}</b>, visit on ${esc(fmt(r.visit_date))}</p>
 <p class="small muted" style="margin:0">Sent ${esc(day(r.submitted_at))} by ${esc(r.submitted_name||r.home_label)} (${esc(r.home_label)})</p>${r.note?`<p style="margin:8px 0 0">${esc(r.note)}</p>`:""}
 <p style="margin:8px 0">${r.files.map((f,i)=>`<button class="btn ghost sm" data-crf="${esc(f)}">Open ${esc(r.names[i]||"file "+(i+1))}</button>`).join(" ")}</p>
 ${r.status==="submitted"&&edit?`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px"><div><label class="small" for="ck${r.id}">Update this health record</label><select id="ck${r.id}" data-crk="${r.id}" style="width:100%"><option value="">Keep it on file only</option>${Object.entries(KEY).map(([k,l])=>`<option value="${k}" ${k===g?"selected":""}>${esc(l)}</option>`).join("")}</select></div>
 <div id="cnw${r.id}" ${HASNEXT(g)?"":"hidden"}><label class="small" for="cn${r.id}">Next one due</label><input type="date" id="cn${r.id}" value="${nextOf(r,g)}" style="width:100%"><span class="small muted">Check this against the visit summary. Young children go more often.</span></div></div>
 <p style="margin:12px 0 0"><button class="btn sm" data-crok="${r.id}">Put on file</button> <button class="btn ghost sm" data-crno="${r.id}">Send back</button></p>
 <div id="cb${r.id}" hidden style="margin-top:8px"><label class="small" for="cr_${r.id}">What does the family need to change?</label><input id="cr_${r.id}" maxlength="500" style="width:100%"><p style="margin:6px 0 0"><button class="btn sm" data-crsend="${r.id}">Send it back to the family</button></p></div>`
 :r.status==="accepted"?`<p class="small" style="margin:0"><span class="pill ok">On file</span> by ${esc(r.reviewed_name||"")} on ${esc(day(r.reviewed_at))}${r.rec_key?`. Updated: ${esc(KEY[r.rec_key]||r.rec_key)}${r.next_due?`, next due ${esc(fmt(r.next_due))}`:""}`:""}</p>`
 :r.status==="returned"?`<p class="small" style="margin:0"><span class="pill due">Sent back</span> ${esc(r.reason||"")}</p>`:""}</div>`}
window.renderChildRecs=async function(id){const v=$("#view");if(!area("children"))return window.renderChildren();v.innerHTML=nav("children")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){v.innerHTML=nav("children")+`<div class="card">Could not load: ${esc(e.message||e)}</div>`;wireNav();return}
 if(id){const r=ROWS.find(x=>x.id===+id);if(r)TAB=r.status}
 const n=s=>ROWS.filter(r=>inTab(r,s)).length,L=ROWS.filter(r=>inTab(r,TAB));
 v.innerHTML=nav("children")+`<p class="small" style="margin:0 0 4px"><a href="#" id="crback">Back to Children</a></p><h1>Medical, dental and therapy paperwork</h1><p class="lead">What families send after a child's appointment. Putting it on file updates the child's health record.</p>
 <div class="tabs" role="tablist">${[["submitted","To review"],["returned","Sent back"],["accepted","On file"]].map(([k,l])=>`<button role="tab" aria-selected="${k===TAB}" data-crt="${k}">${l} (${n(k)})</button>`).join("")}</div>${L.map(card).join("")||`<div class="card muted">Nothing here right now.</div>`}`;
 wireNav();$("#crback").onclick=e=>{e.preventDefault();window.renderChildren()};
 const on=(s,f)=>document.querySelectorAll(s).forEach(b=>b.addEventListener(b.tagName==="SELECT"?"change":"click",()=>f(b)));
 on("[data-crt]",b=>{TAB=b.dataset.crt;window.renderChildRecs()});
 on("[data-crf]",async b=>{const w=window.open("","_blank");const{data,error}=await c().storage.from("child-records").createSignedUrl(b.dataset.crf,600);if(error||!data){if(w)w.close();toast("Could not open the file");return}BHC.log("child_record_file","");if(w){w.opener=null;w.location=data.signedUrl}else toast("Allow pop-ups to open this file")});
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
