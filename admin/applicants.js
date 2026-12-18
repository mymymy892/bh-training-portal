/* Staff Dashboard: Applicants (the Binti replacement).
   A board of every applicant family by stage, a stalled flag after 14 days without progress, and each family's file:
   review what they sent, record Benevolent House's own steps, and move them to the next stage.
   Private numbers never come into this page: they live only inside the signed PDFs in the private bucket. */
(function(){
let LIST=[],ITEMS={},INVS={},VISITS={},EXPS={},LOGS=[],OPEN=null,ADD=false,Q="",SHOWCLOSED=false;
const c=()=>BHC.client();
const fmt=t=>t?new Date(t).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const addD=(d,n)=>{if(!d)return null;const x=new Date(String(d).slice(0,10)+"T12:00:00");x.setDate(x.getDate()+n);return x.toISOString()};
const days=t=>Math.floor((Date.now()-new Date(t).getTime())/86400000);
const STALL=14;
const OPENST=AP.OPEN_STAGES;
const stalled=a=>OPENST.includes(a.stage)&&days(a.last_activity)>=STALL;
function invSt(a,it,A){if(((ITEMS[a.id]||{})[it.key]||{}).status==="approved")return "approved";const V=(INVS[a.id]||[]).filter(v=>v.kind===it.sub&&v.status!=="cancelled");
 if(it.sub==="reference"){const c=x=>V.filter(v=>v.related===x&&v.status==="completed").length;return c("family")>=1&&c("community")>=2?"approved":V.length?"waiting":"todo"}
 const P=it.sub==="household"?AP.hhPeople(A):AP.adultKids(A);const has=p=>V.find(v=>v.name.toLowerCase()===p.name.toLowerCase());
 return P.length&&P.every(p=>has(p)&&has(p).status==="completed")?"approved":P.some(has)?"waiting":"todo"}
function stats(a){const rows=ITEMS[a.id]||{};const A=ctxOf(a);const fam=AP.familyItems(A);
 const sent=fam.filter(i=>i.kind==="visit"?!!((VISITS[a.id]||{})[i.visit]):i.kind==="invites"?invSt(a,i,A)!=="todo":rows[i.key]&&["submitted","approved","signing"].includes(rows[i.key].status)).length;
 const rev=Object.values(rows).filter(r=>r.status==="submitted"&&!r.item.startsWith("lead_")).length+Object.values(VISITS[a.id]||{}).filter(v=>v.status==="family").length;return{sent,total:fam.length,rev}}
function merged(a){const m={};const rows=ITEMS[a.id]||{};AP.ITEMS.forEach(i=>{if(rows[i.key]&&rows[i.key].data)Object.assign(m,rows[i.key].data)});return m}
/* background checks are due 45 days before a household member turns 14 or 18 */
function ageSoon(dob){if(!dob)return null;const d=new Date(dob+"T12:00:00"),n=new Date(Date.now()+45*864e5);let a=n.getFullYear()-d.getFullYear();if(n<new Date(n.getFullYear(),d.getMonth(),d.getDate()))a--;return a}
function ageOn(dob){if(!dob)return null;const d=new Date(dob+"T12:00:00"),n=new Date();let y=n.getFullYear()-d.getFullYear();if(n<new Date(n.getFullYear(),d.getMonth(),d.getDate()))y--;return y}
function ctxOf(a){const M=merged(a);const second=M.hhSecond?M.hhSecond==="Yes":!!a.name2;const names=[M.cg1Name||a.name1,second?(M.cg2Name||a.name2||"Second caregiver"):null].filter(Boolean);
 const hm=(Array.isArray(M.hhMembers)&&M.hhOthersGate==="Yes"?M.hhMembers:[]).concat(Array.isArray(M.hhVisitors)&&M.hhVisitorsGate==="Yes"?M.hhVisitors:[]).filter(r=>r&&r.name&&r.relation!=="Foster child"&&(ageSoon(r.dob)==null||ageSoon(r.dob)>=14)).map(r=>({name:r.name,dob:r.dob,minor:ageSoon(r.dob)!=null&&ageSoon(r.dob)<18}));
 return{rec:a,M,v:k=>M[k],second,names,hm}}

async function load(){const[a,i,l,v,vs,ex]=await Promise.all([c().from("applicants").select("*").order("created_at",{ascending:false}),c().from("applicant_items").select("applicant_id,item,status,data,files,signers,submitted_at,updated_at,reviewed_at,review_note"),c().from("applicant_stage_log").select("*").order("at",{ascending:false}).limit(2000),c().from("applicant_invites").select("id,applicant_id,kind,name,email,phone,relation,years,related,mode,status,created_at,sent_at,opened_at,completed_at,reminded_at,send_count,data").neq("status","cancelled").order("created_at"),c().from("applicant_visits").select("*"),c().from("home_expirations").select("*").not("applicant_id","is",null).is("renewed_by",null)]);
 VISITS={};(vs.data||[]).forEach(r=>{(VISITS[r.applicant_id]=VISITS[r.applicant_id]||{})[r.kind]=r});EXPS={};(ex.data||[]).forEach(r=>(EXPS[r.applicant_id]=EXPS[r.applicant_id]||[]).push(r));
 INVS={};(v.data||[]).forEach(r=>(INVS[r.applicant_id]=INVS[r.applicant_id]||[]).push(r));
 if(a.error)throw a.error;if(i.error)throw i.error;LIST=a.data||[];ITEMS={};(i.data||[]).forEach(r=>{(ITEMS[r.applicant_id]=ITEMS[r.applicant_id]||{})[r.item]=r});LOGS=l.data||[];count()}
function count(){window.AP_COUNT=LIST.filter(x=>OPENST.includes(x.stage)).reduce((n,x)=>n+stats(x).rev+(stalled(x)?1:0),0)}
window.loadApCount=async function(){try{await load()}catch(e){}};
window.renderApplicants=async function(id){$("#view").innerHTML=nav("applicants")+`<div class="card">Loading…</div>`;wireNav();if(id)OPEN=id;
 try{await load()}catch(e){$("#view").innerHTML=nav("applicants")+`<div class="card">Applicants is not set up yet: ${esc(e.message)}</div>`;wireNav();return}
 OPEN?drawOne(OPEN):drawBoard()};

/* ---------- the board ---------- */
function drawBoard(){OPEN=null;const q=Q.toLowerCase();const match=a=>!q||[a.home_label,a.email,a.email2,a.name1,a.name2,a.county].join(" ").toLowerCase().includes(q);
 const open=LIST.filter(a=>OPENST.includes(a.stage)&&match(a));const closed=LIST.filter(a=>!OPENST.includes(a.stage)&&match(a));
 const st=LIST.filter(stalled).length,rev=LIST.filter(a=>OPENST.includes(a.stage)).reduce((n,a)=>n+stats(a).rev,0);
 const card=a=>{const s=stats(a);const p=s.total?Math.round(s.sent/s.total*100):0;return `<button class="apcard" data-ap="${a.id}" type="button">
  <b>${esc(a.home_label)}</b>${a.kinship?`<span class="aptag k">Kinship</span>`:""}${a.adoption_motivated?`<span class="aptag a">Adoption</span>`:""}
  <span class="apmeta">${esc(a.county||"")}${a.county?" · ":""}in stage ${days(a.stage_since)} ${days(a.stage_since)===1?"day":"days"}</span>
  <span class="apbar"><span style="width:${p}%"></span></span><span class="apmeta">${s.sent} of ${s.total} sent${s.rev?` · <b style="color:var(--amber)">${s.rev} to review</b>`:""}</span>
  ${stalled(a)?`<span class="aptag s">No progress in ${days(a.last_activity)} days</span>`:""}</button>`};
 $("#view").innerHTML=nav("applicants")+`<style>
 .apboard{display:grid;grid-template-columns:repeat(6,minmax(165px,1fr));gap:12px;overflow-x:auto;padding-bottom:8px}
 .apcol{background:#F4EEE6;border-radius:14px;padding:10px;min-height:120px}.apcol h3{margin:2px 4px 10px;font-size:.92rem;color:var(--brown-dk);display:flex;justify-content:space-between}
 .apcard{display:flex;flex-direction:column;gap:4px;text-align:left;width:100%;background:#fff;border:1px solid #E6DCCF;border-radius:12px;padding:10px 12px;margin:0 0 10px;font:inherit;cursor:pointer;color:var(--ink)}
 .apcard:hover{border-color:var(--brown)}.apmeta{font-size:.8rem;color:var(--muted)}
 .apbar{display:block;height:6px;background:#EFE7DC;border-radius:9px;overflow:hidden}.apbar span{display:block;height:100%;background:var(--green,#2E7D4F)}
 .aptag{align-self:flex-start;font-size:.72rem;font-weight:700;border-radius:999px;padding:1px 8px;margin-right:4px}.aptag.k{background:#E6EEF8;color:#2A4A6E}.aptag.a{background:#F3E8F6;color:#6A2F7A}.aptag.s{background:#FBE0E0;color:var(--red)}
 .apstats{display:flex;gap:12px;flex-wrap:wrap;margin:6px 0 16px}.apstats div{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 16px}.apstats b{display:block;font-size:1.4rem;color:var(--brown-dk)}
 @media(max-width:900px){.apboard{grid-template-columns:repeat(6,78vw);scroll-snap-type:x mandatory}.apcol{scroll-snap-align:start}}
 </style><h1>Applicants</h1><p class="lead">Every family working toward verification. Families complete their forms, documents and trainings in the portal; you review what they send, record Benevolent House's steps, and move them forward. A family with no progress for ${STALL} days is flagged, and Ms. Orr gets one email about it.</p>
 <div class="apstats"><div><b>${LIST.filter(a=>OPENST.includes(a.stage)).length}</b>in progress</div><div><b>${rev}</b>items to review</div><div><b style="${st?"color:var(--red)":""}">${st}</b>stalled</div><div><b>${LIST.filter(a=>a.stage==="verified").length}</b>verified here</div></div>
 <p style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button class="btn" id="apNew">Add an applicant</button><input id="apQ" placeholder="Search families" value="${esc(Q)}" style="max-width:260px" aria-label="Search families"></p><div id="apForm"></div>
 <div class="apboard">${OPENST.map(s=>{const L=open.filter(a=>a.stage===s);return `<section class="apcol" aria-label="${esc(AP.stageName(s))}"><h3><span>${esc(AP.stageName(s))}</span><span>${L.length}</span></h3>${L.map(card).join("")||`<p class="small muted" style="margin:4px">No families</p>`}</section>`}).join("")}</div>
 <p style="margin-top:18px"><button class="btn ghost sm" id="apClosed">${SHOWCLOSED?"Hide":"Show"} verified, withdrawn and denied (${closed.length})</button></p>
 ${SHOWCLOSED?`<div class="tscroll"><table class="hometable"><thead><tr><th>Family</th><th>Outcome</th><th>Since</th></tr></thead><tbody>${closed.map(a=>`<tr><td><a href="#" data-ap="${a.id}">${esc(a.home_label)}</a></td><td>${esc(AP.stageName(a.stage)||a.stage)}</td><td>${fmt(a.stage_since)}</td></tr>`).join("")}</tbody></table></div>`:""}`;
 wireNav();$("#apNew").onclick=()=>{ADD=true;addForm()};$("#apQ").oninput=e=>{Q=e.target.value;const pos=e.target.selectionStart;drawBoard();const n=$("#apQ");n.focus();n.setSelectionRange(pos,pos)};
 $("#apClosed").onclick=()=>{SHOWCLOSED=!SHOWCLOSED;drawBoard()};document.querySelectorAll("[data-ap]").forEach(b=>b.onclick=e=>{e.preventDefault();drawOne(b.dataset.ap)});if(ADD)addForm()}

/* ---------- add an applicant: portal access and the welcome email, automatically ---------- */
function addForm(){$("#apForm").innerHTML=`<div class="card"><h2 style="margin-top:0">Add an applicant</h2>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px 16px">
 <div><label for="ap_n1"><b>First caregiver's full name</b></label><input id="ap_n1" style="width:100%"></div>
 <div><label for="ap_e1"><b>Their email</b></label><input id="ap_e1" type="email" style="width:100%"></div>
 <div><label for="ap_n2"><b>Second caregiver (optional)</b></label><input id="ap_n2" style="width:100%"></div>
 <div><label for="ap_e2"><b>Their email (optional)</b></label><input id="ap_e2" type="email" style="width:100%"></div>
 <div><label for="ap_ph"><b>Phone</b></label><input id="ap_ph" type="tel" style="width:100%"></div>
 <div><label for="ap_co"><b>County</b></label><input id="ap_co" style="width:100%" placeholder="Ellis"></div>
 <div><label for="ap_in"><b>Interested in</b></label><select id="ap_in" style="width:100%"><option>Foster care</option><option>Foster care with a goal of adoption</option><option>Adoption only</option><option>Kinship care</option><option>Transfer from another agency</option></select></div>
 <div><label for="ap_src"><b>How they heard about us</b></label><input id="ap_src" style="width:100%" placeholder="Information meeting"></div>
 <div><label for="ap_gr"><b>Greeting for the welcome email</b></label><input id="ap_gr" style="width:100%" placeholder="Mr. and Mrs. Sullivan"><div class="small muted">Filled in as a suggestion when both last names match. Check it for same-sex couples, a parent and adult child, siblings, or anyone who prefers another title.</div></div>
 <div><label style="font-weight:normal"><input type="checkbox" id="ap_bt"> <b>Moving from Binti</b></label><div class="small muted">Their welcome email explains the move and that finished work carries over. After adding them, use "Done in Binti" on each finished item.</div></div>
 <div><label for="ap_st"><b>Date they started applying</b></label><input id="ap_st" type="date" style="width:100%"><div class="small muted">Leave blank for today. For a family moving from Binti, use their Binti start date. If that leaves them less than 90 days, they get a fresh 90 days from today.</div></div>
 </div>
 <p><label class="chk" style="display:inline-flex;gap:8px;margin-right:18px"><input type="checkbox" id="ap_kin"> Kinship family</label><label class="chk" style="display:inline-flex;gap:8px"><input type="checkbox" id="ap_ad"> Adoption motivated</label></p>
 <p class="small muted">Saving gives the family portal access as an applicant and sends the Benevolent House welcome email right away, with a button to their application. Mr. Orr is copied, and replies come to you and Ms. Mashburn.</p>
 <p class="small" id="ap_err" role="alert" style="color:var(--red)"></p><p><button class="btn" id="ap_save">Add and send welcome email</button> <button class="btn ghost" id="ap_x">Cancel</button></p></div>`;
 const guess=()=>{const g=$("#ap_gr");if(g.dataset.touched)return;const l1=($("#ap_n1").value.trim().split(/\s+/).slice(-1)[0]||""),l2=($("#ap_n2").value.trim().split(/\s+/).slice(-1)[0]||"");g.value=!l1?"":(!l2?"":l1===l2?`Mr. and Mrs. ${l1}`:"")};
 $("#ap_n1").oninput=guess;$("#ap_n2").oninput=guess;$("#ap_gr").oninput=()=>$("#ap_gr").dataset.touched=1;$("#ap_n1").focus();$("#ap_x").onclick=()=>{ADD=false;$("#apForm").innerHTML=""};
 $("#ap_save").onclick=async()=>{const er=$("#ap_err");er.textContent="";const v=id=>$(id).value.trim();const n1=v("#ap_n1"),e1=v("#ap_e1").toLowerCase(),n2=v("#ap_n2"),e2=v("#ap_e2").toLowerCase(),gr=v("#ap_gr");
  const okE=e=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
  if(n1.split(/\s+/).length<2){er.textContent="Enter the first caregiver's full name.";return}if(!okE(e1)){er.textContent="Enter a valid email for the first caregiver.";return}
  if(e2&&!okE(e2)){er.textContent="Check the second email.";return}if(e2&&!n2){er.textContent="Enter the second caregiver's name too.";return}if(gr.length<3){er.textContent="Enter how to address the family in the welcome email, for example Mr. and Mrs. Sullivan or Ms. Rowan.";return}
  if(LIST.some(a=>[a.email,a.email2].includes(e1)||(e2&&[a.email,a.email2].includes(e2)))){er.textContent="That email already has an application.";return}
  const ex=(typeof APPROVED!=="undefined"?APPROVED:[]).filter(a=>[e1,e2].includes(a.email));if(ex.some(a=>a.access!=="caregiver")){er.textContent="That email belongs to a staff account.";return}
  const ln=s=>s.trim().split(/\s+/).slice(-1)[0],fn=s=>s.trim().split(/\s+/)[0];
  const label=n2?(ln(n1)===ln(n2)?`${ln(n1)}, ${fn(n1)} and ${fn(n2)}`:`${ln(n1)} and ${ln(n2)}, ${fn(n1)} and ${fn(n2)}`):`${ln(n1)}, ${fn(n1)}`;
  const b=$("#ap_save");b.disabled=true;b.textContent="Saving…";
  try{const row={email:e1,email2:e2||null,name1:n1,name2:n2||null,home_label:label,phone:v("#ap_ph")||null,county:v("#ap_co")||null,interest:$("#ap_in").value,source:$("#ap_bt").checked?"Binti":(v("#ap_src")||null),kinship:$("#ap_kin").checked||$("#ap_in").value==="Kinship care",adoption_motivated:$("#ap_ad").checked||/adoption/i.test($("#ap_in").value),has_second:!!n2,greeting:gr};if(v("#ap_st")){row.timeline_start=v("#ap_st");const d=(x,n)=>{const t=new Date(x+"T12:00:00");t.setDate(t.getDate()+n);return t.toISOString().slice(0,10)};const today=new Date().toISOString().slice(0,10);if(d(row.timeline_start,180)<d(today,90))row.timeline_extended_to=d(today,90);if(d(row.timeline_start,80)<today)row.timeline_checkin_at=new Date().toISOString()}
   const{data:rec,error}=await c().from("applicants").insert(row).select().single();if(error)throw error;
   for(const [e,n] of [[e1,n1],[e2,n2]]){if(!e)continue;const has=ex.find(a=>a.email===e);
    const r=has?await c().from("approved_people").update({active:true,home_label:label,standing:"Applicant",kinship:row.kinship,adoption_motivated:row.adoption_motivated}).eq("email",e)
     :await c().from("approved_people").insert({email:e,full_name:n,home_label:label,caregiver_type:row.kinship?"Kinship Caregiver":/Adoption only/.test(row.interest)?"Adoptive Parent":"Foster and Adoptive Caregiver",access:"caregiver",active:true,standing:"Applicant",kinship:row.kinship,adoption_motivated:row.adoption_motivated});
    if(r.error)throw new Error("Saved, but portal sign-in for "+e+" was not turned on: "+r.error.message)}
   BHC.log("applicant_add",label);b.textContent="Sending welcome email…";
   const ses=await BHC.session();const res=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({mode:"welcome",id:rec.id,greeting:gr})});
   const j=await res.json().catch(()=>({}));if(!res.ok||!j.sent)toast("Added, but the welcome email did not send: "+(j.error||res.status)+". You can send it from their file.");else toast("Added. Their welcome email is on its way.");
   ADD=false;if(typeof loadApproved==="function")await loadApproved();await window.renderApplicants(rec.id)}catch(x){b.disabled=false;b.textContent="Add and send welcome email";er.textContent=x.message||String(x)}}}

