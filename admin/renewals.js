/* Staff Dashboard: Renewals, and the "What is due" card on each family's page.
   Verified homes: every document date in the Benevolent House Trackers, copied every night into home_doc_dates
   (staff only; Ms. Orr, Dec 21, 2026). The Trackers stay the source, so those dates are changed there, not here.
   Applicants: the dates they entered in the portal (home_expirations). Staff can correct or remove those here. */
(function(){
let LIST=[],APPS={},DOCS=[],SYNC=null,DERR="",Q="",F="attn";
const c=()=>BHC.client();
const fmt=d=>d?new Date(String(d).slice(0,10)+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const plus=n=>{const d=new Date();d.setDate(d.getDate()+n);return window.BH_REMIND.ymd(d)};
/* same rule the database uses: the first last name, letters only */
const hkey=h=>String(h||"").split(",")[0].split("-")[0].toLowerCase().replace(/[^a-z]/g,"");
/* yearly items dated more than 3 years out are usually a typing mistake */
const YEARLY=/^(Vehicle|Fire|Health|Home Owner)/;
function stat(r){
 if(r.state==="missing")return{k:"miss",p:"over",t:"No date on file",o:1};
 if(r.state==="unreadable")return{k:"miss",p:"over",t:"Date needs fixing",o:1};
 if(r.state==="not_needed")return{k:"nn",p:"none",t:"Not needed",o:9};
 const t=todayYmd();if(r.awaiting)return{k:"up",p:"self",t:"Uploaded, update the date",o:2};
 if(r.due<t)return{k:"over",p:"over",t:"Past due",o:0};
 if(r.due<=plus(30))return{k:"soon",p:"due",t:"Due within 30 days",o:3};
 if(!r.app&&YEARLY.test(r.item)&&r.due>plus(1096))return{k:"chk",p:"due",t:"Check this date",o:4};
 return{k:"ok",p:"ok",t:"Current",o:5}}
const notes=r=>[r.reminded_on?`Reminder sent ${fmt(r.reminded_on)}`:"",r.uploaded_on?`Family uploaded a copy ${fmt(r.uploaded_on)}`:"",r.note?`Trackers say: ${esc(r.note)}`:""].filter(Boolean).join("<br>");
const homeOf=k=>homesList().find(h=>!["Applicant","Closed","Withdrawn"].includes(h.standing)&&hkey(h.home)===k);
async function load(){const[r,a,d,s]=await Promise.all([c().from("home_expirations").select("*").is("renewed_by",null).order("expires_on"),c().from("applicants").select("id,home_label,stage"),c().from("home_doc_dates").select("*").order("home").order("pos").order("due"),c().from("family_docs_sync").select("synced_at").maybeSingle()]);if(r.error)throw r.error;LIST=r.data||[];APPS={};(a.data||[]).forEach(x=>APPS[x.id]=x);
 DERR=d.error?d.error.message:"";DOCS=d.data||[];SYNC=s.data&&s.data.synced_at;
 window.RN_COUNT=rows().filter(x=>["over","soon","miss","up"].includes(x.s.k)).length}
function rows(){const A=LIST.map(x=>({app:true,id:x.id,home:x.home_label||(APPS[x.applicant_id]?APPS[x.applicant_id].home_label+" (applicant)":""),item:x.label,due:x.expires_on,state:"dated",reminded_on:x.reminded_at,file_path:x.file_path}));
 const D=DOCS.map(x=>{const h=homeOf(x.home_key);return Object.assign({},x,{home:h?h.home:x.home,link:!!h})});
 return A.concat(D).map(x=>Object.assign(x,{s:stat(x)})).sort((a,b)=>a.s.o-b.s.o||String(a.due||"").localeCompare(String(b.due||""))||a.home.localeCompare(b.home))}
window.loadRnCount=async function(){try{await load()}catch(e){}};
window.renderRenewals=async function(){$("#view").innerHTML=nav("renewals")+`<div class="card">Loading…</div>`;wireNav();try{await load()}catch(e){$("#view").innerHTML=nav("renewals")+`<div class="card">Renewals could not load: ${esc(e.message)}</div>`;wireNav();return}draw()};
const synced=()=>SYNC?`Trackers dates last copied ${esc(new Date(SYNC).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))}.`:"";
function draw(){const all=rows();const d90=plus(90);
 const TABS=[["attn","Needs attention",x=>["over","miss","up","soon","chk"].includes(x.s.k)],["over","Past due",x=>x.s.k==="over"],["miss","No date",x=>x.s.k==="miss"],["d90","Next 90 days",x=>x.due&&x.due>=todayYmd()&&x.due<=d90],["all","Everything",()=>true]];
 const q=Q.trim().toLowerCase();const hit=x=>!q||(x.home+" "+x.item).toLowerCase().includes(q);
 /* a search looks through everything, so a family or document is never missed because of the tab */
 const L=q?all.filter(hit):all.filter((TABS.find(t=>t[0]===F)||TABS[0])[2]);
 const have=new Set(DOCS.map(x=>x.home_key));const none=DERR?[]:homesList().filter(h=>h.standing==="Active"&&!h.matched&&!have.has(hkey(h.home)));
 let h=nav("renewals")+`<h1>Renewals</h1><p class="lead">Every document that expires, for every verified home and applicant: insurance, inspections, fire extinguishers, driver's licenses, pet vaccinations and background checks. Trainings are on each family's page.</p>
 ${DERR?`<div class="card" role="status" style="border-left:4px solid var(--red)"><b>The verified homes' dates could not load</b> (${esc(DERR)}). Only applicants are listed below.</div>`:""}
 ${none.length?`<div class="card" style="border-left:4px solid var(--amber)"><b>No document dates on the Trackers for:</b> ${none.map(x=>esc(x.home)).join("; ")}.</div>`:""}
 <div class="toolbar noprint"><input id="rnQ" type="search" placeholder="Search a family or document" aria-label="Search a family or document" value="${esc(Q)}"></div>
 ${q?`<p class="small"><b>${L.length} ${L.length===1?"item matches":"items match"}</b> "${esc(Q)}". <a href="#" id="rnClear">Clear search</a></p>`:`<div class="tabs" role="tablist">${TABS.map(([k,l,f])=>`<button role="tab" aria-selected="${F===k}" data-rt="${k}">${l} (${all.filter(f).length})</button>`).join("")}</div>`}`;
 h+=L.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Family</th><th>Document</th><th>Due</th><th>Status</th><th>Reminders and uploads</th><th></th></tr></thead><tbody>${L.map(x=>`<tr><td data-l="Family">${x.link?`<a href="#" data-rh="${esc(x.home)}">${esc(x.home)}</a>`:esc(x.home)}</td><td data-l="Document">${esc(x.item)}${x.file_path?` <a href="#" data-rf="${esc(x.file_path)}">file</a>`:""}</td><td class="num" data-l="Due">${fmt(x.due)||`<span class="muted">None</span>`}</td><td data-l="Status"><span class="pill ${x.s.p}">${x.s.t}</span></td><td class="small" data-l="Reminders and uploads">${notes(x)||`<span class="muted">None</span>`}</td><td class="acts" style="white-space:nowrap">${x.app?`<button class="btn ghost sm" data-re="${x.id}">Edit</button> <button class="btn ghost sm" data-rx="${x.id}">Remove</button>`:""}</td></tr>`).join("")}</tbody></table></div>`:`<div class="card"><p class="muted" style="margin:0">Nothing here${q?" matches that search":""}.</p></div>`;
 h+=`<div id="rnPanel"></div><p class="small muted">${synced()} To change a verified home's date, change it in the Benevolent House Trackers. It shows here the next morning. A copy a family uploads comes by email to Ms. Mashburn and Ms. Orr, with the subject "Document uploaded".</p>`;$("#view").innerHTML=h;wireNav();
 $("#rnQ").oninput=e=>{Q=e.target.value;const p=e.target.selectionStart;draw();const n=$("#rnQ");n.focus();n.setSelectionRange(p,p)};$("#rnClear")&&($("#rnClear").onclick=e=>{e.preventDefault();Q="";draw()});
 document.querySelectorAll("[data-rt]").forEach(b=>b.onclick=()=>{F=b.dataset.rt;draw()});
 document.querySelectorAll("[data-rh]").forEach(a=>a.onclick=e=>{e.preventDefault();const x=homesList().find(z=>z.home===a.dataset.rh);if(x){homeHistory(x);window.scrollTo(0,0)}});
 document.querySelectorAll("[data-rf]").forEach(a=>a.onclick=async e=>{e.preventDefault();const{data,error}=await c().storage.from("family-docs").createSignedUrl(a.dataset.rf,600);if(error)return toast("Could not open the file");window.open(data.signedUrl,"_blank","noopener")});
 document.querySelectorAll("[data-rx]").forEach(b=>b.onclick=async()=>{if(!confirm("Remove this item? Use this only for a row added by mistake, such as a pet the family no longer has."))return;const{error}=await c().rpc("exp_remove",{p_id:+b.dataset.rx});if(error)return toast(error.message);toast("Removed");await window.renderRenewals()});
 document.querySelectorAll("[data-re]").forEach(b=>b.onclick=()=>window.editExpiration(+b.dataset.re,LIST.find(x=>x.id===+b.dataset.re),"#rnPanel",()=>window.renderRenewals()))}

/* ---------- What is due: one card on each family's page, documents and trainings together ---------- */
function trainDue(x){return x.people.map(a=>{const mails=[a.email].concat(APPROVED.filter(z=>z.alias_of===a.email).map(z=>z.email));
  const ps=PEOPLE.filter(z=>mails.includes((z.email||"").toLowerCase())||(a.full_name&&z.id==="legacy:"+nm(a.full_name)));const main=ps.find(z=>!z.legacy)||ps[0];const name=a.full_name||a.email;
  if(!main)return{name,none:true,L:[]};const m=latestBy(main.id);const L=[];let ok=0;
  catFor(main).forEach(k=>{const r=m[k.code];if(!r&&!(k.req&&window.BH_FOR(k,typeOf(main))))return;const s=statusOf(k,r);if(s.k==="ok"){ok++;return}if(["over","due","none"].includes(s.k)){const d=dueOf(k,r);L.push({t:k.title,k:s.k,s:s.t,d:d?window.BH_REMIND.ymd(d):""})}});
  const o={over:0,due:1,none:2};L.sort((p,q)=>o[p.k]-o[q.k]||p.d.localeCompare(q.d));return{name,ok,L}})}
window.familyDue=async function(x,box){if(!box||!can("manage_families"))return;
 const wrap=b=>`<div class="card"><h2 style="margin-top:0">What is due</h2>${b}</div>`;box.innerHTML=wrap(`<p class="muted">Loading…</p>`);
 const[d,s]=await Promise.all([c().from("home_doc_dates").select("*").eq("home_key",hkey(x.home)).order("pos").order("due"),c().from("family_docs_sync").select("synced_at").maybeSingle()]);SYNC=s.data&&s.data.synced_at;
 if(!box.isConnected)return;
 const R=(["Active","Inactive"].includes(x.standing)?d.data||[]:[]).map(r=>Object.assign(r,{s:stat(r)}));const att=R.filter(r=>!["ok","nn"].includes(r.s.k)).sort((a,b)=>a.s.o-b.s.o||String(a.due||"").localeCompare(String(b.due||""))),rest=R.filter(r=>["ok","nn"].includes(r.s.k)).sort((a,b)=>(a.s.k==="nn")-(b.s.k==="nn")||String(a.due||"").localeCompare(String(b.due||"")));
 const li=(name,p,t,when,sub)=>`<li class="ff-row"><span><b>${name}</b>${sub?`<br><span class="small muted">${sub}</span>`:""}</span><span style="text-align:right"><span class="pill ${p}" style="margin-right:0">${t}</span>${when?`<br><span class="small muted">${when}</span>`:""}</span></li>`;
 const doc=r=>li(esc(r.item),r.s.p,r.s.t,r.due?(r.s.k==="over"?"Was due ":"Due ")+fmt(r.due):"",notes(r));
 const T=can("view_training")?trainDue(x):[];const tp={over:"over",due:"due",none:"none"};
 const h3=t=>`<h3 style="margin:14px 0 2px;font-size:1rem">${t}</h3>`,ul=b=>`<ul class="ff-list">${b}</ul>`;
 box.innerHTML=wrap(`<p class="small muted" style="margin-top:0">Documents come from the Trackers. ${synced()} Trainings are live from the portal.</p>
 ${h3("Documents")}${d.error?`<p class="small" style="color:var(--red);margin:0">The document dates could not load (${esc(d.error.message)}).</p>`:!R.length?`<p class="muted" style="margin:0">${x.standing==="Active"?"This home has no document dates on the Trackers.":x.standing==="Applicant"?"This family's documents are in their application.":"No document dates are tracked while this home is "+esc(String(x.standing).toLowerCase())+"."}</p>`
  :`${att.length?ul(att.map(doc).join("")):`<p style="margin:0">Nothing is past due, missing or due in the next 30 days.</p>`}${rest.length?`<details style="margin-top:8px"><summary><b>Everything else on file (${rest.length})</b></summary>${ul(rest.map(doc).join(""))}</details>`:""}`}
 ${T.length?h3("Trainings")+T.map(p=>`<p style="margin:8px 0 0"><b>${esc(p.name)}</b> <span class="small muted">${p.none?"No training record yet.":p.ok+" completed and current"+(p.L.length?"":". Nothing due.")}</span></p>${p.L.length?ul(p.L.map(t=>li(esc(t.t),tp[t.k],esc(t.s),t.d&&t.k!=="none"?(t.k==="over"?"Was due ":"Due ")+fmt(t.d):"","")).join("")):""}`).join(""):""}`)};
/* shared editor: also used from an applicant's file */
window.editExpiration=function(id,x,where,after){if(!x)return;$(where).innerHTML=`<div class="card" id="rnEdit"><h2 style="margin-top:0">Edit: ${esc(x.label)}</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px"><div><label for="rnL"><b>What it is</b></label><input id="rnL" style="width:100%" value="${esc(x.label)}"></div><div><label for="rnD"><b>Date</b></label><input id="rnD" type="date" style="width:100%" value="${esc(x.expires_on)}"></div></div><p class="small" id="rnErr" style="color:var(--red)"></p><p><button class="btn" id="rnSave">Save</button> <button class="btn ghost" id="rnX">Cancel</button></p></div>`;
 $("#rnEdit").scrollIntoView({behavior:"smooth"});$("#rnX").onclick=()=>$(where).innerHTML="";
 $("#rnSave").onclick=async()=>{const{error}=await c().rpc("exp_edit",{p_id:id,p_label:$("#rnL").value.trim(),p_expires:$("#rnD").value||null});if(error)return $("#rnErr").textContent=error.message;BHC.log("expiration_edit",x.label);toast("Saved");after&&after()}};
})();
