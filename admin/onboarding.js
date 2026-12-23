/* Staff Dashboard: Onboarding. Leadership adds a new hire, reviews each item she sends, records the steps
   Benevolent House completes (background check, drug screen, I-9), and marks onboarding complete.
   Private numbers never come into this page: they live only inside the signed PDFs in the private bucket. */
(function(){
let HIRES=[],ITEMS_BY={},OPEN=null,ADD=false,CELL="";
const c=()=>BHC.client();
const fmt=t=>t?new Date(t).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const FULL=()=>LEAD();const HIDE=()=>FULL()?[]:["offer"];const SHOWN=i=>!HIDE().includes(i.key);
const reqOf=h=>OB.required(h).filter(SHOWN);
function stats(h){const rows=ITEMS_BY[h.email]||{};const req=reqOf(h);const ok=req.filter(i=>rows[i.key]&&rows[i.key].status==="approved").length;const rev=Object.values(rows).filter(r=>r.status==="submitted"&&!r.item.startsWith("lead_")).length;return{ok,req:req.length,rev}}
async function load(){const[h,i]=await Promise.all([c().from(FULL()?"onboarding_hires":"onboarding_hires_staff").select("*").order("created_at",{ascending:false}),c().from("onboarding_items").select("*")]);
 if(h.error)throw h.error;if(i.error)throw i.error;HIRES=h.data||[];if(FULL()&&!CELL){try{const q=await c().from("ob_settings").select("value").eq("key","ceo_cell").maybeSingle();if(q.error)throw q.error;CELL=(q.data&&q.data.value)||""}catch(e){toast("Your cell number could not be loaded for the welcome email.")}}ITEMS_BY={};(i.data||[]).forEach(r=>{(ITEMS_BY[r.email]=ITEMS_BY[r.email]||{})[r.item]=r});
 window.OB_COUNT=HIRES.filter(x=>x.status==="onboarding").reduce((n,x)=>n+stats(x).rev,0)}
window.renderOnboarding=async function(){$("#view").innerHTML=nav("onboarding")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){$("#view").innerHTML=nav("onboarding")+`<div class="card">Onboarding is not set up yet: ${esc(e.message)}</div>`;wireNav();return}
 OPEN?drawHire(OPEN):drawList()};

window.onboardingAt=e=>{OPEN=e;return window.renderOnboarding()};
function drawList(){DN.at("onboarding",null,"Onboarding");const open=HIRES.filter(h=>h.status==="onboarding"),done=HIRES.filter(h=>h.status!=="onboarding");
 const card=h=>{const s=stats(h);const p=s.req?Math.round(s.ok/s.req*100):0;return `<tr><td><b>${esc(h.full_name)}</b><br><span class="small muted">${esc(h.email)}</span></td><td>${esc(h.title)}</td><td style="min-width:160px"><div style="background:#EEE6DA;border-radius:6px;height:10px;overflow:hidden"><div style="width:${p}%;height:100%;background:var(--green,#2E7D4F)"></div></div><span class="small">${s.ok} of ${s.req} approved</span></td><td>${s.rev?`<span class="pill over">${s.rev} to review</span>`:h.status==="complete"?`<span class="pill">Complete ${esc(fmt(h.completed_at))}</span>`:h.status==="withdrawn"?`<span class="pill">Withdrawn</span>`:""}</td><td><button class="btn sm" data-h="${esc(h.email)}">Open</button></td></tr>`};
 $("#view").innerHTML=nav("onboarding")+`<h1>Onboarding</h1><p class="lead">New staff complete their paperwork in the portal: they read and sign each policy, fill in their forms, and upload their documents. You review each item here. A new hire may not start working with children or families until every required item is approved.</p>
 ${FULL()?`<p><button class="btn" id="obNew">Add a new hire</button></p>`:""}<div id="obForm"></div>
 <h2>In progress</h2>${open.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>New hire</th><th>Position</th><th>Progress</th><th></th><th></th></tr></thead><tbody>${open.map(card).join("")}</tbody></table></div>`:`<div class="card">No one is onboarding right now.</div>`}
 ${done.length?`<h2>Finished</h2><div class="tscroll"><table class="hometable"><tbody>${done.map(card).join("")}</tbody></table></div>`:""}`;
 wireNav();$("#obNew")&&($("#obNew").onclick=()=>{ADD=true;addForm()});document.querySelectorAll("[data-h]").forEach(b=>b.onclick=()=>{OPEN=b.dataset.h;drawHire(OPEN)});if(ADD)addForm()}

function addForm(){$("#obForm").innerHTML=`<div class="card"><h2 style="margin-top:0">Add a new hire</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px 16px">
 <div><label for="o_n"><b>Full legal name</b></label><input id="o_n" style="width:100%"></div>
 <div><label for="o_e"><b>Email she will sign in with</b></label><input id="o_e" type="email" style="width:100%"></div>
 <div><label for="o_t"><b>Position</b></label><select id="o_t" style="width:100%">${Object.keys(OB.JOBS).concat(["Case Manager Supervisor","Treatment Director","Administrative Assistant","Other"]).map(t=>`<option>${esc(t)}</option>`).join("")}</select></div>
 <div><label for="o_p"><b>Pay</b></label><div style="display:flex;gap:6px"><input id="o_p" inputmode="decimal" placeholder="17.00" style="width:100%"><select id="o_pb"><option value="hour">per hour</option><option value="year">per year</option></select></div></div>
 <div><label for="o_ws"><b>Work schedule</b> <span class="small muted">(optional)</span></label><input id="o_ws" placeholder="Monday through Friday, 10:00 a.m. to 2:00 p.m." style="width:100%"></div>
 <div><b>Reimbursements</b><label style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="o_mi" checked> Mileage</label><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="o_ph" checked> Cell phone ($${OB.PHONE} a month)</label></div>
 </div>
 <p class="small muted">Saving lets her sign in to the portal with onboarding access only. She sees her onboarding and her staff trainings, but no families, children or sent emails until you mark onboarding complete. You send her the welcome email yourself.</p>
 <p class="small" id="o_err" role="alert" style="color:var(--red)"></p><p><button class="btn" id="o_save">Add new hire</button> <button class="btn ghost" id="o_x">Cancel</button></p></div>`;
 $("#o_n").focus();$("#o_x").onclick=()=>{ADD=false;$("#obForm").innerHTML=""};
 $("#o_save").onclick=async()=>{const er=$("#o_err");er.textContent="";const n=$("#o_n").value.trim(),e=$("#o_e").value.trim().toLowerCase();
  if(n.split(/\s+/).length<2){er.textContent="Enter her full legal name.";return}if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)){er.textContent="Enter a valid email.";return}
  if(HIRES.some(h=>h.email===e)){er.textContent="That email is already onboarding.";return}
  const b=$("#o_save");b.disabled=true;
  try{const row={email:e,full_name:n,title:$("#o_t").value,pay_rate:$("#o_p").value?Number($("#o_p").value):null,pay_basis:$("#o_pb").value,phone_stipend:$("#o_ph").checked?OB.PHONE:null,mileage:$("#o_mi").checked,work_schedule:$("#o_ws").value.trim()||null,drives_children:true,status:"onboarding"};
   let r=await c().from("onboarding_hires").insert(row);if(r.error)throw r.error;
   const ex=(typeof APPROVED!=="undefined"?APPROVED:[]).find(a=>a.email===e);
   r=ex?await c().from("approved_people").update({active:true,access:["leadership","staff"].includes(ex.access)?ex.access:"onboarding"}).eq("email",e):await c().from("approved_people").insert({email:e,full_name:n,home_label:"Benevolent House staff",caregiver_type:"Staff",access:"onboarding",active:true,standing:"Active"});
   if(r.error)throw new Error("New hire saved, but portal sign-in was not turned on: "+r.error.message);
   BHC.log("onboard_add",e);toast("Added. Review and send her welcome email below.");ADD=false;OPEN=e;await renderOnboarding()}catch(x){b.disabled=false;er.textContent=x.message||String(x)}}}

const OB_LINK="https://portal.benevolenthouse.org/onboard/";
function welcome(h){const last=h.full_name.trim().split(/\s+/).slice(-1)[0];const hr=new Date().getHours();
 const lead=(ITEMS_BY[h.email]||{}).lead_drug;const cz=lead&&lead.data&&lead.data.auth?lead.data:null;
 const mdy=iso=>{const d=new Date(iso+"T12:00:00");const n=d.getDate();const sfx=(n%100>=11&&n%100<=13)?"th":["th","st","nd","rd"][n%10]||"th";return d.toLocaleDateString("en-US",{month:"long"})+" "+n+sfx};
 /* Dec 19, 2026 (Ms. Orr): every hire gives the same documents, whatever the role, since roles change and promotions happen */
 const docs=["Your driver's license, front and back","Your Social Security card","Your diploma or college transcript","Your 3-year driving record from the Texas Department of Public Safety (the onboarding page walks you through ordering it online)","Your current auto insurance card"].concat(["Your CPR and First Aid card, if you have one. If you don't, Benevolent House teaches the class at no cost to you, and you can ask us to schedule it from that step."]);
 return `${hr<12?"Good morning":hr<17?"Good afternoon":"Good evening"}, Ms. ${last},

Welcome to Benevolent House! We are happy to have you joining our team as ${/^[AEIOU]/i.test(h.title)?"an":"a"} ${h.title}.

All of your onboarding is in our staff portal, and you can complete it on your phone or computer. You will read and sign our policies, fill in your employment forms, and upload your documents. Everything is signed on screen, so there is nothing to print except the licensing affidavit, which must be notarized. Ms. Orr and Ms. Mashburn are notaries, so you can sign it in front of either of them at no cost to you.

1. Open your onboarding page.

2. Sign in with this email address (${h.email}). We will email you a 6-digit code.

3. Work through each step. Your progress saves as you go, and each item is checked off once we review it.

It will help to have these ready to upload:

${docs.map((d,n)=>(n+1)+". "+d).join("\n\n")}
${cz?`
You also received your Concentra authorization for your drug screen and TB test. It is saved in your onboarding page too. Please go to Concentra${cz.exp?" before it expires on "+mdy(cz.exp):""}, and bring a photo ID.
`:`
Your drug screen and TB test are done at Concentra. Once you upload your driver's license, Ms. Orr will send your Concentra authorization. It will be emailed to you and added to your onboarding page.
`}
Please note that you may not begin work until every onboarding item is complete and approved, so the sooner you finish, the sooner you can start.

If you have any questions, please call Ms. Orr${CELL?" at "+CELL:""}, or call our office at ${OB.OFFICE}.

Thank you,

Ms. Orr
Chief Executive Director
Benevolent House`}
function nextMorning(){const d=new Date();if(d.getHours()>7||(d.getHours()===7&&d.getMinutes()>=30))d.setDate(d.getDate()+1);d.setHours(7,30,0,0);const p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+"T07:30"}
function greetFor(t,when){const g=when.getHours()<12?"Good morning":when.getHours()<17?"Good afternoon":"Good evening";return t.replace(/^Good (morning|afternoon|evening),/,g+",")}
function welcomeHtml(t){return t.split(/\n\n/).map(p=>"<p>"+esc(p).replace(/\n/g,"<br>").replace("Open your onboarding page.",`Open your <a href="${OB_LINK}">onboarding page</a>.`)+"</p>").join("")}

function drawHire(email){const h=HIRES.find(x=>x.email===email);if(!h){OPEN=null;return drawList()}DN.at("hire",email,h.full_name);const rows=ITEMS_BY[email]||{};const s=stats(h);
 const row=i=>{const r=rows[i.key];const st=r?r.status:"todo";const lab={approved:"Approved",submitted:"Waiting for review",returned:"Sent back"}[st]||(i.grp==="lead"?"Not recorded":"Not started");
  const files=r&&r.files&&r.files.length?r.files.map((f,n)=>`<button class="btn ghost sm" data-f="${esc(f)}">${i.key==="dd"&&n?"Voided check or bank letter"+(n>1?" "+n:""):n?"File "+(n+1):"Open"}</button>`).join(" "):"";
  const pub=r&&r.data?Object.entries(r.data).filter(([k,v])=>v&&!["signed_ua","authdoc"].includes(k)&&typeof v!=="object").map(([k,v])=>`${esc(k.replace(/_/g," "))}: <b>${esc(v)}</b>`).join(" · "):"";
  return `<tr><td><b>${esc(i.title)}</b>${i.optional?' <span class="small muted">(if required)</span>':""}<br><span class="small muted">${esc(OB.basisLabel(i))}${i.basisText?": "+esc(i.basisText):""}</span>${pub?`<br><span class="small">${pub}</span>`:""}${r&&r.signed_name?`<br><span class="small">Signed by ${esc(r.signed_name)} on ${esc(fmt(r.signed_at))}</span>`:""}${r&&r.review_note&&st==="returned"?`<br><span class="small" style="color:var(--red)">Note: ${esc(r.review_note)}</span>`:""}</td>
  <td><span class="pill ${st==="submitted"?"over":""}">${lab}</span>${r&&r.reviewed_at&&st!=="submitted"?`<br><span class="small muted">${esc(fmt(r.reviewed_at))}</span>`:""}</td>
  <td><span style="display:flex;gap:6px;flex-wrap:wrap">${files}${i.grp==="lead"?`<button class="btn sm" data-rec="${i.key}">${r?"Update":"Record"}</button>`:(["upload","affidavit","cpr"].includes(i.kind)&&st!=="approved"?`<button class="btn ghost sm" data-rec="${i.key}">Upload and approve</button>`:"")+(st==="submitted"||st==="approved"?`${st==="submitted"?`<button class="btn sm" data-ok="${i.key}">Approve</button>`:""}<button class="btn ghost sm" data-ret="${i.key}">Send back</button>`:"")}</span><div id="lf_${i.key}"></div></td></tr>`};
 const allOk=s.ok===s.req;
 $("#view").innerHTML=nav("onboarding")+`<p><a href="#" id="obBack">&larr; All new hires</a></p><h1>${esc(h.full_name)}</h1>
 <p style="float:right;display:flex;gap:6px;flex-wrap:wrap">${FULL()?`<a class="btn ghost sm" href="../onboard/?as=${encodeURIComponent(h.email)}" target="_blank" rel="noopener">See her view</a>`:""}<a class="btn ghost sm" href="../?view=email:${encodeURIComponent(h.email)}" target="_blank" rel="noopener">See her trainings</a>${FULL()?`<button class="btn ghost sm" id="obEdit">Edit details</button>`:""}</p><p class="lead">${esc(h.title)} · ${esc(h.email)}${h.pay_rate?` · ${OB.money(h.pay_rate)} ${h.pay_basis==="year"?"per year":"per hour"}`:""}${h.mileage?" · mileage":""}${h.phone_stipend?` · ${OB.money(h.phone_stipend)} phone`:""} · added ${esc(fmt(h.created_at))}</p>
 <p><b>${s.ok} of ${s.req}</b> required items approved.${h.status==="complete"?` Onboarding marked complete on ${esc(fmt(h.completed_at))}.`:""}</p>
 ${OB.GROUPS.map(([g,t])=>{const L=OB.ITEMS.filter(i=>SHOWN(i)&&i.grp===g);return `<h2>${esc(t)}</h2><div class="tscroll"><table class="hometable"><tbody>${L.map(row).join("")}</tbody></table></div>`}).join("")}
 <h2>Personnel file</h2><div class="card"><p>Print everything in one PDF: a cover page with a table of contents, each signed form and uploaded document, a training record, and any training certificates she uploaded. Each document starts on the front of a new sheet when printed two-sided.</p>
 ${FULL()?`<label style="display:flex;align-items:center;gap:10px;margin:8px 0;font-weight:400"><input type="checkbox" id="pfOffer" style="width:20px;height:20px;margin:0;flex:none"> Include the offer letter (shows pay; leave unchecked for the personnel file)</label>`:""}<label style="display:flex;align-items:center;gap:10px;margin:8px 0;font-weight:400"><input type="checkbox" id="pfI9" style="width:20px;height:20px;margin:0;flex:none"> Include the Form I-9 (USCIS recommends keeping I-9s apart from personnel files)</label><label style="display:flex;align-items:center;gap:10px;margin:8px 0;font-weight:400"><input type="checkbox" id="pfPriv" style="width:20px;height:20px;margin:0;flex:none"> Include forms with private numbers: background check consent, direct deposit and W-4 (leave unchecked for a file you show licensing or monitors)</label>
 <p><button class="btn" id="pfAll">Print personnel file (one PDF)</button> <button class="btn ghost sm" id="pfCerts">Print her training certificates</button></p><p class="small muted" id="pfMsg"></p></div>
 ${FULL()?`<h2>Welcome email</h2><div class="card"><p class="small">The portal sends this from Benevolent House (not your inbox) to <b>${esc(h.email)}</b>, with you, Mr. Orr and Ms. Mashburn copied (the welcome email holds no pay or offer details). Her replies come to you and Mr. Orr, and it is saved in Sent Emails. Subject: <b>Welcome to Benevolent House: your onboarding</b></p><textarea id="obMail" style="width:100%;min-height:300px;font:inherit">${esc(welcome(h))}</textarea>${h.welcome_sent_at?`<p class="small" style="color:var(--green,#2E7D4F)"><b>${new Date(h.welcome_sent_at)>new Date()?"Scheduled for":"Sent"} ${esc(new Date(h.welcome_sent_at).toLocaleString("en-US",{weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit"}))}</b>. Sending again sends a new copy.</p>`:""}<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin:8px 0"><label style="display:flex;align-items:center;gap:8px;margin:0;font-weight:400"><input type="radio" name="obWhen" value="later" checked style="width:18px;height:18px;margin:0;flex:none"> Send at</label><input type="datetime-local" id="obAt" value="${nextMorning()}" style="max-width:240px"><label style="display:flex;align-items:center;gap:8px;margin:0;font-weight:400"><input type="radio" name="obWhen" value="now" style="width:18px;height:18px;margin:0;flex:none"> Send now</label></div><p><button class="btn" id="obSend">Send welcome email</button> <button class="btn ghost sm" id="obCopy">Copy the email instead</button></p><p class="small" id="obSendMsg" role="status"></p></div>`:""}
 ${FULL()?`<h2>Finish</h2><div class="card">${h.status==="onboarding"?`<p>${allOk?"Every required item is approved. Mark onboarding complete so she sees that she can start.":"Mark complete once every required item is approved."}</p><button class="btn" id="obDone" ${allOk?"":"disabled"}>Mark onboarding complete</button> <button class="btn ghost sm" id="obWd">Withdraw this hire</button>`:`<button class="btn ghost sm" id="obReopen">Reopen onboarding</button>`}</div>`:""}`;
 wireNav();$("#obBack").onclick=e=>{e.preventDefault();OPEN=null;drawList()};
 document.querySelectorAll("[data-f]").forEach(b=>b.onclick=async()=>{const w=window.open("","_blank");const{data,error}=await c().storage.from("onboarding").createSignedUrl(b.dataset.f,600);if(error||!data){w&&w.close();toast("Could not open the file");return}w.opener=null;w.location=data.signedUrl});
 document.querySelectorAll("[data-ok]").forEach(b=>b.onclick=()=>review(email,b.dataset.ok,true,""));
 document.querySelectorAll("[data-ret]").forEach(b=>b.onclick=()=>{const n=prompt0(b.dataset.ret,email)});
 document.querySelectorAll("[data-rec]").forEach(b=>b.onclick=()=>leadForm(email,b.dataset.rec));
 $("#obCopy")&&($("#obCopy").onclick=async()=>{const t=$("#obMail").value;try{await navigator.clipboard.write([new ClipboardItem({"text/html":new Blob([welcomeHtml(t)],{type:"text/html"}),"text/plain":new Blob([t.replace("Open your onboarding page.","Open your onboarding page: "+OB_LINK)],{type:"text/plain"})})]);toast("Copied. Paste it into a new Outlook email; the link is on the words.")}catch(e){try{await navigator.clipboard.writeText(t);toast("Copied")}catch(_){$("#obMail").select();toast("Press Ctrl+C to copy")}}});
 $("#obSend")&&($("#obSend").onclick=async()=>{const m=$("#obSendMsg"),b=$("#obSend");const now=document.querySelector('input[name="obWhen"]:checked').value==="now";let at=null;
  if(!now){const v=$("#obAt").value;if(!v){m.textContent="Choose the date and time.";return}at=new Date(v);if(isNaN(at)||at<new Date(Date.now()+3*60000)){m.textContent="Choose a time at least a few minutes from now.";return}}
  const when=at||new Date();$("#obMail").value=greetFor($("#obMail").value,when);const t=$("#obMail").value.trim();
  if(!/\bOpen your onboarding page\./.test(t)){m.textContent="Keep the line \"Open your onboarding page.\" so her link is included.";return}
  if(!confirm((now?"Send":"Schedule")+" the welcome email to "+email+(now?" now":" for "+when.toLocaleString("en-US",{weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit"}))+"?"))return;
  b.disabled=true;m.textContent=now?"Sending…":"Scheduling…";
  try{const ses=await BHC.session();const r=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/onboard-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({email,text:t,send_at:at?at.toISOString():null})});const j=await r.json().catch(()=>({}));
   if(!r.ok||!j.sent)throw new Error(j.error||("Error "+r.status));toast(j.scheduled?"Scheduled":"Sent");BHC.log&&BHC.log("onboard_welcome",email);renderOnboarding()}catch(e){b.disabled=false;m.textContent=e.message||String(e)}});
 $("#obSent")&&($("#obSent").onclick=async()=>{await c().from("onboarding_hires").update({welcome_sent_at:new Date().toISOString()}).eq("email",email);renderOnboarding()});
 $("#obEdit")&&($("#obEdit").onclick=()=>editHire(h));
 $("#pfAll").onclick=()=>personnelPdf(h,$("#pfI9").checked,$("#pfPriv").checked,!!($("#pfOffer")&&$("#pfOffer").checked));
 $("#pfCerts").onclick=()=>{const p=(typeof PEOPLE!=="undefined"?PEOPLE:[]).find(x=>(x.email||"").toLowerCase()===h.email);if(!p){toast("She has no training records yet.");return}renderAllCerts(p.id)};
 $("#obDone")&&($("#obDone").onclick=async()=>{const d=new Date();const def=String(d.getMonth()+1).padStart(2,"0")+"/"+String(d.getDate()).padStart(2,"0")+"/"+d.getFullYear();const v=prompt("Her official start date (first day worked), MM/DD/YYYY. Time off is figured from this date.",def);if(v===null)return;const m=v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(!m){toast("Enter the date as MM/DD/YYYY.");return}const sd=m[3]+"-"+m[1].padStart(2,"0")+"-"+m[2].padStart(2,"0");const{error}=await c().rpc("ob_complete",{p_email:email,p_done:true});if(error){toast(error.message);return}const e2=await c().from("staff_employment").upsert({email,full_name:h.full_name,start_date:sd,full_time:true,updated_at:new Date().toISOString()});if(e2.error)toast("Onboarding complete, but the start date did not save: "+e2.error.message);toast("Onboarding complete");renderOnboarding()});
 $("#obReopen")&&($("#obReopen").onclick=async()=>{const{error}=await c().rpc("ob_complete",{p_email:email,p_done:false});if(error){toast(error.message);return}renderOnboarding()});
 $("#obWd")&&($("#obWd").onclick=async()=>{const{error}=await c().from("onboarding_hires").update({status:"withdrawn"}).eq("email",email);if(error){toast(error.message);return}await c().from("approved_people").update({active:false}).eq("email",email);toast("Withdrawn, and portal sign-in turned off");renderOnboarding()})}

function editHire(h){const box=document.createElement("div");box.className="card";box.innerHTML=`<h2 style="margin-top:0">Edit details</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px 16px">
 <div><label for="e_n"><b>Full legal name</b></label><input id="e_n" value="${esc(h.full_name)}" style="width:100%"></div>
 <div><label for="e_t"><b>Position</b></label><input id="e_t" value="${esc(h.title)}" style="width:100%"></div>
 <div><label for="e_p"><b>Pay</b></label><div style="display:flex;gap:6px"><input id="e_p" value="${h.pay_rate??""}" style="width:100%"><select id="e_pb"><option value="hour" ${h.pay_basis!=="year"?"selected":""}>per hour</option><option value="year" ${h.pay_basis==="year"?"selected":""}>per year</option></select></div></div>
</div>
 <p class="small muted">If you change pay or position after she accepted her offer, return the offer item so she signs the updated terms.</p><p><button class="btn" id="e_save">Save</button> <button class="btn ghost" id="e_x">Cancel</button></p>`;
 const lead=document.querySelector("#view .lead");lead.after(box);box.querySelector("#e_x").onclick=()=>box.remove();
 box.querySelector("#e_save").onclick=async()=>{const{error}=await c().from("onboarding_hires").update({full_name:$("#e_n").value.trim(),title:$("#e_t").value.trim(),pay_rate:$("#e_p").value?Number($("#e_p").value):null,pay_basis:$("#e_pb").value,updated_at:new Date().toISOString()}).eq("email",h.email);if(error){toast(error.message);return}toast("Saved");renderOnboarding()}}
async function pdfLib(){if(!window.PDFLib)await new Promise((ok,no)=>{const sc=document.createElement("script");sc.src="../pdf-lib.min.js";sc.onload=ok;sc.onerror=no;document.head.appendChild(sc)});return window.PDFLib}
const cl=t=>String(t==null?"":t).replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014]/g,", ").replace(/[^\x20-\x7E\xA0-\xFF]/g,"");
async function personnelPdf(h,withI9,withPriv,withOffer){const msg=$("#pfMsg"),btn=$("#pfAll");btn.disabled=true;msg.textContent="Building the file…";const w=window.open("","_blank");
 try{const{PDFDocument,StandardFonts,rgb}=await pdfLib();const out=await PDFDocument.create();out.setTitle(cl("Personnel File - "+h.full_name));out.setAuthor("Benevolent House");out.setCreator("Benevolent House");out.setProducer("Benevolent House");
  const F=await out.embedFont(StandardFonts.Helvetica),B=await out.embedFont(StandardFonts.HelveticaBold);const brown=rgb(.48,.29,.16),muted=rgb(.42,.37,.35),ink=rgb(.17,.14,.13);
  const rows=ITEMS_BY[h.email]||{};const toc=[];const skipped=[];
  const pad=()=>{if(out.getPageCount()%2===1)out.addPage([612,792])};
  /* cover placeholder (filled after page numbers are known) */
  const cover=out.addPage([612,792]);pad();
  async function addFile(path){const{data,error}=await c().storage.from("onboarding").createSignedUrl(path,300);if(error||!data)throw new Error("open");const buf=await (await fetch(data.signedUrl)).arrayBuffer();
   const head=new Uint8Array(buf.slice(0,8));const isPdf=head[0]===0x25&&head[1]===0x50;
   if(isPdf){const src=await PDFDocument.load(buf,{ignoreEncryption:true});const pages=await out.copyPages(src,src.getPageIndices());pages.forEach(p=>out.addPage(p));return}
   const isPng=head[0]===0x89&&head[1]===0x50;let img;try{img=isPng?await out.embedPng(buf):await out.embedJpg(buf)}catch(e){throw new Error("type")}
   const pg=out.addPage([612,792]);const sc=Math.min(540/img.width,720/img.height,1);pg.drawImage(img,{x:(612-img.width*sc)/2,y:(792-img.height*sc)/2,width:img.width*sc,height:img.height*sc})}
  for(const[g,gt]of OB.GROUPS){for(const it of OB.ITEMS.filter(i=>SHOWN(i)&&i.grp===g)){const r=rows[it.key];if(!r)continue;if(it.key==="offer"&&!(withOffer&&FULL()))continue;if(it.key==="lead_i9"&&!withI9)continue;if(["bgc","dd","w4"].includes(it.key)&&!withPriv)continue;
    const files=(r.files||[]);if(!files.length)continue;const start=out.getPageCount()+1;let ok=0;
    for(const f of files){try{await addFile(f);ok++}catch(e){skipped.push(it.title+(e.message==="type"?" (file type cannot be combined; print it on its own)":""))}}
    if(ok){toc.push([gt,it.pdfTitle||it.title,start,r.status]);pad()}}}
  /* training record */
  const p=(typeof PEOPLE!=="undefined"?PEOPLE:[]).find(x=>(x.email||"").toLowerCase()===h.email);
  const comps=p&&typeof COMPS!=="undefined"?COMPS.filter(x=>x.user_id===p.id&&!x.voided).sort((a,b)=>new Date(a.completed_at)-new Date(b.completed_at)):[];
  {const start=out.getPageCount()+1;let pg=out.addPage([612,792]),y=730;const head=()=>{pg.drawText("TRAINING RECORD",{x:60,y,size:15,font:B,color:brown});y-=18;pg.drawText(cl(h.full_name+"  |  "+h.title),{x:60,y,size:10,font:F,color:muted});y-=26;
    [["Training",60],["Completed",340],["Hours",430],["How",480]].forEach(([t,x])=>pg.drawText(t,{x,y,size:9.5,font:B,color:muted}));y-=6;pg.drawRectangle({x:60,y,width:492,height:.8,color:brown});y-=14};head();
   if(!comps.length){pg.drawText("No trainings recorded yet.",{x:60,y,size:10.5,font:F,color:ink})}
   let total=0;for(const r of comps){if(y<70){pg=out.addPage([612,792]);y=730;head()}let t=cl(r.course_title||r.course_code);while(F.widthOfTextAtSize(t,10)>270)t=t.slice(0,-2);
    pg.drawText(t,{x:60,y,size:10,font:F,color:ink});pg.drawText(new Date(r.completed_at).toLocaleDateString("en-US"),{x:340,y,size:10,font:F,color:ink});pg.drawText(String(r.hours||""),{x:430,y,size:10,font:F,color:ink});
    pg.drawText(r.source==="portal"?"Portal course":r.source==="record"?"BH record":r.source==="upload"?"Certificate":"Recorded",{x:480,y,size:9,font:F,color:muted});total+=+r.hours||0;y-=16}
   if(comps.length){y-=4;pg.drawText("Total hours: "+total,{x:60,y,size:10,font:B,color:ink})}
   toc.push(["Training","Training record",start,""]);
   for(const r of comps.filter(x=>x.file_path)){try{const{data}=await c().storage.from("certificates").createSignedUrl(r.file_path,300);const buf=await (await fetch(data.signedUrl)).arrayBuffer();const hd=new Uint8Array(buf.slice(0,4));pad();const st=out.getPageCount()+1;
     if(hd[0]===0x25){const src=await PDFDocument.load(buf,{ignoreEncryption:true});(await out.copyPages(src,src.getPageIndices())).forEach(x=>out.addPage(x))}else{const img=hd[0]===0x89?await out.embedPng(buf):await out.embedJpg(buf);const q=out.addPage([612,792]);const sc=Math.min(540/img.width,720/img.height,1);q.drawImage(img,{x:(612-img.width*sc)/2,y:(792-img.height*sc)/2,width:img.width*sc,height:img.height*sc})}
     toc.push(["Training","Certificate: "+(r.course_title||r.course_code),st,""])}catch(e){skipped.push("Certificate: "+(r.course_title||r.course_code))}}
   pad()}
  /* cover */
  let y=720;cover.drawText("Benevolent House",{x:60,y,size:13,font:B,color:brown});y-=14;cover.drawText("PO Box 2518, Red Oak, TX 75154  |  (214) 774-4871",{x:60,y,size:8.5,font:F,color:muted});y-=40;
  cover.drawText("PERSONNEL FILE",{x:60,y,size:20,font:B,color:brown});y-=26;cover.drawText(cl(h.full_name),{x:60,y,size:15,font:B,color:ink});y-=18;
  cover.drawText(cl(h.title+(h.status==="complete"&&h.completed_at?"  |  Onboarding complete "+new Date(h.completed_at).toLocaleDateString("en-US"):"  |  Onboarding in progress")),{x:60,y,size:10.5,font:F,color:muted});y-=34;
  cover.drawText("CONTENTS",{x:60,y,size:10,font:B,color:brown});y-=16;let lastG="";
  const lines=toc.length+new Set(toc.map(x=>x[0])).size;let extra=lines>30?Math.ceil((lines-30)/44):0;if(extra%2)extra++;const extraPages=[];for(let k=0;k<extra;k++)extraPages.push(out.insertPage(1+k,[612,792]));
  let cv=cover,ci=0;for(const[g,t,pg0,st]of toc){if(y<60&&ci<extraPages.length){cv=extraPages[ci++];y=740}if(g!==lastG){y-=4;cv.drawText(cl(g),{x:60,y,size:9.5,font:B,color:muted});y-=14;lastG=g}
   let tt=cl(t)+(st&&st!=="approved"?" (not yet approved)":"");while(F.widthOfTextAtSize(tt,10)>400)tt=tt.slice(0,-2);cv.drawText(tt,{x:72,y,size:10,font:F,color:ink});const pn=String(pg0+extra);cv.drawText(pn,{x:552-F.widthOfTextAtSize(pn,10),y,size:10,font:F,color:ink});y-=14}
  if(!withI9&&rows.lead_i9){y-=8;cv.drawText("Form I-9 is kept separately.",{x:60,y,size:9,font:F,color:muted})}
  cover.drawText("Confidential personnel record",{x:60,y:32,size:8,font:F,color:muted});
  const n=out.getPageCount();out.getPages().forEach((pg,i)=>{if(i)pg.drawText(cl(h.full_name)+"  |  Page "+(i+1)+" of "+n,{x:36,y:12,size:7,font:F,color:muted})});
  const bytes=await out.save();const u=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));if(w)w.location=u;else window.open(u,"_blank");
  msg.textContent=skipped.length?"Left out (open and print on its own): "+skipped.join("; "):"Ready. It opened in a new tab.";BHC.log("print_personnel",h.email)}
 catch(e){if(w)w.close();msg.textContent="Could not build the file: "+(e.message||e)}finally{btn.disabled=false}}
function prompt0(item,email){const box=$("#lf_"+item);box.innerHTML=`<div style="margin-top:8px"><label class="small" for="rn_${item}"><b>What does she need to change?</b> She sees this note.</label><textarea id="rn_${item}" style="width:100%;min-height:70px"></textarea><button class="btn sm" id="rs_${item}">Send back</button></div>`;$("#rn_"+item).focus();
 $("#rs_"+item).onclick=()=>{const n=$("#rn_"+item).value.trim();if(!n){toast("Add a note");return}review(email,item,false,n)}}
async function review(email,item,ok,note){const{error}=await c().rpc("ob_review",{p_email:email,p_item:item,p_ok:ok,p_note:note||null});if(error){toast(error.message);return}toast(ok?"Approved":"Sent back with your note");renderOnboarding()}

const UPF={cpr:[["scheduled","Class scheduled for (if not yet taken)","date"],["date","Class date (completed)","date"],["expires","Expiration date","date"],["proof","CPR and First Aid card","file"]],license:[["proof","Front and back of license","file"]],affidavit:[["notary","Notarized by","select",1,["Ms. Orr","Ms. Mashburn","Another notary"]],["proof","Signed, notarized affidavit","file"]]};
function leadForm(email,key){const base=OB.ITEMS.find(i=>i.key===key);const it=base.grp==="lead"?base:Object.assign({},base,{fields:UPF[key]||[["proof","File","file"]]});const r=(ITEMS_BY[email]||{})[key];const d=(r&&r.data)||{};const box=$("#lf_"+key);
 box.innerHTML=`<div style="margin-top:8px;display:grid;gap:6px">${it.fields.map(([k,l,t,req,opts])=>t==="file"?`<label class="small"><b>${esc(l)}</b><br><input type="file" id="lr_${k}" multiple accept="application/pdf,image/jpeg,image/png"></label>`:t==="select"?`<label class="small"><b>${esc(l)}</b><br><select id="lr_${k}">${opts.map(o=>`<option ${d[k]===o?"selected":""}>${esc(o)}</option>`).join("")}</select></label>`:`<label class="small"><b>${esc(l)}</b><br><input type="${t==="date"?"date":"text"}" id="lr_${k}" value="${esc(d[k]||"")}"></label>`).join("")}<span><button class="btn sm" id="lrs_${key}">Save</button></span></div>`;
 $("#lrs_"+key).onclick=async()=>{const out={};let files=(r&&r.files)||[];try{for(const[k,l,t,req]of it.fields){if(t==="file"){for(const f of [...$("#lr_"+k).files]){if(f.size>15*1024*1024)throw new Error("File is over 15 MB");const p=`${email}/${key==='lead_i9'?'i9/':''}${key}-${Date.now()}.${(f.name.split(".").pop()||"pdf").toLowerCase().replace(/[^a-z0-9]/g,"")}`;const u=await c().storage.from("onboarding").upload(p,f,{contentType:f.type});if(u.error)throw u.error;files=files.concat([p]);if(k==="authdoc")out.authdoc=p}continue}const v=$("#lr_"+k).value.trim();if(req&&!v)throw new Error("Fill in "+l);out[k]=v}
  if(key==="cpr"&&!out.date&&out.scheduled){const{error}=await c().rpc("ob_lead_record",{p_email:email,p_item:key,p_data:out,p_files:files,p_done:false});if(error)throw error;toast("Saved as scheduled");renderOnboarding();return}
  if(key==="cpr"&&!out.date)throw new Error("Add the class date, or the date it is scheduled for");
  if(base.grp!=="lead"&&!files.length)throw new Error("Choose the file to upload");
  if((key==="lead_drug"||key==="lead_tb")&&out.result==="Negative"&&!out.date)throw new Error("Add the date completed");
  if((key==="lead_drug"||key==="lead_tb")&&out.result!=="Negative"){const{error}=await c().rpc("ob_lead_record",{p_email:email,p_item:key,p_data:out,p_files:files,p_done:false});if(error)throw error}else{const{error}=await c().rpc("ob_lead_record",{p_email:email,p_item:key,p_data:out,p_files:files,p_done:key!=="lead_bgc"||!!out.cleared});if(error)throw error}
  toast("Saved");renderOnboarding()}catch(x){toast(x.message||String(x))}}}
})();