/* ---------- one family ---------- */
function preSvc(a){const emails=[a.email,a.email2].filter(Boolean);const ppl=(typeof PEOPLE!=="undefined"?PEOPLE:[]).filter(p=>emails.includes((p.email||"").toLowerCase()));
 const pre=(window.CATALOG||[]).filter(cc=>cc.aud!=="staff"&&cc.aud!=="billing"&&/pre-service|before the home is verified|before verification|before caring for a child/i.test(cc.freq||""));
 return {ppl,pre,done:(p,code)=>(typeof COMPS!=="undefined"?COMPS:[]).find(x=>x.user_id===p.id&&x.course_code===code)}}
function drawOne(id){OPEN=id;const a=LIST.find(x=>x.id===id);if(!a){drawBoard();return}const A=ctxOf(a);const rows=ITEMS[id]||{};const fam=AP.familyItems(A);const s=stats(a);
 const pill=st=>({approved:'<span class="pill ok">Approved</span>',submitted:'<span class="pill" style="background:#FFF1C9;color:#6B4E00">Waiting for review</span>',returned:'<span class="pill" style="background:#FBE0E0;color:var(--red)">Returned</span>',draft:'<span class="pill" style="background:#EEF4F0;color:#3F6B52">Started</span>',signing:'<span class="pill" style="background:#EEF4F0;color:#3F6B52">Waiting for the second signature</span>',waiting:'<span class="pill" style="background:#FFF1C9;color:#6B4E00">Sent, waiting on replies</span>'}[st]||'<span class="pill" style="background:#F1E8DD;color:var(--brown)">Not yet</span>');
 const si=OPENST.indexOf(a.stage);const nextS=si>=0&&si<OPENST.length-1?OPENST[si+1]:(a.stage==="final"?"verified":null);
 const log=LOGS.filter(l=>l.applicant_id===id);const T=preSvc(a);
 const invRow=it=>{const st=invSt(a,it,A);const V=(INVS[id]||[]).filter(v=>v.kind===it.sub);const done=V.filter(v=>v.status==="completed").length;
  return `<tr><td><b>${esc(it.title)}</b><div class="small muted">${esc(AP.basisLabel(it))}${it.basisText?": "+esc(it.basisText):""}</div></td><td>${pill(st)}<div class="small muted">${done} of ${V.length} completed</div></td><td>${V.length?`<a href="#" data-inv="${it.key}">See each one</a>`:""}</td><td>${st==="approved"?"":`<button class="btn ghost sm" data-co="${it.key}">Done in Binti</button>`}</td></tr>`};
 const visRow=it=>{const v=(VISITS[id]||{})[it.visit];const st=!v?'<span class="pill" style="background:#F1E8DD;color:var(--brown)">Not yet</span>':v.status==="confirmed"?`<span class="pill ok">Scheduled</span><div class="small">${esc(whenL(v.confirmed_at))}</div>`:v.status==="family"?'<span class="pill" style="background:#FFF1C9;color:#6B4E00">Family offered times: your turn</span>':'<span class="pill" style="background:#EEF4F0;color:#3F6B52">Waiting for the family to pick</span>';
  return `<tr><td><b>${esc(it.title)}</b></td><td>${st}</td><td></td><td><button class="btn ghost sm" data-vis="${it.visit}">${v&&v.status==="family"?"Confirm or offer times":"Offer times"}</button></td></tr>`};
 const itemRow=it=>{if(it.kind==="invites")return invRow(it);if(it.kind==="visit")return visRow(it);const r=rows[it.key];const st=r?r.status:"todo";const na=r&&r.data&&r.data.not_applicable;
  return `<tr><td><b>${esc(it.title)}</b><div class="small muted">${esc(AP.basisLabel(it))}${it.basisText?": "+esc(it.basisText):""}</div>${r&&r.review_note&&st==="returned"?`<div class="small" style="color:var(--red)">You asked: ${esc(r.review_note)}</div>`:""}</td>
  <td>${pill(st)}${na?'<div class="small">Family says this does not apply</div>':""}${it.exp?(EXPS[id]||[]).filter(e=>e.item===it.key).map(e=>`<div class="small">${esc(e.label.replace(/^[^:]*: /,""))}: ${it.exp.plusYear?"good through":"expires"} ${fmt(e.expires_on+"T12:00:00")} <a href="#" data-xe="${e.id}">edit</a></div>`).join(""):""}${r&&r.submitted_at&&st!=="draft"?`<div class="small muted">${fmt(r.submitted_at)}</div>`:""}${r&&r.signers&&r.signers.length?`<div class="small muted">Signed by ${esc(r.signers.map(x=>x.name).join(", "))}</div>`:""}</td>
  <td>${(r&&r.files||[]).map((f,n)=>`<a href="#" data-apf="${esc(f)}">${it.kind==="upload"?"File "+(n+1):n?"Attachment "+n:"Signed PDF"}</a>`).join("<br>")}${r&&it.kind==="form"&&Object.keys(r.data||{}).length?`<br><a href="#" data-apv="${it.key}">Read answers</a>`:""}</td>
  <td style="white-space:nowrap">${st==="submitted"?`<button class="btn sm" data-ok="${it.key}">Approve</button> <button class="btn ghost sm" data-ret="${it.key}">Return</button>`:st==="approved"?`<button class="btn ghost sm" data-ret="${it.key}">Reopen</button>`:`<button class="btn ghost sm" data-co="${it.key}" title="Mark complete with work the family already finished in Binti">Done in Binti</button>`}${r&&r.data&&r.data.carried_over?'<div class="small muted">Carried over from Binti</div>':""}</td></tr>`};
 const leadRow=it=>{const r=rows[it.key];const st=r?r.status:"todo";return `<tr><td><b>${esc(it.title)}</b><div class="small muted">${esc(AP.basisLabel(it))}${it.basisText?": "+esc(it.basisText):""}</div>${r&&r.data?`<div class="small">${it.fields.filter(f=>f[2]!=="file"&&r.data[f[0]]).slice(0,4).map(f=>esc(f[1])+": "+esc(f[2]==="date"?fmt(r.data[f[0]]+"T12:00:00"):r.data[f[0]])).join(" · ")}</div>`:""}</td><td>${st==="approved"?'<span class="pill ok">Done</span>':st==="submitted"?'<span class="pill" style="background:#FFF1C9;color:#6B4E00">In progress</span>':'<span class="pill" style="background:#F1E8DD;color:var(--brown)">Not yet</span>'}</td><td>${(r&&r.files||[]).map((f,n)=>`<a href="#" data-apf="${esc(f)}">File ${n+1}</a>`).join("<br>")}</td><td><button class="btn ghost sm" data-lead="${it.key}">${r?"Update":"Record"}</button></td></tr>`};
 let h=nav("applicants")+`<p><a href="#" id="apBack">&larr; All applicants</a></p>
 <div class="card" style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start"><div style="flex:1;min-width:260px"><h1 style="margin:0">${esc(a.home_label)}</h1>
  <p class="small muted" style="margin:4px 0">${esc([a.email,a.email2].filter(Boolean).join(" · "))}${a.phone?" · "+esc(a.phone):""}${a.county?" · "+esc(a.county)+" County":""}</p>
  <p style="margin:6px 0"><b>${esc(AP.stageName(a.stage)||a.stage)}</b> since ${fmt(a.stage_since)} · last activity ${days(a.last_activity)===0?"today":days(a.last_activity)+" days ago"}${stalled(a)?` <span class="pill" style="background:#FBE0E0;color:var(--red)">Stalled</span>`:""}</p>
  <p class="small" style="margin:6px 0">${esc(a.interest||"")}${a.source?" · heard about us: "+esc(a.source):""} · welcome email ${a.welcome_sent_at?"sent "+fmt(a.welcome_sent_at):"<b>not sent</b> <a href='#' id='apResend'>send now</a>"}</p>
  <p style="margin:8px 0 0"><label class="chk" style="display:inline-flex;gap:6px;margin-right:14px"><input type="checkbox" id="apKin" ${a.kinship?"checked":""}> Kinship</label><label class="chk" style="display:inline-flex;gap:6px"><input type="checkbox" id="apAd" ${a.adoption_motivated?"checked":""}> Adoption motivated</label></p></div>
  <div style="min-width:240px"><div class="small muted">Forms and documents</div><div style="font-size:1.6rem;font-weight:700;color:var(--brown-dk)">${s.sent} of ${s.total}</div>
  <p style="display:flex;gap:8px;flex-wrap:wrap">${nextS?`<button class="btn" id="apNext">Move to ${esc(AP.stageName(nextS))}</button>`:""}<select id="apStage" aria-label="Set stage"><option value="">Other stage…</option>${OPENST.concat(["verified","withdrawn","denied"]).filter(x=>x!==a.stage).map(x=>`<option value="${x}">${esc(AP.stageName(x)||x[0].toUpperCase()+x.slice(1))}</option>`).join("")}</select></p>
  <p class="small" style="margin:4px 0">Target ${fmt(addD(a.timeline_start,90))} · closes ${fmt(a.timeline_extended_to?a.timeline_extended_to+"T12:00:00":addD(a.timeline_start,180))}${a.timeline_extended_to?" (extended)":""} <a href="#" id="apExt">Give more time</a></p>
  <p><a class="btn ghost sm" href="/apply/?as=${a.id}" target="_blank" rel="noopener">See what the family sees</a></p></div></div>`;
 if(nextS){const cur=AP.ITEMS.filter(i=>i.stage===a.stage&&(!i.when||i.when(A)));const open=cur.filter(i=>!rows[i.key]||rows[i.key].status!=="approved");
  h+=open.length?`<div class="small muted" style="margin:-6px 0 10px">Still open in this stage: ${open.map(i=>esc(i.title)).join(", ")}.</div>`:(cur.length?`<div class="card" style="background:#E3F3E9;border-color:#BFDCC9"><b>Everything in ${esc(AP.stageName(a.stage))} is approved.</b> This family is ready to move to ${esc(AP.stageName(nextS))}.</div>`:"")}
 h+=finishCard(a);
 STAGES_UI(a).forEach(([sk,st])=>{const L=AP.ITEMS.filter(i=>i.stage===sk&&(!i.when||i.when(A)));if(!L.length&&sk!=="training")return;
  h+=`<h2>${esc(st)}</h2>`;
  if(sk==="training")h+=`<div class="card"><b>Pre-service trainings</b>${T.ppl.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Training</th>${T.ppl.map(p=>`<th>${esc(p.full_name||p.email)}</th>`).join("")}</tr></thead><tbody>${T.pre.map(cc=>`<tr><td>${esc(cc.title)}</td>${T.ppl.map(p=>{const d=T.done(p,cc.code);return `<td>${d?"&#10003; "+fmt(d.completed_at):'<span class="muted">Not yet</span>'}</td>`}).join("")}</tr>`).join("")}</tbody></table></div>`:`<p class="small muted">Neither caregiver has signed in to the portal yet, so no trainings show here.</p>`}</div>`;
  h+=`<div class="tscroll"><table class="hometable"><thead><tr><th>Item</th><th>Status</th><th>Files</th><th></th></tr></thead><tbody>${L.map(i=>i.kind==="lead"?leadRow(i):itemRow(i)).join("")}</tbody></table></div>`});
 h+=`<h2>Notes</h2><div class="card"><textarea id="apNotes" rows="3" style="width:100%" placeholder="Notes about this family (staff only)">${esc(a.notes||"")}</textarea><p><button class="btn sm" id="apNoteSave">Save notes</button></p></div>
 <h2>History</h2><div class="card">${log.length?`<ul style="margin:0;padding-left:18px">${log.map(l=>`<li>${fmt(l.at)}: ${esc(AP.stageName(l.from_stage)||l.from_stage||"")} &rarr; <b>${esc(AP.stageName(l.to_stage)||l.to_stage)}</b>${l.note?" ("+esc(l.note)+")":""}</li>`).join("")}<li>${fmt(a.created_at)}: added</li></ul>`:`<p class="small muted">Added ${fmt(a.created_at)}.</p>`}</div><div id="apPanel"></div>`;
 $("#view").innerHTML=h;wireNav();window.scrollTo(0,0);
 $("#apBack").onclick=e=>{e.preventDefault();drawBoard()};
 document.querySelectorAll("[data-apf]").forEach(x=>x.onclick=async e=>{e.preventDefault();const{data,error}=await c().storage.from("applicants").createSignedUrl(x.dataset.apf,600);if(error){toast("Could not open the file");return}BHC.log("applicant_file",a.home_label);window.open(data.signedUrl,"_blank","noopener")});
 document.querySelectorAll("[data-ok]").forEach(x=>x.onclick=async()=>{const{error}=await c().rpc("ap_review",{p_id:id,p_item:x.dataset.ok,p_ok:true,p_note:null});if(error){toast(error.message);return}toast("Approved");await window.renderApplicants(id)});
 document.querySelectorAll("[data-ret]").forEach(x=>x.onclick=async()=>{const n=prompt("What does the family need to change? They will see this note.");if(n===null)return;if(n.trim().length<4){toast("Say what needs to change.");return}const{error}=await c().rpc("ap_review",{p_id:id,p_item:x.dataset.ret,p_ok:false,p_note:n.trim()});if(error){toast(error.message);return}
  let mailed=false;try{const it=AP.ITEMS.find(i=>i.key===x.dataset.ret)||{};const ses=await BHC.session();const res=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({mode:"returned",id,item:x.dataset.ret,title:it.title||x.dataset.ret,note:n.trim()})});mailed=res.ok}catch(e){}
  toast(mailed?"Returned to the family, and they were emailed":"Returned to the family (the email did not send)");await window.renderApplicants(id)});
 document.querySelectorAll("[data-co]").forEach(x=>x.onclick=()=>carryForm(a,x.dataset.co));
 document.querySelectorAll("[data-hs]").forEach(x=>x.onclick=async()=>{const{error}=await c().rpc("ap_homestudy",{p_id:id,p_status:x.dataset.hs||null});if(error){toast(error.message);return}toast("Home study status saved. The family sees it now.");await window.renderApplicants(id)});
 const vc=$("#apCert");if(vc)vc.onclick=()=>{const m=merged(a);const names=[a.name1,a.name2].filter(Boolean);
  const addr=[m.hhStreet,m.hhCity?m.hhCity+", Texas"+(m.hhZip?" "+m.hhZip:""):""].filter(Boolean).join(", ");
  window.renderVCerts({home_label:a.home_label,applicant_id:a.id,family_name:names.length===2&&names[0].split(" ").pop()===names[1].split(" ").pop()?names[0].split(" ").slice(0,-1).join(" ")+" and "+names[1]:names.join(" and "),address:addr,home_type:a.adoption_motivated?"FOSTER AND ADOPTIVE FAMILY HOME":"FOSTER FAMILY HOME",verification_dates:"Initial verification "+new Date().toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"})})};
 document.querySelectorAll("[data-xe]").forEach(x=>x.onclick=e=>{e.preventDefault();const r=(EXPS[id]||[]).find(z=>z.id===+x.dataset.xe);window.editExpiration&&window.editExpiration(+x.dataset.xe,r,"#apPanel",()=>window.renderApplicants(id))});
 document.querySelectorAll("[data-vis]").forEach(x=>x.onclick=()=>visitForm(a,x.dataset.vis));
 document.querySelectorAll("[data-inv]").forEach(x=>x.onclick=e=>{e.preventDefault();showInvites(a,x.dataset.inv)});
 document.querySelectorAll("[data-apv]").forEach(x=>x.onclick=e=>{e.preventDefault();showAnswers(a,A,x.dataset.apv)});
 document.querySelectorAll("[data-lead]").forEach(x=>x.onclick=()=>leadForm(a,x.dataset.lead));
 const setStage=async(to)=>{let note=null;if(["withdrawn","denied"].includes(to)){note=prompt("Reason (kept in the family's history):");if(note===null)return;if(note.trim().length<4){toast("Give the reason.");return}}
  else if(!confirm(`Move ${a.home_label} to ${AP.stageName(to)||to}?`))return;
  const{error}=await c().rpc("ap_set_stage",{p_id:id,p_stage:to,p_note:note});if(error){toast(error.message);return}BHC.log("applicant_stage",a.home_label+": "+to);toast("Moved to "+(AP.stageName(to)||to));if(typeof loadApproved==="function")await loadApproved();await window.renderApplicants(id)};
 $("#apNext")&&($("#apNext").onclick=()=>setStage(nextS));$("#apStage").onchange=e=>{if(e.target.value)setStage(e.target.value)};
 $("#apExt")&&($("#apExt").onclick=async e=>{e.preventDefault();const n=prompt("Why does this family need more time? (kept in their history)");if(n===null)return;const d=prompt("How many more days? (7 to 90)","30");if(d===null)return;const{data,error}=await c().rpc("ap_extend",{p_id:id,p_days:parseInt(d,10)||30,p_note:n.trim()});if(error){toast(error.message);return}toast("Extended to "+fmt(data+"T12:00:00"));await window.renderApplicants(id)});
 $("#apNoteSave").onclick=async()=>{const{error}=await c().from("applicants").update({notes:$("#apNotes").value.slice(0,2000),updated_at:new Date().toISOString()}).eq("id",id);toast(error?error.message:"Saved")};
 const flag=async(k,v)=>{const{error}=await c().from("applicants").update({[k]:v}).eq("id",id);if(error){toast(error.message);return}await c().from("approved_people").update({[k]:v}).in("email",[a.email,a.email2].filter(Boolean));a[k]=v;toast("Saved")};
 $("#apKin").onchange=e=>flag("kinship",e.target.checked);$("#apAd").onchange=e=>flag("adoption_motivated",e.target.checked);
 $("#apResend")&&($("#apResend").onclick=async e=>{e.preventDefault();const g=prompt("How should the welcome email greet the family? For example: Mr. and Mrs. Sullivan");if(!g)return;const ses=await BHC.session();const res=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({mode:"welcome",id,greeting:g.trim()})});const j=await res.json().catch(()=>({}));toast(res.ok&&j.sent?"Sent":"Not sent: "+(j.error||res.status));await window.renderApplicants(id)})}
function STAGES_UI(a){return AP.STAGES.slice(1,6).map(s=>[s[0],s[1]])}

function showAnswers(a,A,key){const it=AP.ITEMS.find(i=>i.key===key);const r=(ITEMS[a.id]||{})[key];if(!it||!r)return;const o=r.data||{};
 const val=(f,v)=>{if(v==null||v===""||(Array.isArray(v)&&!v.length))return null;if(f[2]==="list")return v.map(rw=>f[5].cols.map(([ck,cl])=>rw[ck]?esc(cl)+": "+esc(rw[ck]):"").filter(Boolean).join("; ")).join("<br>");if(Array.isArray(v))return esc(v.join(", "));return esc(String(v)).replace(/\n/g,"<br>")};
 const ppl=sec=>sec.who==="cg"?A.names.map((n,i)=>({P:"cg"+(i+1),t:n})):sec.who==="hm"?A.hm.map((m,i)=>({P:"hm"+(i+1),t:m.name})):[{P:"",t:""}];
 let h=`<div class="card" id="apAns"><h2 style="margin-top:0">${esc(it.title)}: answers</h2><p class="small muted">Private numbers are only in the signed PDF.</p>`;
 (it.sections||[]).forEach(sec=>ppl(sec).forEach(pp=>{const rows=sec.f.filter(f=>f[2]!=="file").map(f=>{const k=sec.who==="hh"?f[0]:pp.P+f[0];if(AP.PRIVATE_FIELD(k))return null;const v=val(f,o[k]);return v?`<tr><th style="width:38%;text-align:left;vertical-align:top;font-weight:600;color:var(--muted)">${esc(f[1])}</th><td>${v}</td></tr>`:null}).filter(Boolean);
  if(rows.length)h+=`<h3>${esc(sec.t||"")}${pp.t&&sec.who!=="hh"?": "+esc(pp.t):""}</h3><table class="hometable">${rows.join("")}</table>`}));
 $("#apPanel").innerHTML=h+`</div>`;$("#apAns").scrollIntoView({behavior:"smooth"});BHC.log("applicant_answers",a.home_label+": "+key)}

/* references and questionnaires sent by link: status and confidential answers (staff only) */
function qDef(kind){return window.APQ&&APQ[kind]}
function answersHtml(v){const Q=qDef(v.kind);const o=v.data||{};if(!Q)return "";const secs=Q.sections({});
 const val=(f,x)=>{if(x==null||x===""||(Array.isArray(x)&&!x.length))return null;if(f[2]==="date")return esc(fmt(x+"T12:00:00"));return esc(Array.isArray(x)?x.join(", "):String(x)).replace(/\n/g,"<br>")};
 let h="";secs.forEach(sec=>{const rows=sec.f.map(f=>{const x=val(f,o[f[0]]);return x?`<tr><th style="width:40%;text-align:left;vertical-align:top;font-weight:600;color:#6B5F58;padding:6px 8px">${esc(f[1])}</th><td style="padding:6px 8px">${x}</td></tr>`:null}).filter(Boolean);
  if(rows.length)h+=`<h3 style="color:#5E3920;margin:16px 0 4px">${esc(sec.t)}</h3><table style="width:100%;border-collapse:collapse">${rows.join("")}</table>`});
 h+=`<p style="margin-top:14px"><b>${v.mode==="together"?"Filled out by":"Signed by"}:</b> ${esc(o.signed_name||"")}${o.signed_at?" on "+esc(new Date(o.signed_at).toLocaleString("en-US",{timeZone:"America/Chicago",dateStyle:"long",timeStyle:"short"}))+" Central Time":""}</p>${o.signature&&/^data:image\/png;base64,/.test(o.signature)?`<img src="${o.signature}" alt="Signature" style="max-height:60px">`:""}`;return h}
function printInvite(a,v){const Q=qDef(v.kind);const w=window.open("","_blank");if(!w){toast("Allow pop-ups to print");return}
 w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(Q.title+" - "+v.name+" - "+a.home_label)}</title><meta name="author" content="Benevolent House"><style>body{font-family:Arial,Helvetica,sans-serif;color:#2B2320;max-width:760px;margin:30px auto;padding:0 20px;font-size:14px}th,td{border-bottom:1px solid #EEE6DA}@media print{button{display:none}}</style></head><body>
 <div style="display:flex;gap:12px;align-items:center;border-bottom:3px solid #C9A227;padding-bottom:10px"><img src="${location.origin}/bh-logo.png" style="height:48px"><div><b style="font-size:20px;color:#7A4A28">Benevolent House</b><div style="font-size:12px;color:#6B5F58">PO Box 2518, Red Oak, TX 75154 | (214) 774-4871</div></div></div>
 <h1 style="color:#5E3920;font-size:20px">${esc(Q.title)}: ${esc(v.name)}</h1><p style="color:#6B5F58">For ${esc(a.home_label)} | ${esc([v.relation,v.related?(v.related==="family"?"Family reference":"Community reference"):"",v.email].filter(Boolean).join(" | "))}</p>${answersHtml(v)}
 <p style="font-size:12px;color:#6B5F58;margin-top:24px">Confidential. Completed through the Benevolent House family portal${v.completed_at?" on "+esc(fmt(v.completed_at)):""}.</p><button onclick="print()">Print or save as PDF</button></body></html>`);w.document.close()}
