/* Staff Dashboard: Renewals, and the "What is due" card on each family's page.
   Verified homes: every document date in the Benevolent House Trackers, copied every night into home_doc_dates
   (staff only; Ms. Orr, Dec 21, 2026). The Trackers stay the source, so those dates are changed there, not here.
   Step 2 (Dec 21, 2026): families upload the renewed document in the portal (doc_uploads); staff open it, confirm the new date
   or send it back. Until the Trackers retire, the date is changed there too, and anything that does not match is listed.
   Notes (doc_notes) explain an item and keep the emails or photos behind it.
   Applicants: the dates they entered in the portal (home_expirations). Staff can correct or remove those here. */
(function(){
let LIST=[],APPS={},DOCS=[],UPS=[],NOTES=[],SYNC=null,DERR="",Q="",F="attn";
const c=()=>BHC.client();
const fmt=d=>d?new Date(String(d).slice(0,10)+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const plus=n=>{const d=new Date();d.setDate(d.getDate()+n);return window.BH_REMIND.ymd(d)};
/* same rule the database uses: the first last name, letters only */
const hkey=h=>String(h||"").split(",")[0].split("-")[0].toLowerCase().replace(/[^a-z]/g,"");
/* yearly items dated more than 3 years out are usually a typing mistake */
const YEARLY=/^(Vehicle|Fire|Health|Home Owner)/;
const ym=d=>String(d||"").slice(0,7);
const upOf=k=>UPS.find(u=>u.ikey===k&&u.status!=="replaced"),noteOf=k=>NOTES.find(n=>n.ikey===k&&!n.ended_at);
/* attach the newest upload and note, and work out the date that counts */
function dress(r){const u=upOf(r.ikey),n=noteOf(r.ikey);const o=Object.assign({},r,{up:u,nt:n});
 if(u&&u.status==="accepted"&&u.new_due&&(!r.due||ym(r.due)<ym(u.new_due))){o.trk=r.due||"none";o.due=u.new_due;o.state="dated"}return o}
function stat(r){const n=r.nt;
 if(r.up&&r.up.status==="submitted")return{k:"rev",p:"self",t:"Uploaded, review it",o:0};
 /* Dec 21, 2026: the Trackers update on their own within minutes; the nightly copy brings the date back here */
 if(r.trk&&r.up&&r.up.reviewed_at&&Date.now()-new Date(r.up.reviewed_at)<30*36e5)return{k:"ok",p:"ok",t:"On file",o:7};
 if(r.trk)return{k:"trk",p:"due",t:"On file, update the Trackers",o:3};
 const held=n&&n.kind==="hold";
 if(r.state==="missing")return held?{k:"hold",p:"none",t:"Known, see note",o:6}:{k:"miss",p:"over",t:"No date on file",o:2};
 if(r.state==="unreadable")return held?{k:"hold",p:"none",t:"Known, see note",o:6}:{k:"miss",p:"over",t:"Date needs fixing",o:2};
 if(r.state==="not_needed")return{k:"nn",p:"none",t:"Not needed",o:9};
 const t=todayYmd();if(r.awaiting)return{k:"up",p:"self",t:"Uploaded, update the date",o:3};
 if(held&&r.due<=plus(30))return{k:"hold",p:"none",t:"Known, see note",o:6};
 if(r.due<t)return{k:"over",p:"over",t:"Past due",o:1};
 if(r.due<=plus(30))return{k:"soon",p:"due",t:"Due within 30 days",o:4};
 if(!r.app&&YEARLY.test(r.item)&&r.due>plus(1096)&&!(n&&n.kind==="confirmed"&&n.for_due===r.due))return{k:"chk",p:"due",t:"Check this date",o:5};
 return{k:"ok",p:"ok",t:"Current",o:7}}
const list=L=>(L||[]).map(fmt).join(", ");
const UPT={submitted:"Uploaded",accepted:"Put on file",returned:"Sent back to the family"};
const notes=r=>[(r.reminders||[]).length?`${r.reminders.length===1?"Reminder":"Reminders"} sent ${list(r.reminders)}`:r.reminded_on?`Reminder sent ${fmt(r.reminded_on)}`:"",
 (r.reminders_past||[]).length?`Earlier reminders, before this date was set: ${list(r.reminders_past)}`:"",
 r.trk?`Trackers still show ${r.trk==="none"?"no date":fmt(r.trk)}`:"",
 r.up?`${UPT[r.up.status]} ${fmt(r.up.status==="submitted"?r.up.submitted_at:r.up.reviewed_at)}${r.up.status!=="submitted"&&r.up.reviewed_name?" by "+esc(r.up.reviewed_name):""}`:r.uploaded_on?`Family uploaded a copy ${fmt(r.uploaded_on)} (sent by email)`:"",
 r.nt?`<b>Note:</b> ${esc(r.nt.body)}`:r.note?`Trackers say: ${esc(r.note)}`:""].filter(Boolean).join("<br>");
const homeOf=k=>homesList().find(h=>!["Applicant","Closed","Withdrawn"].includes(h.standing)&&hkey(h.home)===k);
async function loadUp(k){const f=t=>{let q=c().from(t).select("*").order("id",{ascending:false}).limit(1000);return k?q.eq("home_key",k):q};const[u,n]=await Promise.all([f("doc_uploads"),f("doc_notes")]);UPS=u.data||[];NOTES=n.data||[]}
async function load(){const[r,a,d,s]=await Promise.all([c().from("home_expirations").select("*").is("renewed_by",null).order("expires_on"),c().from("applicants").select("id,home_label,stage,welcome_sent_at"),c().from("home_doc_dates").select("*").order("home").order("pos").order("due"),c().from("family_docs_sync").select("synced_at").maybeSingle(),loadUp()]);if(r.error)throw r.error;LIST=r.data||[];APPS={};(a.data||[]).forEach(x=>APPS[x.id]=x);
 DERR=d.error?d.error.message:"";DOCS=d.data||[];SYNC=s.data&&s.data.synced_at;
 window.RN_COUNT=rows().filter(x=>!x.hold&&["rev","over","soon","miss","up","trk"].includes(x.s.k)).length}
function rows(){const A=LIST.map(x=>({app:true,hold:!x.home_label&&!!APPS[x.applicant_id]&&!APPS[x.applicant_id].welcome_sent_at,id:x.id,home:x.home_label||(APPS[x.applicant_id]?APPS[x.applicant_id].home_label+" (applicant)":""),item:x.label,due:x.expires_on,state:"dated",reminded_on:x.reminded_at,file_path:x.file_path}));
 const D=DOCS.map(x=>{const h=homeOf(x.home_key);return Object.assign(dress(x),{home:h?h.home:x.home,link:!!h})});
 return A.concat(D).map(x=>Object.assign(x,{s:stat(x)})).sort((a,b)=>a.s.o-b.s.o||String(a.due||"").localeCompare(String(b.due||""))||a.home.localeCompare(b.home))}
window.rnPast=()=>rows().filter(x=>!x.hold&&["over","miss"].includes(x.s.k));
window.rnNeeds=link=>rows().filter(x=>["rev","up"].includes(x.s.k)).map(x=>({k:"docs",id:x.s.k==="rev"?"":x.home+"|"+x.item,home:x.home,since:x.s.k==="rev"?x.up.submitted_at:x.uploaded_on?x.uploaded_on+"T12:00:00":null,html:`${link(x.s.k==="rev"?"doc:"+x.up.id:"rn:",esc(x.home))}: ${esc(x.item)}, ${x.s.k==="rev"?"uploaded and waiting for review":"uploaded, the date still needs updating"}.`}));
window.loadRnCount=async function(){try{await load()}catch(e){window.CNT_BAD=(window.CNT_BAD||0)+1}};
window.renderRenewals=async function(f){DN.at("renewals",null,"Renewals");if(typeof f==="string"){F=f;Q=""}$("#view").innerHTML=nav("renewals")+`<div class="card">Loading…</div>`;wireNav();try{await load()}catch(e){$("#view").innerHTML=nav("renewals")+`<div class="card">Renewals could not load: ${esc(e.message)}</div>`;wireNav();return}draw()};
const synced=()=>SYNC?`Trackers dates last copied ${esc(new Date(SYNC).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))}.`:"";
function draw(){const all=rows();const d90=plus(90);
 const TABS=[["attn","Needs attention",x=>!x.hold&&!["ok","nn"].includes(x.s.k)],["rev","To review",x=>x.s.k==="rev"],["over","Past due",x=>!x.hold&&x.s.k==="over"],["miss","No date",x=>x.s.k==="miss"],["d90","Next 90 days",x=>!x.hold&&x.due&&x.due>=todayYmd()&&x.due<=d90],["hold","Applicants not invited yet",x=>x.hold],["all","Everything",()=>true]];
 /* Dec 24, 2026 (Ms. Orr): applicants whose invitation is on hold are listed on their own and left out of the number */
 const q=Q.trim().toLowerCase();const hit=x=>!q||(x.home+" "+x.item).toLowerCase().includes(q);
 /* a search looks through everything, so a family or document is never missed because of the tab */
 const L=q?all.filter(hit):all.filter((TABS.find(t=>t[0]===F)||TABS[0])[2]);
 const have=new Set(DOCS.map(x=>x.home_key));const none=DERR?[]:homesList().filter(h=>h.standing==="Active"&&!h.matched&&!have.has(hkey(h.home)));
 let h=nav("renewals")+`<h1>Renewals</h1><p class="lead">Every document that expires, for every verified home and applicant: auto insurance, inspections, fire extinguishers, driver's licenses, pet vaccinations and background checks. Trainings are on each family's page.</p>
 ${DERR?`<div class="card" role="status" style="border-left:4px solid var(--red)"><b>The verified homes' dates could not load</b> (${esc(DERR)}). Only applicants are listed below.</div>`:""}
 ${none.length?`<div class="card" style="border-left:4px solid var(--amber)"><b>No document dates on the Trackers for:</b> ${none.map(x=>esc(x.home)).join("; ")}.</div>`:""}
 <div class="toolbar noprint"><input id="rnQ" type="search" placeholder="Search a family or document" aria-label="Search a family or document" value="${esc(Q)}"></div>
 ${q?`<p class="small"><b>${L.length} ${L.length===1?"item matches":"items match"}</b> "${esc(Q)}". <a href="#" id="rnClear">Clear search</a></p>`:`<div class="tabs" role="tablist">${TABS.map(([k,l,f])=>`<button role="tab" aria-selected="${F===k}" data-rt="${k}">${l} (${all.filter(f).length})</button>`).join("")}</div>`}`;
 h+=L.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Family</th><th>Document</th><th>Due</th><th>Status</th><th>Reminders, uploads and notes</th><th></th></tr></thead><tbody>${L.map(x=>`<tr><td data-l="Family">${x.link?`<a href="#" data-rh="${esc(x.home)}">${esc(x.home)}</a>`:esc(x.home)}</td><td data-l="Document">${esc(x.item)}${x.file_path?` <a href="#" data-rf="${esc(x.file_path)}">file</a>`:""}</td><td class="num" data-l="Due">${fmt(x.due)||`<span class="muted">None</span>`}</td><td data-l="Status"><span class="pill ${x.s.p}">${x.s.t}</span></td><td class="small" data-l="Reminders, uploads and notes">${notes(x)||`<span class="muted">None</span>`}</td><td class="acts" style="white-space:nowrap">${x.app?`<button class="btn ghost sm" data-re="${x.id}">Edit</button> <button class="btn ghost sm" data-rx="${x.id}">Remove</button>`:`<button class="btn ${x.s.k==="rev"?"":"ghost "}sm" data-ro="${esc(x.ikey)}">${x.s.k==="rev"?"Review":"Open"}</button>`}</td></tr>`).join("")}</tbody></table></div>`:`<div class="card"><p class="muted" style="margin:0">Nothing here${q?" matches that search":""}.</p></div>`;
 h+=`<div id="rnPanel"></div><p class="small muted">${synced()} Use Open to see an item's full history, add a document a family sent another way, or add a note. When you confirm a new date here, the Benevolent House Trackers update on their own within about 15 minutes. If one cannot be changed automatically, Today says so.</p>`;$("#view").innerHTML=h;wireNav();
 $("#rnQ").oninput=e=>{Q=e.target.value;const p=e.target.selectionStart;draw();const n=$("#rnQ");n.focus();n.setSelectionRange(p,p)};$("#rnClear")&&($("#rnClear").onclick=e=>{e.preventDefault();Q="";draw()});
 document.querySelectorAll("[data-rt]").forEach(b=>b.onclick=()=>{F=b.dataset.rt;draw()});
 document.querySelectorAll("[data-rh]").forEach(a=>a.onclick=e=>{e.preventDefault();const x=homesList().find(z=>z.home===a.dataset.rh);if(x){homeHistory(x);window.scrollTo(0,0)}});
 document.querySelectorAll("[data-ro]").forEach(b=>b.onclick=()=>panel(b.dataset.ro,"#rnPanel",()=>window.renderRenewals()));
 document.querySelectorAll("[data-rf]").forEach(a=>a.onclick=async e=>{e.preventDefault();const{data,error}=await c().storage.from("family-docs").createSignedUrl(a.dataset.rf,600);if(error)return toast("Could not open the file");window.open(data.signedUrl,"_blank","noopener")});
 document.querySelectorAll("[data-rx]").forEach(b=>b.onclick=async()=>{if(!confirm("Remove this item? Use this only for a row added by mistake, such as a pet the family no longer has."))return;const{error}=await c().rpc("exp_remove",{p_id:+b.dataset.rx});if(error)return toast(error.message);toast("Removed");await window.renderRenewals()});
 document.querySelectorAll("[data-re]").forEach(b=>b.onclick=()=>window.editExpiration(+b.dataset.re,LIST.find(x=>x.id===+b.dataset.re),"#rnPanel",()=>window.renderRenewals()))}

/* ---------- What is due: one card on each family's page, documents and trainings together ---------- */
function trainDue(x){return x.people.map(a=>{const mails=[a.email].concat(APPROVED.filter(z=>z.alias_of===a.email).map(z=>z.email));
  const ps=PEOPLE.filter(z=>mails.includes((z.email||"").toLowerCase())||(a.full_name&&z.id==="legacy:"+nm(a.full_name)));const main=ps.find(z=>!z.legacy)||ps[0];const name=a.full_name||a.email;
  if(!main)return{name,email:a.email,none:true,L:[]};const m=latestBy(main.id);const L=[];let ok=0;
  catFor(main).forEach(k=>{const r=m[k.code];if(!r&&!(k.req&&window.BH_FOR(k,typeOf(main))))return;const s=statusOf(k,r);if(s.k==="ok"){ok++;return}if(["over","due","none"].includes(s.k)){const d=dueOf(k,r);L.push({c:k.code,who:main.full_name||main.email,t:k.title,k:s.k,s:s.t,d:d?window.BH_REMIND.ymd(d):""})}});
  const o={over:0,due:1,none:2};L.sort((p,q)=>o[p.k]-o[q.k]||p.d.localeCompare(q.d));return{name,email:a.email,ok,L}})}
window.familyDue=async function(x,box){if(!box||!area("renewals"))return;
 const wrap=b=>`<div class="card"><h2 style="margin-top:0">What is due</h2>${b}</div>`;box.innerHTML=wrap(`<p class="muted">Loading…</p>`);
 const[d,s]=await Promise.all([c().from("home_doc_dates").select("*").eq("home_key",hkey(x.home)).order("pos").order("due"),c().from("family_docs_sync").select("synced_at").maybeSingle(),loadUp(hkey(x.home))]);DOCS=d.data||[];SYNC=s.data&&s.data.synced_at;
 if(!box.isConnected)return;
 const R=(["Active","Inactive"].includes(x.standing)?d.data||[]:[]).map(dress).map(r=>Object.assign(r,{home:x.home,s:stat(r)}));const att=R.filter(r=>!["ok","nn"].includes(r.s.k)).sort((a,b)=>a.s.o-b.s.o||String(a.due||"").localeCompare(String(b.due||""))),rest=R.filter(r=>["ok","nn"].includes(r.s.k)).sort((a,b)=>(a.s.k==="nn")-(b.s.k==="nn")||String(a.due||"").localeCompare(String(b.due||"")));
 const li=(name,p,t,when,sub,k,nt)=>`<li class="ff-row"><span><b>${name}</b>${k?` <button class="btn ghost sm noprint" data-fo="${esc(k)}">${t==="Uploaded, review it"?"Review":"Open"}</button>`:""}${sub?`<br><span class="small muted">${sub}</span>`:""}${nt||""}</span><span style="text-align:right"><span class="pill ${p}" style="margin-right:0">${t}</span>${when?`<br><span class="small muted">${when}</span>`:""}</span></li>`;
 const doc=r=>li(esc(r.item),r.s.p,r.s.t,r.due?(r.s.k==="over"?"Was due ":"Due ")+fmt(r.due):"",notes(r),r.ikey);
 const T=can("view_training")?trainDue(x):[];const tp={over:"over",due:"due",none:"none"};
 const h3=t=>`<h3 style="margin:14px 0 2px;font-size:1rem">${t}</h3>`,ul=b=>`<ul class="ff-list">${b}</ul>`;
 box.innerHTML=wrap(`<p class="small muted" style="margin-top:0">Documents come from the Trackers. ${synced()} Trainings are live from the portal.</p>
 ${h3("Documents")}${d.error?`<p class="small" style="color:var(--red);margin:0">The document dates could not load (${esc(d.error.message)}).</p>`:!R.length?`<p class="muted" style="margin:0">${x.standing==="Active"?"This home has no document dates on the Trackers.":x.standing==="Applicant"?"This family's documents are in their application.":"No document dates are tracked while this home is "+esc(String(x.standing).toLowerCase())+"."}</p>`
  :`${att.length?ul(att.map(doc).join("")):`<p style="margin:0">Nothing is past due, missing or due in the next 30 days.</p>`}${rest.length?`<details style="margin-top:8px"><summary><b>Everything else on file (${rest.length})</b></summary>${ul(rest.map(doc).join(""))}</details>`:""}`}
 ${T.length?h3("Trainings")+T.map(p=>`<p style="margin:8px 0 0">${p.none?`<b>${esc(p.name)}</b>`:`<a href="#" data-pname="${esc(p.email)}" data-pn="${esc(p.name)}"><b>${esc(p.name)}</b></a>`} <span class="small muted">${p.none?"No training record yet.":p.ok+" completed and current"+(p.L.length?"":". Nothing due.")}</span></p>${p.L.length?ul(p.L.map(t=>li(`<a href="#" data-gotr="${esc(t.c)}" data-e="${esc(p.email)}" data-n="${esc(p.name)}">${esc(t.t)}</a>`,tp[t.k],esc(t.s),t.d&&t.k!=="none"?(t.k==="over"?"Was due ":"Due ")+fmt(t.d):"","","",window.NT?NT.slot("training",NT.name(t.who),t.c,t.t,x.home):"")).join("")):""}`).join(""):""}<div id="fdPanel"></div>`);
 box.querySelectorAll("[data-gotr]").forEach(a=>a.onclick=e=>{e.preventDefault();window.openTraining(a.dataset.e,a.dataset.n,a.dataset.gotr)});
 if(window.NT)NT.fill(box);box.querySelectorAll("[data-fo]").forEach(b=>b.onclick=()=>panel(b.dataset.fo,"#fdPanel",()=>window.familyDue(x,box)))};

/* ---------- One item: its history, the upload to review, and adding a document or a note ---------- */
const MAIL="https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail";
const TYPES={pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",heic:"image/heic",heif:"image/heif",webp:"image/webp"};
async function putFiles(fs,k){const ps=[];for(const f of fs){const ext=(f.name.split(".").pop()||"").toLowerCase();if(!TYPES[ext])throw new Error("Please use a photo or a PDF.");if(f.size>15*1024*1024)throw new Error(`"${f.name}" is larger than 15 MB.`);
  const p=`staff-files/${k}/${Date.now()}-${Math.random().toString(36).slice(2,7)}.${ext}`;const{error}=await c().storage.from("family-docs").upload(p,f,{contentType:f.type||TYPES[ext]});if(error)throw error;ps.push(p)}return ps}
const fileLinks=(fs,ns)=>(fs||[]).map((p,i)=>`<a href="#" data-fp="${esc(p)}">${esc((ns||[])[i]||"Open the file")}</a>`).join(", ");
async function panel(ikey,where,after){const r0=DOCS.find(d=>d.ikey===ikey);const w=$(where);if(!r0||!w)return;const r=dress(r0);r.s=stat(r);const u=r.up,rev=u&&u.status==="submitted";
 const H=[...UPS.filter(x=>x.ikey===ikey).map(x=>({at:x.submitted_at,h:`<b>${x.source==="staff"?"Added by staff":"Uploaded by the family"}</b>${x.submitted_name?" ("+esc(x.submitted_name)+")":""}: ${fileLinks(x.files,x.names)}${x.status==="accepted"?`<br>Put on file ${fmt(x.reviewed_at)} by ${esc(x.reviewed_name||"staff")}, good through ${fmt(x.new_due)}`:x.status==="returned"?`<br>Sent back ${fmt(x.reviewed_at)} by ${esc(x.reviewed_name||"staff")}: ${esc(x.reason||"")}`:x.status==="replaced"?"<br>Replaced by a newer copy":"<br>Waiting for review"}${x.note?`<br>${esc(x.note)}`:""}`})),
  ...NOTES.filter(x=>x.ikey===ikey).map(x=>({at:x.created_at,h:`<b>Note</b> by ${esc(x.created_name||"staff")}: ${esc(x.body)}${(x.files||[]).length?`<br>Attached: ${fileLinks(x.files,x.names)}`:""}${x.ended_at?`<br><span class="muted">Closed ${fmt(x.ended_at)} by ${esc(x.ended_name||"staff")}</span>`:` <button class="btn ghost sm noprint" data-ne="${x.id}">Close this note</button>`}`})),
  ...(r.reminders||[]).concat(r.reminders_past||[]).map(d=>({at:d,h:"Reminder emailed to the family"})),...(r.uploaded_on?[{at:r.uploaded_on,h:"Family uploaded a copy through the emailed form. The file is in the email with the subject \"Document uploaded\"."}]:[])].sort((a,b)=>String(b.at).localeCompare(String(a.at)));
 w.innerHTML=`<div class="card" id="docPanel" tabindex="-1" style="outline:0;border-left:4px solid var(--green)"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><h2 style="margin-top:0">${esc(r.item)}</h2><button class="btn ghost sm" id="dpX">Close</button></div>
 <p style="margin-top:0">${esc((homeOf(r.home_key)||{}).home||r.home)}. <span class="pill ${r.s.p}">${r.s.t}</span> ${r.due?"Due "+fmt(r.due):"No date on file"}</p>
 ${rev?`<div style="background:var(--cream);border:1px solid var(--line);border-radius:10px;padding:14px 16px"><h3 style="margin-top:0">Review this upload</h3><p>${esc(u.submitted_name||"The family")} sent ${fileLinks(u.files,u.names)} on ${fmt(u.submitted_at)}.${u.note?" "+esc(u.note):""}</p><div id="dpImg"></div>
  <label for="dpD">New date on the document</label><input type="date" id="dpD" value="${esc(u.new_due||"")}" style="max-width:220px"><p class="small muted" style="margin:4px 0 0">${u.new_due?"The family entered this date. Check it against the document.":"The family did not enter a date."} For fire extinguishers and vehicle inspections, use the last day of the month.</p>
  <p><button class="btn" id="dpOk">Confirm and put on file</button> <button class="btn ghost" id="dpNo">Send back to the family</button></p>
  <div id="dpBack" hidden><label for="dpR">What does the family need to fix?</label><textarea id="dpR" rows="3" maxlength="500" style="width:100%"></textarea><p class="small muted" style="margin:4px 0">This is emailed to the family word for word, with a copy to Ms. Mashburn and Ms. Orr.</p><button class="btn" id="dpNoGo">Send it back</button></div></div>`:""}
 <h3>History</h3>${H.length?`<ul class="ff-list" style="list-style:none;padding:0;margin:0">${H.map(x=>`<li style="padding:8px 0;border-top:1px solid var(--line)"><span class="small muted">${fmt(x.at)}</span><br>${x.h}</li>`).join("")}</ul>`:`<p class="muted">Nothing recorded yet.</p>`}
 <details class="noprint" style="margin-top:12px"><summary><b>Add a document the family sent another way</b></summary><label for="dpF">Photo or PDF</label><input type="file" id="dpF" multiple accept="application/pdf,image/*"><label for="dpF2">New date on the document</label><input type="date" id="dpF2" style="max-width:220px"><label for="dpF3">How it came in (optional)</label><input type="text" id="dpF3" maxlength="300" placeholder="e.g., texted to Ms. Mashburn"><p><button class="btn sm" id="dpAdd">Put on file</button></p></details>
 <details class="noprint" style="margin-top:8px"><summary><b>Add a note</b></summary><label for="dpK">What kind of note</label><select id="dpK"><option value="note">Just a note</option><option value="hold">We know about this and are waiting on something</option>${r.due?`<option value="confirmed">This date is right as entered</option>`:""}</select><label for="dpN">Note (staff only)</label><textarea id="dpN" rows="3" maxlength="1500" style="width:100%"></textarea><label for="dpNF">Attach emails or photos (optional)</label><input type="file" id="dpNF" multiple accept="application/pdf,image/*"><p><button class="btn sm" id="dpNote">Save note</button></p></details>
 <p class="small" id="dpE" role="alert" style="color:var(--red)"></p></div>`;
 const P=$("#docPanel");P.scrollIntoView({behavior:"smooth",block:"start"});P.focus({preventScroll:true});$("#dpX").onclick=()=>w.innerHTML="";
 const sign=async p=>{const{data,error}=await c().storage.from("family-docs").createSignedUrl(p,600);if(error)throw error;return data.signedUrl};
 P.querySelectorAll("[data-fp]").forEach(a=>a.onclick=async e=>{e.preventDefault();const t=window.open("","_blank");try{t.location=await sign(a.dataset.fp);BHC.log("doc_open",r.item)}catch(x){t&&t.close();toast("Could not open the file")}});
 if(rev)Promise.all(u.files.filter(f=>/\.(jpe?g|png|webp)$/i.test(f)).map(sign)).then(L=>{const d=$("#dpImg");if(d)d.innerHTML=L.map(x=>`<img src="${esc(x)}" alt="Uploaded document" style="max-width:min(100%,420px);max-height:520px;border:1px solid var(--line);border-radius:8px;margin:0 8px 8px 0">`).join("")}).catch(()=>{});
 const run=(id,f)=>{const b=$(id);if(b)b.onclick=async()=>{$("#dpE").textContent="";b.disabled=true;try{await f()}catch(x){$("#dpE").textContent=x.message||String(x)}finally{b.disabled=false}}};
 const rpc=async(n,a)=>{const{data,error}=await c().rpc(n,a);if(error)throw error;return data};const done=async m=>{toast(m);await after()};
 run("#dpOk",async()=>{await rpc("doc_review",{p_id:u.id,p_ok:true,p_new_due:$("#dpD").value||null,p_reason:null});await done("On file. The Trackers will update on their own.")});
 $("#dpNo")&&($("#dpNo").onclick=()=>{$("#dpBack").hidden=false;$("#dpR").focus()});
 run("#dpNoGo",async()=>{await rpc("doc_review",{p_id:u.id,p_ok:false,p_new_due:null,p_reason:$("#dpR").value});let ok=false;try{const s=await BHC.session();ok=(await fetch(MAIL,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token},body:JSON.stringify({mode:"doc_returned",id:u.id})})).ok}catch(e){}await done(ok?"Sent back. The family was emailed.":"Sent back, but the email did not go out. Please call the family.")});
 run("#dpAdd",async()=>{const f=[...$("#dpF").files];if(!f.length)throw new Error("Choose a file first.");if(!$("#dpF2").value)throw new Error("Enter the new date.");const ps=await putFiles(f,r.home_key);await rpc("doc_add",{p_ikey:ikey,p_files:ps,p_names:f.map(x=>x.name.slice(0,120)),p_new_due:$("#dpF2").value,p_note:$("#dpF3").value});await done("On file. The Trackers will update on their own.")});
 run("#dpNote",async()=>{if($("#dpN").value.trim().length<3)throw new Error("Write the note first.");const f=[...$("#dpNF").files];const ps=f.length?await putFiles(f,r.home_key):[];await rpc("doc_note",{p_ikey:ikey,p_kind:$("#dpK").value,p_body:$("#dpN").value,p_files:ps,p_names:f.map(x=>x.name.slice(0,120))});await done("Note saved")});
 P.querySelectorAll("[data-ne]").forEach(b=>b.onclick=async()=>{if(!confirm("Close this note? It stays in the history."))return;const{error}=await c().rpc("doc_note_end",{p_id:+b.dataset.ne});if(error)return toast(error.message);await done("Note closed")})}
/* the review email opens straight to its item */
window.openRenewal=async function(id){await window.renderRenewals();const u=UPS.find(x=>x.id===+id);if(u)panel(u.ikey,"#rnPanel",()=>window.renderRenewals());else toast("That document was not found")};
/* shared editor: also used from an applicant's file */
window.editExpiration=function(id,x,where,after){if(!x)return;$(where).innerHTML=`<div class="card" id="rnEdit"><h2 style="margin-top:0">Edit: ${esc(x.label)}</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px"><div><label for="rnL"><b>What it is</b></label><input id="rnL" style="width:100%" value="${esc(x.label)}"></div><div><label for="rnD"><b>Date</b></label><input id="rnD" type="date" style="width:100%" value="${esc(x.expires_on)}"></div></div><p class="small" id="rnErr" style="color:var(--red)"></p><p><button class="btn" id="rnSave">Save</button> <button class="btn ghost" id="rnX">Cancel</button></p></div>`;
 $("#rnEdit").scrollIntoView({behavior:"smooth"});$("#rnX").onclick=()=>$(where).innerHTML="";
 $("#rnSave").onclick=async()=>{const{error}=await c().rpc("exp_edit",{p_id:id,p_label:$("#rnL").value.trim(),p_expires:$("#rnD").value||null});if(error)return $("#rnErr").textContent=error.message;BHC.log("expiration_edit",x.label);toast("Saved");after&&after()}};
})();
