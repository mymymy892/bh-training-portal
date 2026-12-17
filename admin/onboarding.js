/* Staff Dashboard: Onboarding. Leadership adds a new hire, reviews each item she sends, records the steps
   Benevolent House completes (background check, drug screen, I-9), and marks onboarding complete.
   Private numbers never come into this page: they live only inside the signed PDFs in the private bucket. */
(function(){
let HIRES=[],ITEMS_BY={},OPEN=null,ADD=false;
const c=()=>BHC.client();
const fmt=t=>t?new Date(t).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const reqOf=h=>OB.required(h);
function stats(h){const rows=ITEMS_BY[h.email]||{};const req=reqOf(h);const ok=req.filter(i=>rows[i.key]&&rows[i.key].status==="approved").length;const rev=Object.values(rows).filter(r=>r.status==="submitted"&&!r.item.startsWith("lead_")).length;return{ok,req:req.length,rev}}
async function load(){const[h,i]=await Promise.all([c().from("onboarding_hires").select("*").order("created_at",{ascending:false}),c().from("onboarding_items").select("*")]);
 if(h.error)throw h.error;HIRES=h.data||[];ITEMS_BY={};(i.data||[]).forEach(r=>{(ITEMS_BY[r.email]=ITEMS_BY[r.email]||{})[r.item]=r});
 window.OB_COUNT=HIRES.filter(x=>x.status==="onboarding").reduce((n,x)=>n+stats(x).rev,0)}
window.renderOnboarding=async function(){$("#view").innerHTML=nav("onboarding")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){$("#view").innerHTML=nav("onboarding")+`<div class="card">Onboarding is not set up yet: ${esc(e.message)}</div>`;wireNav();return}
 OPEN?drawHire(OPEN):drawList()};

function drawList(){const open=HIRES.filter(h=>h.status==="onboarding"),done=HIRES.filter(h=>h.status!=="onboarding");
 const card=h=>{const s=stats(h);const p=s.req?Math.round(s.ok/s.req*100):0;return `<tr><td><b>${esc(h.full_name)}</b><br><span class="small muted">${esc(h.email)}</span></td><td>${esc(h.title)}</td><td style="min-width:160px"><div style="background:#EEE6DA;border-radius:6px;height:10px;overflow:hidden"><div style="width:${p}%;height:100%;background:var(--green,#2E7D4F)"></div></div><span class="small">${s.ok} of ${s.req} approved</span></td><td>${s.rev?`<span class="pill over">${s.rev} to review</span>`:h.status==="complete"?`<span class="pill">Complete ${esc(fmt(h.completed_at))}</span>`:h.status==="withdrawn"?`<span class="pill">Withdrawn</span>`:""}</td><td><button class="btn sm" data-h="${esc(h.email)}">Open</button></td></tr>`};
 $("#view").innerHTML=nav("onboarding")+`<h1>Onboarding</h1><p class="lead">New staff complete their paperwork in the portal: they read and sign each policy, fill in their forms, and upload their documents. You review each item here. A new hire may not start working with children or families until every required item is approved.</p>
 <p><button class="btn" id="obNew">Add a new hire</button></p><div id="obForm"></div>
 <h2>In progress</h2>${open.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>New hire</th><th>Position</th><th>Progress</th><th></th><th></th></tr></thead><tbody>${open.map(card).join("")}</tbody></table></div>`:`<div class="card">No one is onboarding right now.</div>`}
 ${done.length?`<h2>Finished</h2><div class="tscroll"><table class="hometable"><tbody>${done.map(card).join("")}</tbody></table></div>`:""}`;
 wireNav();$("#obNew").onclick=()=>{ADD=true;addForm()};document.querySelectorAll("[data-h]").forEach(b=>b.onclick=()=>{OPEN=b.dataset.h;drawHire(OPEN)});if(ADD)addForm()}

function addForm(){$("#obForm").innerHTML=`<div class="card"><h2 style="margin-top:0">Add a new hire</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px 16px">
 <div><label for="o_n"><b>Full legal name</b></label><input id="o_n" style="width:100%"></div>
 <div><label for="o_e"><b>Email she will sign in with</b></label><input id="o_e" type="email" style="width:100%"></div>
 <div><label for="o_t"><b>Position</b></label><select id="o_t" style="width:100%">${Object.keys(OB.JOBS).concat(["Case Manager Supervisor","Treatment Director","Administrative Assistant","Other"]).map(t=>`<option>${esc(t)}</option>`).join("")}</select></div>
 <div><label for="o_s"><b>Reports to</b></label><input id="o_s" value="Case Manager Supervisor" style="width:100%"></div>
 <div><label for="o_p"><b>Pay</b></label><div style="display:flex;gap:6px"><input id="o_p" inputmode="decimal" placeholder="17.00" style="width:100%"><select id="o_pb"><option value="hour">per hour</option><option value="year">per year</option></select></div></div>
 <div><label for="o_d"><b>Planned start date (optional)</b></label><input id="o_d" type="date" style="width:100%"></div>
 <div><label for="o_ph"><b>Monthly cell phone reimbursement</b></label><input id="o_ph" inputmode="decimal" placeholder="25.00" style="width:100%"></div>
 <div style="display:flex;flex-direction:column;gap:6px;justify-content:flex-end"><label><input type="checkbox" id="o_m" checked> Mileage reimbursement</label><label><input type="checkbox" id="o_dr" checked> Drives or may transport children</label></div></div>
 <p class="small muted">Saving lets her sign in to the portal with onboarding access only. She sees her onboarding and her staff trainings, but no families, children or sent emails until you mark onboarding complete. You send her the welcome email yourself.</p>
 <p class="small" id="o_err" role="alert" style="color:var(--red)"></p><p><button class="btn" id="o_save">Add new hire</button> <button class="btn ghost" id="o_x">Cancel</button></p></div>`;
 $("#o_n").focus();$("#o_x").onclick=()=>{ADD=false;$("#obForm").innerHTML=""};
 $("#o_save").onclick=async()=>{const er=$("#o_err");er.textContent="";const n=$("#o_n").value.trim(),e=$("#o_e").value.trim().toLowerCase();
  if(n.split(/\s+/).length<2){er.textContent="Enter her full legal name.";return}if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)){er.textContent="Enter a valid email.";return}
  if(HIRES.some(h=>h.email===e)){er.textContent="That email is already onboarding.";return}
  const b=$("#o_save");b.disabled=true;
  try{const row={email:e,full_name:n,title:$("#o_t").value,supervisor:$("#o_s").value.trim()||null,pay_rate:$("#o_p").value?Number($("#o_p").value):null,pay_basis:$("#o_pb").value,start_date:$("#o_d").value||null,phone_stipend:$("#o_ph").value?Number($("#o_ph").value):null,mileage:$("#o_m").checked,drives_children:$("#o_dr").checked,status:"onboarding"};
   let r=await c().from("onboarding_hires").insert(row);if(r.error)throw r.error;
   const ex=(typeof APPROVED!=="undefined"?APPROVED:[]).find(a=>a.email===e);
   r=ex?await c().from("approved_people").update({active:true,access:["leadership","staff"].includes(ex.access)?ex.access:"onboarding"}).eq("email",e):await c().from("approved_people").insert({email:e,full_name:n,home_label:"Benevolent House staff",caregiver_type:"Staff",access:"onboarding",active:true,standing:"Active"});
   if(r.error)throw new Error("New hire saved, but portal sign-in was not turned on: "+r.error.message);
   BHC.log("onboard_add",e);toast("Added. Copy the welcome email for her.");ADD=false;OPEN=e;await renderOnboarding()}catch(x){b.disabled=false;er.textContent=x.message||String(x)}}}

const OB_LINK="https://portal.benevolenthouse.org/onboard/";
function welcome(h){const last=h.full_name.trim().split(/\s+/).slice(-1)[0];const hr=new Date().getHours();return `${hr<12?"Good morning":"Good afternoon"}, Ms. ${last},

Welcome to Benevolent House! We are happy to have you joining our team as ${/^[AEIOU]/i.test(h.title)?"an":"a"} ${h.title}.

All of your onboarding is in our staff portal, and you can complete it on your phone or computer. You will read and sign our policies, fill in your employment forms, upload a few documents, and see the trainings to start. Everything is signed on screen, so there is nothing to print except the licensing affidavit, which must be notarized.

1. Open your onboarding page.

2. Sign in with this email address (${h.email}). We will email you a 6-digit code.

3. Work through each step. Your progress saves as you go, and you will see each item checked off once we review it.

Please note that you may not begin working with children or families until every onboarding item is complete and approved, so the sooner you finish, the sooner you can start.

If you have any questions, call our office at ${OB.OFFICE}.

Thank you,`}
function welcomeHtml(t){return t.split(/\n\n/).map(p=>"<p>"+esc(p).replace(/\n/g,"<br>").replace("Open your onboarding page.",`Open your <a href="${OB_LINK}">onboarding page</a>.`)+"</p>").join("")}

function drawHire(email){const h=HIRES.find(x=>x.email===email);if(!h){OPEN=null;return drawList()}const rows=ITEMS_BY[email]||{};const s=stats(h);
 const row=i=>{const r=rows[i.key];const st=r?r.status:"todo";const lab={approved:"Approved",submitted:"Waiting for review",returned:"Sent back"}[st]||(i.grp==="lead"?"Not recorded":"Not started");
  const files=r&&r.files&&r.files.length?r.files.map((f,n)=>`<button class="btn ghost sm" data-f="${esc(f)}">${n?"File "+(n+1):"Open"}</button>`).join(" "):"";
  const pub=r&&r.data?Object.entries(r.data).filter(([k,v])=>v&&!["signed_ua"].includes(k)&&typeof v!=="object").map(([k,v])=>`${esc(k.replace(/_/g," "))}: <b>${esc(v)}</b>`).join(" · "):"";
  return `<tr><td><b>${esc(i.title)}</b>${i.optional?' <span class="small muted">(if required)</span>':""}<br><span class="small muted">${esc(OB.basisLabel(i))}${i.basisText?": "+esc(i.basisText):""}</span>${pub?`<br><span class="small">${pub}</span>`:""}${r&&r.signed_name?`<br><span class="small">Signed by ${esc(r.signed_name)} on ${esc(fmt(r.signed_at))}</span>`:""}${r&&r.review_note&&st==="returned"?`<br><span class="small" style="color:var(--red)">Note: ${esc(r.review_note)}</span>`:""}</td>
  <td><span class="pill ${st==="submitted"?"over":""}">${lab}</span>${r&&r.reviewed_at&&st!=="submitted"?`<br><span class="small muted">${esc(fmt(r.reviewed_at))}</span>`:""}</td>
  <td><span style="display:flex;gap:6px;flex-wrap:wrap">${files}${i.grp==="lead"?`<button class="btn sm" data-rec="${i.key}">${r?"Update":"Record"}</button>`:st==="submitted"||st==="approved"?`${st==="submitted"?`<button class="btn sm" data-ok="${i.key}">Approve</button>`:""}<button class="btn ghost sm" data-ret="${i.key}">Send back</button>`:""}</span><div id="lf_${i.key}"></div></td></tr>`};
 const allOk=s.ok===s.req;
 $("#view").innerHTML=nav("onboarding")+`<p><a href="#" id="obBack">&larr; All new hires</a></p><h1>${esc(h.full_name)}</h1>
 <p style="float:right"><button class="btn ghost sm" id="obEdit">Edit details</button></p><p class="lead">${esc(h.title)} · ${esc(h.email)}${h.pay_rate?` · ${OB.money(h.pay_rate)} ${h.pay_basis==="year"?"per year":"per hour"}`:""}${h.mileage?" · mileage":""}${h.phone_stipend?` · ${OB.money(h.phone_stipend)} phone`:""} · added ${esc(fmt(h.created_at))}</p>
 <p><b>${s.ok} of ${s.req}</b> required items approved.${h.status==="complete"?` Onboarding marked complete on ${esc(fmt(h.completed_at))}.`:""}</p>
 ${OB.GROUPS.map(([g,t])=>{const L=OB.ITEMS.filter(i=>i.grp===g&&(!["license","driving","insurance"].includes(i.key)||h.drives_children!==false));return `<h2>${esc(t)}</h2><div class="tscroll"><table class="hometable"><tbody>${L.map(row).join("")}</tbody></table></div>`}).join("")}
 <h2>Welcome email</h2><div class="card"><p class="small">Edit if needed, then copy it into a new email from your Benevolent House Outlook to ${esc(h.email)}. Subject: <b>Welcome to Benevolent House: your onboarding</b></p><textarea id="obMail" style="width:100%;min-height:300px;font:inherit">${esc(welcome(h))}</textarea><p><button class="btn ghost sm" id="obCopy">Copy the email</button>${h.welcome_sent_at?` <span class="small muted">Marked sent ${esc(fmt(h.welcome_sent_at))}</span>`:` <button class="btn ghost sm" id="obSent">I sent it</button>`}</p></div>
 <h2>Finish</h2><div class="card">${h.status==="onboarding"?`<p>${allOk?"Every required item is approved. Mark onboarding complete so she sees that she can start.":"Mark complete once every required item is approved."}</p><button class="btn" id="obDone" ${allOk?"":"disabled"}>Mark onboarding complete</button> <button class="btn ghost sm" id="obWd">Withdraw this hire</button>`:`<button class="btn ghost sm" id="obReopen">Reopen onboarding</button>`}</div>`;
 wireNav();$("#obBack").onclick=e=>{e.preventDefault();OPEN=null;drawList()};
 document.querySelectorAll("[data-f]").forEach(b=>b.onclick=async()=>{const w=window.open("","_blank");const{data,error}=await c().storage.from("onboarding").createSignedUrl(b.dataset.f,600);if(error||!data){w&&w.close();toast("Could not open the file");return}w.opener=null;w.location=data.signedUrl});
 document.querySelectorAll("[data-ok]").forEach(b=>b.onclick=()=>review(email,b.dataset.ok,true,""));
 document.querySelectorAll("[data-ret]").forEach(b=>b.onclick=()=>{const n=prompt0(b.dataset.ret,email)});
 document.querySelectorAll("[data-rec]").forEach(b=>b.onclick=()=>leadForm(email,b.dataset.rec));
 $("#obCopy").onclick=async()=>{const t=$("#obMail").value;try{await navigator.clipboard.write([new ClipboardItem({"text/html":new Blob([welcomeHtml(t)],{type:"text/html"}),"text/plain":new Blob([t.replace("Open your onboarding page.","Open your onboarding page: "+OB_LINK)],{type:"text/plain"})})]);toast("Copied. Paste it into a new Outlook email; the link is on the words.")}catch(e){try{await navigator.clipboard.writeText(t);toast("Copied")}catch(_){$("#obMail").select();toast("Press Ctrl+C to copy")}}};
 $("#obSent")&&($("#obSent").onclick=async()=>{await c().from("onboarding_hires").update({welcome_sent_at:new Date().toISOString()}).eq("email",email);renderOnboarding()});
 $("#obEdit").onclick=()=>editHire(h);
 $("#obDone")&&($("#obDone").onclick=async()=>{const{error}=await c().rpc("ob_complete",{p_email:email,p_done:true});if(error){toast(error.message);return}toast("Onboarding complete");renderOnboarding()});
 $("#obReopen")&&($("#obReopen").onclick=async()=>{const{error}=await c().rpc("ob_complete",{p_email:email,p_done:false});if(error){toast(error.message);return}renderOnboarding()});
 $("#obWd")&&($("#obWd").onclick=async()=>{const{error}=await c().from("onboarding_hires").update({status:"withdrawn"}).eq("email",email);if(error){toast(error.message);return}await c().from("approved_people").update({active:false}).eq("email",email);toast("Withdrawn, and portal sign-in turned off");renderOnboarding()})}

function editHire(h){const box=document.createElement("div");box.className="card";box.innerHTML=`<h2 style="margin-top:0">Edit details</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px 16px">
 <div><label for="e_n"><b>Full legal name</b></label><input id="e_n" value="${esc(h.full_name)}" style="width:100%"></div>
 <div><label for="e_t"><b>Position</b></label><input id="e_t" value="${esc(h.title)}" style="width:100%"></div>
 <div><label for="e_s"><b>Reports to</b></label><input id="e_s" value="${esc(h.supervisor||"")}" style="width:100%"></div>
 <div><label for="e_p"><b>Pay</b></label><div style="display:flex;gap:6px"><input id="e_p" value="${h.pay_rate??""}" style="width:100%"><select id="e_pb"><option value="hour" ${h.pay_basis!=="year"?"selected":""}>per hour</option><option value="year" ${h.pay_basis==="year"?"selected":""}>per year</option></select></div></div>
 <div><label for="e_d"><b>Planned start date</b></label><input id="e_d" type="date" value="${h.start_date||""}" style="width:100%"></div>
 <div><label for="e_ph"><b>Monthly phone reimbursement</b></label><input id="e_ph" value="${h.phone_stipend??""}" style="width:100%"></div>
 <div style="display:flex;flex-direction:column;gap:6px;justify-content:flex-end"><label><input type="checkbox" id="e_m" ${h.mileage?"checked":""}> Mileage reimbursement</label><label><input type="checkbox" id="e_dr" ${h.drives_children!==false?"checked":""}> Drives or may transport children</label></div></div>
 <p class="small muted">If you change pay or position after she accepted her offer, return the offer item so she signs the updated terms.</p><p><button class="btn" id="e_save">Save</button> <button class="btn ghost" id="e_x">Cancel</button></p>`;
 const lead=document.querySelector("#view .lead");lead.after(box);box.querySelector("#e_x").onclick=()=>box.remove();
 box.querySelector("#e_save").onclick=async()=>{const{error}=await c().from("onboarding_hires").update({full_name:$("#e_n").value.trim(),title:$("#e_t").value.trim(),supervisor:$("#e_s").value.trim()||null,pay_rate:$("#e_p").value?Number($("#e_p").value):null,pay_basis:$("#e_pb").value,start_date:$("#e_d").value||null,phone_stipend:$("#e_ph").value?Number($("#e_ph").value):null,mileage:$("#e_m").checked,drives_children:$("#e_dr").checked,updated_at:new Date().toISOString()}).eq("email",h.email);if(error){toast(error.message);return}toast("Saved");renderOnboarding()}}
function prompt0(item,email){const box=$("#lf_"+item);box.innerHTML=`<div style="margin-top:8px"><label class="small" for="rn_${item}"><b>What does she need to change?</b> She sees this note.</label><textarea id="rn_${item}" style="width:100%;min-height:70px"></textarea><button class="btn sm" id="rs_${item}">Send back</button></div>`;$("#rn_"+item).focus();
 $("#rs_"+item).onclick=()=>{const n=$("#rn_"+item).value.trim();if(!n){toast("Add a note");return}review(email,item,false,n)}}
async function review(email,item,ok,note){const{error}=await c().rpc("ob_review",{p_email:email,p_item:item,p_ok:ok,p_note:note||null});if(error){toast(error.message);return}toast(ok?"Approved":"Sent back with your note");renderOnboarding()}

function leadForm(email,key){const it=OB.ITEMS.find(i=>i.key===key);const r=(ITEMS_BY[email]||{})[key];const d=(r&&r.data)||{};const box=$("#lf_"+key);
 box.innerHTML=`<div style="margin-top:8px;display:grid;gap:6px">${it.fields.map(([k,l,t,req,opts])=>t==="file"?`<label class="small"><b>${esc(l)}</b><br><input type="file" id="lr_${k}" accept="application/pdf,image/*"></label>`:t==="select"?`<label class="small"><b>${esc(l)}</b><br><select id="lr_${k}">${opts.map(o=>`<option ${d[k]===o?"selected":""}>${esc(o)}</option>`).join("")}</select></label>`:`<label class="small"><b>${esc(l)}</b><br><input type="${t==="date"?"date":"text"}" id="lr_${k}" value="${esc(d[k]||"")}"></label>`).join("")}<span><button class="btn sm" id="lrs_${key}">Save</button></span></div>`;
 $("#lrs_"+key).onclick=async()=>{const out={};let files=(r&&r.files)||[];try{for(const[k,l,t,req]of it.fields){if(t==="file"){const f=$("#lr_"+k).files[0];if(f){if(f.size>15*1024*1024)throw new Error("File is over 15 MB");const p=`${email}/${key==='lead_i9'?'i9/':''}${key}-${Date.now()}.${(f.name.split(".").pop()||"pdf").toLowerCase().replace(/[^a-z0-9]/g,"")}`;const u=await c().storage.from("onboarding").upload(p,f,{contentType:f.type});if(u.error)throw u.error;files=files.concat([p])}continue}const v=$("#lr_"+k).value.trim();if(req&&!v)throw new Error("Fill in "+l);out[k]=v}
  if((key==="lead_drug"||key==="lead_tb")&&out.result!=="Negative"){const{error}=await c().rpc("ob_lead_record",{p_email:email,p_item:key,p_data:out,p_files:files,p_done:false});if(error)throw error}else{const{error}=await c().rpc("ob_lead_record",{p_email:email,p_item:key,p_data:out,p_files:files,p_done:key!=="lead_bgc"||!!out.cleared});if(error)throw error}
  toast("Saved");renderOnboarding()}catch(x){toast(x.message||String(x))}}}
})();