function showInvites(a,key){const it=AP.ITEMS.find(i=>i.key===key);const V=(INVS[a.id]||[]).filter(v=>v.kind===it.sub);
 const st=v=>v.status==="completed"?`Completed ${fmt(v.completed_at)}${v.mode==="together"?" (filled out with the family)":""}`:v.status==="opened"?`Opened ${fmt(v.opened_at)}, not finished`:v.status==="sent"?`Sent ${fmt(v.sent_at)}${v.send_count>1?" ("+v.send_count+" times)":""}${v.reminded_at?", reminder "+fmt(v.reminded_at):""}`:"Not sent";
 let h=`<div class="card" id="apInv"><h2 style="margin-top:0">${esc(it.title)}</h2><p class="small muted">Confidential: the family sees only who was asked and whether they finished, never the answers.</p>`;
 V.forEach(v=>{h+=`<div style="border-top:1px solid #EEE6DA;padding:10px 0"><b>${esc(v.name)}</b> <span class="small muted">${esc([v.related?(v.related==="family"?"Family":"Community"):"",v.relation,v.years?"known "+v.years:"",v.email,v.phone].filter(Boolean).join(" · "))}</span><div class="small">${esc(st(v))}</div>
  ${v.status==="completed"?`<p><a href="#" data-ans="${v.id}">Read answers</a> · <a href="#" data-prt="${v.id}">Printable copy</a></p><div id="ans_${v.id}" hidden>${answersHtml(v)}</div>`:v.mode==="link"?`<p><a href="#" data-rs="${v.id}">Resend the link</a></p>`:""}</div>`});
 $("#apPanel").innerHTML=h+`</div>`;$("#apInv").scrollIntoView({behavior:"smooth"});
 document.querySelectorAll("[data-ans]").forEach(x=>x.onclick=e=>{e.preventDefault();const d=$("#ans_"+x.dataset.ans);d.hidden=!d.hidden;if(!d.hidden)BHC.log("applicant_answers",a.home_label+": "+it.sub)});
 document.querySelectorAll("[data-prt]").forEach(x=>x.onclick=e=>{e.preventDefault();printInvite(a,V.find(v=>v.id===x.dataset.prt))});
 document.querySelectorAll("[data-rs]").forEach(x=>x.onclick=async e=>{e.preventDefault();const ses=await BHC.session();const res=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({mode:"invite",id:x.dataset.rs})});const j=await res.json().catch(()=>({}));toast(res.ok&&j.sent?"Sent":"Not sent: "+(j.error||res.status))})}

