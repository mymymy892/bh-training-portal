/* Staff Dashboard: Child Care (CCMS) requests from verified families.
   Families send the signed Form 1809 and proof of work hours from /childcare/. Staff review the documents, submit the
   request to CCMS, and update the status here; each status change emails the family. Pay stubs stay in the private bucket. */
(function(){
let LIST=[],SHOWALL=false;
const c=()=>BHC.client();
const fmt=t=>t?new Date(t).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const ST={submitted:["#FFF1C9","#6B4E00","New, to review"],needs_info:["#FBE0E0","var(--red)","Waiting on the family"],sent:["#EEF4F0","#3F6B52","Submitted to CCMS"],approved:["#DDEFE3","var(--green-dk)","Approved"],denied:["#F1E8DD","var(--brown)","Not approved"],cancelled:["#F1E8DD","var(--brown)","Cancelled by family"]};
const pill=s=>{const x=ST[s]||ST.submitted;return `<span class="pill" style="background:${x[0]};color:${x[1]}">${x[2]}</span>`};
async function load(){const r=await c().from("childcare_requests").select("*").order("submitted_at",{ascending:false}).limit(500);if(r.error)throw r.error;LIST=r.data||[];count()}
function count(){window.CC_COUNT=LIST.filter(x=>x.status==="submitted").length}
window.ccNeeds=link=>LIST.filter(x=>x.status==="submitted").map(r=>({k:"care",id:r.id,home:r.home_label,since:r.submitted_at,html:`${link("care:",esc(r.home_label))}: ${r.kind==="new"?"new child care request":"day care change"} to review and submit to CCMS.`}));
window.loadCcCount=async function(){try{await load()}catch(e){window.CNT_BAD=(window.CNT_BAD||0)+1}};
const label=k=>({f1809:"Form 1809",stubs:"Pay stubs",letter:"Employer letter",self:"Self-employment form"})[(k.match(/childcare-([a-z0-9]+)-/)||[])[1]]||"File";
window.renderChildcare=async function(){DN.at("childcare",null,"Child Care");$("#view").innerHTML=nav("childcare")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){$("#view").innerHTML=nav("childcare")+`<div class="card">Child care requests are not set up yet: ${esc(e.message)}</div>`;wireNav();return}draw()};
function draw(){const open=LIST.filter(x=>["submitted","needs_info","sent"].includes(x.status));const L=SHOWALL?LIST:open;
 let h=nav("childcare")+`<h1>Child Care Requests</h1><p class="muted">Families send these from the portal. Review the documents, submit the request to CCMS, then update the status here. Each update emails the family and copies Mr. Orr and Ms. Orr.</p>
 <p><label class="chk" style="display:inline-flex;gap:6px"><input type="checkbox" id="ccAll" ${SHOWALL?"checked":""}> Show finished requests too</label></p>`;
 h+=L.length?L.map(r=>{const pv=r.provider||{};return `<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="margin:0;flex:1">${esc(r.home_label)}: ${r.kind==="new"?"new child care":"day care change"}</h2>${pill(r.status)}</div>
  <p class="small muted" style="margin:4px 0 10px">Sent ${fmt(r.submitted_at)} by ${esc(r.submitted_by||"")}${r.sscc?" · "+esc(r.sscc):""}${r.sent_at?" · submitted to CCMS "+fmt(r.sent_at):""}</p>
  <table class="hometable"><tr><th style="width:28%;text-align:left">Children</th><td>${(r.children||[]).map(k=>esc(k.name)+(k.dob?" ("+esc(k.dob)+")":"")).join("<br>")}</td></tr>
  <tr><th style="text-align:left">Day care</th><td>${esc(pv.name||"")}${pv.address?"<br>"+esc(pv.address):""}${pv.phone?"<br>"+esc(pv.phone):""}${pv.start?"<br>Start date: "+esc(pv.start):""}${pv.old?"<br>Leaving: "+esc(pv.old):""}${pv.reason?"<br>Why: "+esc(pv.reason):""}</td></tr>
  ${(r.caregivers||[]).length?`<tr><th style="text-align:left">Work</th><td>${r.caregivers.map(x=>esc(x.name)+": "+(x.self?"self-employed":esc(x.employer||"")+", "+esc(x.hours||"?")+" hours a week")).join("<br>")}</td></tr>`:""}
  ${r.notes?`<tr><th style="text-align:left">Family's note</th><td>${esc(r.notes)}</td></tr>`:""}
  <tr><th style="text-align:left">Documents</th><td>${(r.files||[]).map((f,i)=>`<a href="#" data-ccf="${esc(f)}">${label(f)} ${i+1}</a>`).join(" · ")||"None"}</td></tr>
  ${r.staff_note?`<tr><th style="text-align:left">Last note to family</th><td>${esc(r.staff_note)}</td></tr>`:""}</table>
  ${["cancelled","approved","denied"].includes(r.status)?"":`<p style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${r.status!=="sent"?`<button class="btn sm" data-cc="${r.id}" data-to="sent">Submitted to CCMS</button><button class="btn ghost sm" data-cc="${r.id}" data-to="needs_info">Ask the family for more</button>`:`<button class="btn sm" data-cc="${r.id}" data-to="approved">Approved</button><button class="btn ghost sm" data-cc="${r.id}" data-to="needs_info">Ask the family for more</button><button class="btn ghost sm" data-cc="${r.id}" data-to="denied">Not approved</button>`}</p>`}</div>`}).join(""):`<div class="card"><p class="muted">No open requests.</p></div>`;
 $("#view").innerHTML=h;wireNav();window.scrollTo(0,0);
 $("#ccAll").onchange=e=>{SHOWALL=e.target.checked;draw()};
 document.querySelectorAll("[data-ccf]").forEach(a=>a.onclick=async e=>{e.preventDefault();const{data,error}=await c().storage.from("family-docs").createSignedUrl(a.dataset.ccf,600);if(error)return toast("Could not open the file");BHC.log("childcare_file","");window.open(data.signedUrl,"_blank","noopener")});
 document.querySelectorAll("[data-cc]").forEach(b=>b.onclick=async()=>{const to=b.dataset.to;let note=null;
  if(to==="needs_info"){note=prompt("What does the family need to send or fix? They will see this and get an email.");if(note===null)return}
  else if(to==="denied"){note=prompt("Why was it not approved? The family will see this.");if(note===null)return}
  else if(to==="approved"){note=prompt("Anything to tell the family, such as the start date? (optional)","");if(note===null)return}
  else if(!confirm("Mark this request as submitted to CCMS? The family will be emailed."))return;
  const{error}=await c().rpc("cc_set",{p_id:+b.dataset.cc,p_status:to,p_note:note});if(error)return toast(error.message);
  const ses=await BHC.session();const res=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({mode:"childcare_update",id:+b.dataset.cc})});
  const j=await res.json().catch(()=>({}));toast(res.ok&&j.sent?"Saved, and the family was emailed":"Saved. The email did not send: "+(j.error||res.status));BHC.log("childcare_status",to);await window.renderChildcare()})}
})();