const ordN=d=>{const n=d.getDate(),s=["th","st","nd","rd"],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0])};
const whenL=iso=>{if(!iso)return "";const d=new Date(iso);return d.toLocaleDateString("en-US",{weekday:"long"})+", "+d.toLocaleDateString("en-US",{month:"long"})+" "+ordN(d)+" at "+d.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})};
function visitForm(a,kind){const v=(VISITS[a.id]||{})[kind];const what=kind==="final"?"final walk-through":"initial walk-through";
 let h=`<div class="card" id="apVis"><h2 style="margin-top:0">${a.home_label}: ${what}</h2>`;
 if(v&&v.status==="confirmed")h+=`<p><b>Scheduled for ${esc(whenL(v.confirmed_at))}.</b> To change it, offer new times below.</p>`;
 if(v&&v.status==="family")h+=`<p><b>The family offered these times.</b> Pick one to confirm it:</p><div>${(v.options||[]).map((o,i)=>`<label class="chk" style="display:flex;gap:8px;margin:6px 0"><input type="radio" name="vpick" value="${esc(o)}" ${i?"":"checked"}> ${esc(whenL(o))}</label>`).join("")}</div>${v.note?`<p class="small">Family's note: ${esc(v.note)}</p>`:""}<p><button class="btn" id="vConfirm">Confirm this time</button></p>`;
 if(v&&v.status==="staff")h+=`<p>You offered: ${(v.options||[]).map(o=>esc(whenL(o))).join("; ")}. Waiting for the family to pick.</p>`;
 h+=`<h3>${v&&v.status==="family"?"None of these work? Offer other times":"Offer times"}</h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">${[0,1,2].map(i=>`<div><label for="vo${i}"><b>Option ${i+1}</b>${i?" (optional)":""}</label><input type="datetime-local" id="vo${i}" step="900" style="width:100%"></div>`).join("")}</div>
 <p><label for="vnote"><b>Note to the family (optional)</b></label><textarea id="vnote" rows="2" style="width:100%"></textarea></p><p class="small" id="verr" style="color:var(--red)"></p><p><button class="btn ghost" id="vOffer">Send these times to the family</button></p>`;
 $("#apPanel").innerHTML=h+`</div>`;$("#apVis").scrollIntoView({behavior:"smooth"});
 const mail=async()=>{try{const ses=await BHC.session();await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({mode:"visit",kind,id:a.id})})}catch(e){}};
 $("#vConfirm")&&($("#vConfirm").onclick=async()=>{const pk=document.querySelector('input[name="vpick"]:checked');const{error}=await c().rpc("ap_visit",{p_applicant:a.id,p_kind:kind,p_options:null,p_pick:pk.value,p_note:$("#vnote").value.trim()||null});if(error)return toast(error.message);await mail();toast("Confirmed, and the family was emailed");await window.renderApplicants(a.id)});
 $("#vOffer").onclick=async()=>{const o=[0,1,2].map(i=>$("#vo"+i).value).filter(Boolean).map(x=>new Date(x));if(!o.length)return $("#verr").textContent="Choose at least one day and time.";
  const{error}=await c().rpc("ap_visit",{p_applicant:a.id,p_kind:kind,p_options:o.map(d=>d.toISOString()),p_pick:null,p_note:$("#vnote").value.trim()||null});if(error)return $("#verr").textContent=error.message;await mail();toast("Sent to the family");await window.renderApplicants(a.id)}}

/* Dec 18, 2026: the finish line, the home study status the family sees, and the verification certificate */
function finishCard(a){const L=d=>fmt(String(d).length<=10?d+"T12:00:00":d);
 const fin=a.paused_until?`<span class="pill" style="background:#FFF1C9;color:#6B4E00">Paused until ${L(a.paused_until)}</span>${a.finish_note?" "+esc(a.finish_note):""}`
  :a.finished_at?`<span class="pill" style="background:#DDEFE3;color:var(--green-dk)">Complete ${L(a.finished_at)}</span>${a.finish_choice==="not_until"&&a.finish_date?" Not ready for a child until "+L(a.finish_date)+".":""}${a.finish_note?" Note: "+esc(a.finish_note):""}`
  :a.finish_choice==="change"?`<span class="pill" style="background:#FBE0E0;color:var(--red)">Reported a change</span> ${esc(a.finish_note||"")}`:`<span class="muted">Not yet. The family sees the "We are complete" button once every item is in.</span>`;
 const HS=[["writing","Being written"],["review","Final review"],["approved","Approved"]];
 return `<div class="card"><div style="display:flex;gap:18px;flex-wrap:wrap"><div style="flex:1;min-width:260px"><b>Family says they are complete</b><p style="margin:6px 0">${fin}</p></div>
  <div style="flex:1;min-width:260px"><b>Home study</b> <span class="small muted">(the family sees this)</span><p style="margin:6px 0;display:flex;gap:6px;flex-wrap:wrap">${HS.map(([k,t])=>`<button class="btn sm ${a.homestudy_status===k?"":"ghost"}" data-hs="${k}">${t}</button>`).join("")}</p></div>
  <div style="min-width:200px"><b>Verification certificate</b><p style="margin:6px 0"><button class="btn ghost sm" id="apCert">Issue certificate</button></p></div></div></div>`}

function carryForm(a,key){const it=AP.ITEMS.find(i=>i.key===key);
 $("#apPanel").innerHTML=`<div class="card" id="apCo"><h2 style="margin-top:0">${esc(it.title)}: done in Binti</h2><p>Use this when ${esc(a.home_label)} already finished this item in Binti. It shows as approved for the family, so they do not do it again. Attach the copy from Binti if you have it.</p>
 ${it.exp?`<div id="co_exp"><p style="margin-bottom:4px"><b>${esc(it.exp.plusYear?"Test dates":"Expiration dates")}</b> <span class="small muted">(required, so renewal reminders work)</span></p>${[0,1,2].map(i=>`<div style="display:flex;gap:8px;flex-wrap:wrap;margin:4px 0"><input class="co_l" placeholder="${esc(it.exp.per)}" style="flex:2;min-width:200px"><input type="date" class="co_d" style="flex:1;min-width:150px"></div>`).join("")}</div>`:""}
 <p><label for="co_f"><b>The copy from Binti (optional)</b></label><br><input type="file" id="co_f" multiple accept="application/pdf,image/jpeg,image/png"></p><p><label for="co_n"><b>Note (optional)</b></label><input id="co_n" style="width:100%" placeholder="For example: CPR card on file in Binti, expires 6/2027"></p>
 <p class="small" id="co_err" style="color:var(--red)"></p><p><button class="btn" id="co_save">Mark done</button> <button class="btn ghost" id="co_x">Cancel</button></p></div>`;$("#apCo").scrollIntoView({behavior:"smooth"});$("#co_x").onclick=()=>$("#apPanel").innerHTML="";
 $("#co_save").onclick=async()=>{const b=$("#co_save");b.disabled=true;try{const paths=[];for(const f of $("#co_f").files){if(f.size>15*1024*1024)throw new Error(f.name+" is larger than 15 MB");const ext=(f.name.split(".").pop()||"pdf").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,5);const p=`staff/${a.id}/${key}-binti-${Date.now()}-${paths.length+1}.${ext}`;const{error}=await c().storage.from("applicants").upload(p,f,{contentType:f.type||"application/pdf"});if(error)throw error;paths.push(p)}
  let ex=[];if(it.exp){ex=[...document.querySelectorAll("#co_exp > div")].map(r=>({label:r.querySelector(".co_l").value.trim(),d:r.querySelector(".co_d").value})).filter(x=>x.label||x.d);if(!ex.length||ex.some(x=>!x.label||!x.d))throw new Error("Add each "+it.exp.per.toLowerCase()+" with its date.");
   ex=ex.map(x=>{let d=x.d;if(it.exp.plusYear){const t=new Date(d+"T12:00:00");t.setFullYear(t.getFullYear()+1);d=t.toISOString().slice(0,10)}return {label:(it.exp.label||it.title)+": "+x.label,expires:d}})}
  const{error}=await c().rpc("ap_carry_over",{p_id:a.id,p_item:key,p_files:paths,p_note:$("#co_n").value.trim()||null});if(error)throw error;
  if(ex.length){const r2=await c().rpc("ap_carry_exp",{p_id:a.id,p_item:key,p_rows:ex});if(r2.error)throw r2.error}BHC.log("applicant_carry_over",a.home_label+": "+key);toast("Marked done");await window.renderApplicants(a.id)}catch(x){b.disabled=false;$("#co_err").textContent=x.message||String(x)}}}

function leadForm(a,key){const it=AP.ITEMS.find(i=>i.key===key);const r=(ITEMS[a.id]||{})[key];const d=(r&&r.data)||{};
 const fld=([k,l,t,req,opts])=>{const lab=`<label for="lf_${k}"><b>${esc(l)}</b>${req?" *":""}</label>`;const v=d[k]==null?"":d[k];
  if(t==="select")return `<div>${lab}<select id="lf_${k}" style="width:100%"><option value="">Choose…</option>${opts.map(o=>`<option ${o===v?"selected":""}>${esc(o)}</option>`).join("")}</select></div>`;
  if(t==="textarea")return `<div style="grid-column:1/-1">${lab}<textarea id="lf_${k}" rows="3" style="width:100%">${esc(v)}</textarea></div>`;
  if(t==="file")return `<div style="grid-column:1/-1">${lab}<input type="file" id="lf_${k}" multiple accept="application/pdf,image/jpeg,image/png"></div>`;
  return `<div>${lab}<input type="${t==="date"?"date":"text"}" id="lf_${k}" value="${esc(v)}" style="width:100%"></div>`};
 $("#apPanel").innerHTML=`<div class="card" id="apLead"><h2 style="margin-top:0">${esc(it.title)}</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px 16px">${it.fields.map(fld).join("")}</div>
 <p class="small" id="lf_err" style="color:var(--red)"></p><p><button class="btn" id="lf_done">Save as done</button> <button class="btn ghost" id="lf_prog">Save as in progress</button></p></div>`;$("#apLead").scrollIntoView({behavior:"smooth"});
 const save=async done=>{const out={},miss=[];it.fields.forEach(([k,l,t,req])=>{if(t==="file")return;const v=$("#lf_"+k).value.trim();out[k]=v;if(req&&!v&&done)miss.push(l)});if(miss.length){$("#lf_err").textContent="Please complete: "+miss.join(", ");return}
  const paths=[];try{for(const [k,,t] of it.fields){if(t!=="file")continue;for(const f of $("#lf_"+k).files){if(f.size>15*1024*1024)throw new Error(f.name+" is larger than 15 MB");const ext=(f.name.split(".").pop()||"pdf").toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,5);const p=`staff/${a.id}/${key}-${Date.now()}-${paths.length+1}.${ext}`;const{error}=await c().storage.from("applicants").upload(p,f,{contentType:f.type||"application/octet-stream"});if(error)throw error;paths.push(p)}}
   const{error}=await c().rpc("ap_lead_record",{p_id:a.id,p_item:key,p_data:out,p_files:paths,p_done:done});if(error)throw error;BHC.log("applicant_step",a.home_label+": "+key);toast("Saved");
   if(key==="lead_verify"&&done&&a.stage!=="verified"&&confirm("Mark this home Verified now? Their portal standing becomes Active."))await c().rpc("ap_set_stage",{p_id:a.id,p_stage:"verified",p_note:"Verified "+(out.date||"")});
   await window.renderApplicants(a.id)}catch(x){$("#lf_err").textContent=x.message||String(x)}};
 $("#lf_done").onclick=()=>save(true);$("#lf_prog").onclick=()=>save(false)}
})();
