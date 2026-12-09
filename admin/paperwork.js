/* Staff Dashboard: Paperwork. Closing a home, a transfer, a discharge, a new placement or an addendum opens the
   document it requires, with its due dates. Staff answer plain questions, leadership approves, and the finished
   document prints from here. Rules: 26 TAC 749.937 and 749.4513 (closing and transfer summaries), 749.1251 and
   749.1251(d) deadline and 749.1253 content (discharge), 749.933 (report to Child Care Regulation), 749.1203 and 749.1205 (admission), 749.905 and 749.1101 (addenda). */
(function(){
const KIND={closing:"Closing summary",transfer:"Transfer summary",discharge:"Discharge summary",plan72:"72-hour plan",admission:"Admission assessment",addendum:"Home study addendum"};
const EVENT={closing:"Home closed",transfer:"Transfer request received",discharge:"Child discharged",plan72:"Child placed",admission:"Child placed",addendum:"Date of the change"};
const WRITTEN=["plan72","admission","addendum"],LEVELS=/^\s*(basic|moderate|specialized|intense|tier\s*\d|t3c.*)\s*$/i;
const RUN=d=>d.type==="Child ran away and was discharged",STAY=d=>/current caregivers/.test(d.dest||""),ADULT=d=>/^Independent living/.test(d.dest||"");
const ALWAYS=["Someone moved in","Someone moved out","Marriage, divorce or separation","Birth or adoption","Death in the household","New address","Number of children","Ages or sex of children","Types of service or service level","Return to active from inactive"];
const sigKey=n=>{const a=String(n||"").toLowerCase().split(/\s+/).filter(Boolean);return a.length?SFILE[a[0]+" "+a[a.length-1]]:""};   /* written from the answers, then attached */
const SFILE={"tanya orr":"sig_torr","christopher orr":"sig_corr","haddie mashburn":"sig_haddie"};
const STITLE={sig_torr:["Tanya J. Orr, LCPAA","Chief Executive Director"],sig_corr:["Christopher R. Orr, LCPAA","Chief Operating Officer"],sig_haddie:["Haddie Mashburn, LCPAA","Case Manager Supervisor"]};
const WFN="https://vlnkonohruekslfoazzx.supabase.co/functions/v1/paperwork-writer";let NOTICES=false;let FILES=[];const READ=new Set();let ROWS=[],PLS=[],FAM=[],RECS=[],tab="open",dirty=false,flush=null,seq=0;
const c=()=>BHC.client();
const ymd=()=>new Date().toLocaleDateString("en-CA",{timeZone:"America/Chicago"});
const D=s=>s?new Date(String(s).slice(0,10)+"T12:00:00"):null;
const fmt=s=>s?D(s).toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}):"";
const fmtS=s=>s?D(s).toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"}):"";
const stampDay=t=>t?new Date(t).toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"America/Chicago"}):"";
const stamp=t=>t?new Date(t).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Chicago"}):"";
const days=(a,b)=>Math.round((D(b)-D(a))/864e5);
const ageOn=(dob,on)=>{if(!dob||!on)return"";const b=D(dob),o=D(on);let m=(o.getFullYear()-b.getFullYear())*12+o.getMonth()-b.getMonth();if(o.getDate()<b.getDate())m--;return m<1?"under 1 month":m<24?m+(m===1?" month":" months"):Math.floor(m/12)+" years"};
const flip=n=>{n=String(n||"");if(!n.includes(","))return n;const[l,f]=[n.slice(0,n.indexOf(",")).trim(),n.slice(n.indexOf(",")+1).trim()];const P=f.split(" & ");if(P.length===2)return P[1].trim().includes(" ")?`${P[0]} ${l} and ${P[1]}`:`${P[0]} and ${P[1]} ${l}`;return f+" "+l};
const first=n=>flip(n).split(" ")[0];
/* state deadlines, 26 TAC Chapter 749, August 2026 edition. Documents with no state number of days say so. */
const STD="https://www.hhs.texas.gov/sites/default/files/documents/doing-business-with-hhs/provider-portal/protective-services/ccl/min-standards/chapter-749-cpa.pdf";
const RULES=[["Report a home closing, or a change in verification or inactive status, to Child Care Regulation","Within 2 business days","749.933(a)","749.4511(a)"],["Closing summary","By the 20th day after the home closes","749.937(d)(4)","749.4513(d)(3)"],["Transfer summary (home moving to another agency)","By the 10th day after the written request is received, then sent immediately","749.937(c)(2)","749.4513(c)(2)"],["Discharge or transfer summary to the next caregiver or placement","Within 15 days after the child leaves","749.1251(d)",""],["Telling a child about a move, when the team decides the child should know ahead","At least 4 days before","749.1251(a)(3)",""],["Getting the child's initial information, if available","Before the child is admitted","749.1203(a)","749.4445"],["Initial admission information to the caregivers","Within 24 hours after admission (our own deadline in a kinship home)","749.1203(b)",""],["Admission assessment","Within 15 days after admission. Kinship: 40 days after admission, or after verification when the child already lived there","749.1205(a)","749.4449(b)"],["Sharing the finished admission assessment with caregivers and providers","Within 5 days after it is completed (kinship: shared, no number of days)","749.1205(c)","749.4449(e)"],["72-hour plan","Benevolent House deadline: 3 days after placement","",""],["Placement information from the case manager","Benevolent House deadline: the next day","",""],["Information for every other document","Benevolent House deadline: 3 business days","",""],["Home study addendum","Benevolent House goal: 15 days after the change. The standards require one any time there is a major life change but give no number of days.","749.901(b)","749.4503(b)"],["Inspecting the new residence after a family moves","Within 30 days after the move","749.925(c)","749.4515(a)"]];
const kinHome=w=>{const p=plOf(w);return p?!!p.kinship_home:PLS.some(x=>x.home_label===w.home_label&&x.kinship_home)};
const ruleOf=w=>{const k=kinHome(w),r={closing:["20 days","749.937(d)(4)","749.4513(d)(3)"],transfer:["10 days","749.937(c)(2)","749.4513(c)(2)"],discharge:["15 days","749.1251(d)"],admission:[k?"40 days":"15 days","749.1205(a)","749.4449(b)"]}[w.kind];return r?[r[0],k&&r[2]||r[1]]:null};
const std=n=>`<a href="${STD}#search=${encodeURIComponent(n.split("(")[0])}" target="_blank" rel="noopener">26 TAC \u00a7${esc(n)}</a>`;
/* a written document the case manager has not read yet */
const unread=w=>w.status==="submitted"&&!!w.doc&&!w.uploaded&&!w.confirmed_at;
const plOf=w=>PLS.find(p=>p.id===w.placement_id);
const subject=w=>w.placement_id?flip((plOf(w)||{}).child_name||"Child"):flip(w.home_label);
const spanWords=(a,b)=>{if(!a||!b)return"";const x=D(a),y=D(b);let m=(y.getFullYear()-x.getFullYear())*12+y.getMonth()-x.getMonth();if(y.getDate()<x.getDate())m--;if(m<1){const d=days(a,b);return d+(d===1?" day":" days")}const Y=Math.floor(m/12);m%=12;return[Y?Y+(Y===1?" year":" years"):"",m?m+(m===1?" month":" months"):""].filter(Boolean).join(" and ")};
const DONE=w=>["approved","on_file","cancelled"].includes(w.status);

/* ---------- what is due, in one place ---------- */
function state(w){const t=ymd();const out=[];
 if(w.flag_at){const o={k:"flag",t:"Marked as a mistake, leadership decides",due:w.final_due};o.late=!!(o.due&&o.due<t);o.today=o.due===t;return[o]}
 if(waits(w))out.push({k:"wait",t:"Starts from the 72-hour information",due:null});
 else if(w.status==="needs_info"||w.status==="changes")out.push({k:"info",t:w.status==="changes"?(w.review_note?"Changes requested":"Finish and send again"):"Information needed",due:w.status==="changes"?(w.final_due||w.info_due):w.info_due});
 if(w.status==="writing")out.push({k:"write",t:"Being written",due:w.final_due});
 if(unread(w))out.push({k:"read",t:"Case manager reads and confirms",due:w.final_due});else if(w.status==="submitted")out.push({k:"review",t:"Waiting for approval",due:w.final_due});
 if(w.ccr_due&&!w.ccr_on&&w.status!=="cancelled")out.push({k:"ccr",t:"Report to Child Care Regulation",due:w.ccr_due});
 if((w.status==="approved"||w.status==="on_file")&&!w.provided_on&&(w.kind==="discharge"||w.kind==="transfer"))out.push({k:"give",t:w.kind==="discharge"?(RUN(w.data||{})?"Send to the caseworker":"Give to the receiving caregiver"):"Send to the receiving agency",due:w.final_due});
 if((w.status==="approved"||w.status==="on_file")&&!w.provided_on&&w.kind==="admission")out.push({k:"give",t:"Give to the caregivers and providers",due:w.approved_at?addD(new Date(w.approved_at).toLocaleDateString("en-CA",{timeZone:"America/Chicago"}),5):w.final_due});
 if(w.kind==="plan72"&&!w.provided_on&&w.status!=="cancelled")out.push({k:"give",t:"Give the admission information to the caregivers",due:addD(w.event_date,1)});
 if(w.alert)out.push({k:"alert",t:w.alert,due:null,bad:true});
 out.forEach(o=>{o.late=!!(o.due&&o.due<t);o.today=o.due===t});return out}
const addD=(s,n)=>{const d=D(s);d.setDate(d.getDate()+n);return d.toLocaleDateString("en-CA")};
const openOnes=()=>ROWS.filter(w=>state(w).length);
const pill=o=>`<span class="pill ${o.late||o.bad?"over":"due"}">${esc(o.t)}${o.due?`: ${o.late?Math.abs(days(o.due,ymd()))+" "+(days(o.due,ymd())===1?"day":"days")+" late":o.today?"due today":"due "+esc(fmtS(o.due))}`:""}</span>`;

async function load(sync){if(!can("manage_families"))return;
 if(sync){const s=await c().rpc("pw_sync");if(s.error)console.warn("pw_sync",s.error.message)}
 const[a,b,f]=await Promise.all([c().from("paperwork").select("*").order("event_date",{ascending:false}).range(0,4999),c().from("placements").select("*").range(0,4999),c().from("family_profiles").select("*")]);const pf=await c().from("paperwork_files").select("*").is("removed_at",null).order("added_at").range(0,4999);FILES=pf.data||[];c().from("paperwork_settings").select("notices_on").eq("id",1).maybeSingle().then(r=>{NOTICES=!!(r.data&&r.data.notices_on);const n=$("#ntState");if(n)n.textContent=NOTICES?"On":"Off";const b=$("#ntGo");if(b)b.textContent=NOTICES?"Turn off":"Turn on"});
 if(a.error)throw a.error;if(b.error)throw b.error;ROWS=a.data||[];PLS=b.data||[];FAM=f.data||[];window.PW_COUNT=openOnes().filter(w=>state(w).some(o=>o.late||o.today||(LEAD()&&o.k==="review"))).length}
/* Today page: one line, worst first */
window.paperworkToday=async function(){try{await load(true)}catch(e){return null}const L=openOnes();if(!L.length)return null;
 const late=L.filter(w=>state(w).some(o=>o.late)),rev=L.filter(w=>w.flag_at||(w.status==="submitted"&&!unread(w)));
 return{red:late.length>0,html:`<a href="#" id="pwGo">${L.length} ${L.length===1?"document is":"documents are"} open in Paperwork</a>${late.length?`, <b style="color:var(--red)">${late.length} past due</b>`:""}${rev.length?`, ${rev.length} waiting for approval`:""}. ${late.concat(L.filter(w=>!late.includes(w))).slice(0,4).map(w=>esc(KIND[w.kind])+" for "+esc(subject(w))).join("; ")}${L.length>4?"; and more":""}.`}};

const CSS=`<style>#pwForm .card.form{max-width:920px}.pwq{margin:0 0 18px}.pwq>label,.pwq>.ql{display:block;font-weight:700;margin:0 0 3px}.pwq .hint{color:var(--muted);font-size:.9rem;margin:0 0 6px}.pwq textarea{width:100%;min-height:92px;font:inherit;padding:10px;border:1px solid #CFC4B8;border-radius:8px}.pwq input[type=text],.pwq select{width:100%;max-width:640px}.pwq.bad>label,.pwq.bad>.ql{color:var(--red)}.pwq .err{color:var(--red);font-size:.9rem;margin:4px 0 0}.pwyn{display:flex;gap:18px;margin:2px 0 6px}.pwyn label,.pwck label{display:flex;gap:8px;align-items:center;font-weight:400}.pwyn input,.pwck input{width:auto}.pwck{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:6px 16px}.pwt{width:100%;border-collapse:collapse}.pwt th{font-size:.82rem;text-align:left;color:var(--muted);padding:2px 4px}.pwt td{padding:3px 4px;vertical-align:top}.pwt input{width:100%}.pwbar{position:sticky;bottom:0;background:#fff;border-top:1px solid var(--line);padding:12px 0;display:flex;gap:10px;flex-wrap:wrap;align-items:center;z-index:3}.pwfacts{display:flex;flex-wrap:wrap;gap:6px 22px;margin:0 0 4px}.pwprev{background:#EDE7E0;padding:22px;border-radius:12px;overflow:auto}.pwprev .pwdoc{background:#fff;padding:.6in;max-width:8.5in;margin:0 auto;box-shadow:0 2px 12px rgba(0,0,0,.12)}@media(max-width:700px){.pwprev{padding:8px}.pwprev .pwdoc{padding:16px}.pwt,.pwt tbody,.pwt tr,.pwt td{display:block}.pwt thead{display:none}.pwt tr{border-bottom:1px solid var(--line);padding:6px 0}}</style>`;

window.renderPaperwork=async function(openId){const my=++seq;
 $("#view").innerHTML=nav("paperwork")+`<div class="card">Loading…</div>`;wireNav();
 try{await load(true)}catch(e){$("#view").innerHTML=nav("paperwork")+`<div class="card">Could not load: ${esc(e.message)}</div>`;wireNav();return}
 if(my!==seq||CURPAGE!=="paperwork")return;
 if(openId){const w=ROWS.find(x=>x.id===openId);if(w)return open(w)}
 list()};
/* after a discharge or a closing is saved, go straight to its document */
window.paperworkFor=async function(q){try{await load(true)}catch(e){return false}const w=ROWS.filter(x=>x.kind===q.kind&&(q.placement?x.placement_id===q.placement:x.home_label===q.home)&&!DONE(x)).sort((a,b)=>b.id-a.id)[0];if(!w)return false;open(w);return true};

function list(){dirty=false;flush=null;
 const L=openOnes(),fin=ROWS.filter(w=>!L.includes(w));
 const worst=w=>{const s=state(w).map(o=>o.due||"9999");return s.sort()[0]||"9999"};
 const rows=(tab==="open"?L.slice().sort((a,b)=>worst(a).localeCompare(worst(b))):fin);
 const late=L.filter(w=>state(w).some(o=>o.late)).length,rev=L.filter(w=>w.flag_at||(w.status==="submitted"&&!unread(w))).length;
 const homes=[...new Set(homesList().filter(h=>["Active","Inactive","Closed"].includes(h.standing)).map(h=>h.home))].sort();
 const btn=w=>w.flag_at?(LEAD()?"Decide":"Open"):unread(w)?"Read and confirm":w.status==="submitted"&&LEAD()?"Review":waits(w)?"Open":["needs_info","changes"].includes(w.status)?(w.saved_at?"Continue":"Start"):"Open";
 $("#view").innerHTML=nav("paperwork")+CSS+`<h1>Paperwork</h1><p class="lead">When a home closes, a child leaves or a child is placed, the document it requires opens here by itself. Enter the information within 3 business days (the next day for a new placement), and the finished document is ready to print once it is approved.</p>
 <div class="stats">${[["",L.length,"Open"],["s-over",late,"Past due"],["s-app",rev,"Waiting for leadership"]].map(([k,n,l])=>`<div class="stat ${k}" style="cursor:default"><b>${n}</b><span>${l}</span></div>`).join("")}</div>
 ${LEAD()?`<div class="card small noprint" style="display:flex;gap:10px 14px;flex-wrap:wrap;align-items:center"><span><b>Email notices:</b> <span id="ntState">${NOTICES?"On":"Off"}</span>. The child's or home's case manager hears when something opens, when it is due, and 2, 5 and 7 days after. You hear when something needs approval or is slipping. Each notice shows the state deadline and the minimum standard.</span><button class="btn ghost sm" id="ntGo">${NOTICES?"Turn off":"Turn on"}</button><button class="btn ghost sm" id="ntTry">Send me a sample</button></div>`:""}
 <details class="card" id="pwRules"><summary><b>State deadlines at a glance</b></summary><div class="tscroll"><table class="hometable"><thead><tr><th>Item</th><th>Deadline</th><th>Minimum standard</th></tr></thead><tbody>${RULES.map(r=>`<tr><td data-l="Item">${esc(r[0])}</td><td data-l="Deadline">${esc(r[1])}</td><td data-l="Minimum standard">${r[2]?std(r[2])+(r[3]?`<br><span class="small">Kinship homes: ${std(r[3])}</span>`:""):"Not a state deadline"}</td></tr>`).join("")}</tbody></table></div><p class="small muted">From the Minimum Standards for Child-Placing Agencies, August 2026 edition. Each link opens the state's document. If it opens on page 1, search for the section number.</p></details>
 <details class="card" id="pwNew"><summary><b>Start an addendum or a transfer summary</b></summary>
  <p class="small muted">Closing, discharge and new placement documents open on their own when you change a home's status, discharge a child or save a new placement. These two need you to start them.</p>
  <div class="row2"><div><label for="nk">Document</label><select id="nk"><option value="addendum">Home study addendum (something changed in the home)</option><option value="transfer">Transfer summary (the family is moving to another agency)</option></select></div>
  <div><label for="nh">Home</label><select id="nh"><option value="">Choose a home</option>${homes.map(h=>`<option>${esc(h)}</option>`).join("")}</select></div></div>
  <label for="nd" id="ndl">Date of the change</label><input id="nd" type="date" max="${ymd()}" value="${ymd()}" style="max-width:220px">
  <p><button class="btn sm" id="ngo">Start</button></p></details>
 <div class="tabs" role="tablist"><button role="tab" aria-selected="${tab==="open"}" data-pt="open">Open (${L.length})</button><button role="tab" aria-selected="${tab==="done"}" data-pt="done">Finished (${fin.length})</button></div>
 ${rows.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Document</th><th>For</th><th>Event</th><th>State deadline</th><th>${tab==="open"?"What is next":"Result"}</th><th></th></tr></thead><tbody>${rows.map(w=>`<tr><td data-l="Document"><b>${esc(KIND[w.kind])}</b></td><td data-l="For">${esc(subject(w))}${w.placement_id?`<br><span class="small muted">${esc(flip(w.home_label))} home</span>`:""}${cmOf(w)?`<br><span class="small muted">Case manager: ${esc(cmOf(w))}</span>`:""}</td><td data-l="Event" class="small">${esc(EVENT[w.kind])}<br>${esc(fmt(w.event_date))}</td><td data-l="State deadline" class="small">${ruleOf(w)?`<b>${esc(fmt(w.final_due))}</b><br><span class="muted">${esc(ruleOf(w)[0])}</span><br>${std(ruleOf(w)[1])}`:`<span class="muted">None set. Our goal: ${esc(fmt(w.final_due))}</span>`}</td>
  <td data-l="${tab==="open"?"What is next":"Result"}" class="small">${tab==="open"?state(w).map(pill).join("<br>"):w.status==="approved"?`<span class="pill ok">Approved ${esc(stamp(w.approved_at))}</span> by ${esc(w.approved_name)}`:w.status==="on_file"?`<span class="pill ok">Completed copy on file</span>`:`Not needed: ${esc(w.closed_note||"")}`}</td>
  <td><button class="btn ${tab==="open"?"":"ghost"} sm" data-pw="${w.id}">${btn(w)}</button></td></tr>`).join("")}</tbody></table></div>`:`<div class="card muted">${tab==="open"?"Nothing is open. Every document is finished.":"No finished documents yet."}</div>`}`;
 wireNav();
 document.querySelectorAll("[data-pt]").forEach(b=>b.onclick=()=>{tab=b.dataset.pt;list()});
 document.querySelectorAll("[data-pw]").forEach(b=>b.onclick=()=>open(ROWS.find(x=>x.id===+b.dataset.pw)));
 $("#ntGo")&&($("#ntGo").onclick=async()=>{const on=!NOTICES;if(on&&!confirm("Turn on the email notices? Anything open now goes out at the next run, 7:40 AM or 3:40 PM."))return;const{error}=await c().rpc("pw_notices_set",{p_on:on});if(error){toast(error.message);return}NOTICES=on;toast(on?"Notices are on":"Notices are off");list()});
 $("#ntTry")&&($("#ntTry").onclick=async()=>{const b=$("#ntTry");b.disabled=true;try{const s=await BHC.session();const r=await fetch(WFN,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+s.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({action:"sample"})});const j=await r.json();toast(j.sent?`Sent ${j.sent} to ${j.to}`:j.error||"Nothing is due, so there is nothing to show")}catch(e){toast("Not sent")}b.disabled=false});
 $("#nk").onchange=()=>{$("#ndl").textContent=$("#nk").value==="transfer"?"Date the written transfer request was received":"Date of the change"};
 $("#ngo").onclick=async()=>{if(!$("#nh").value){toast("Choose a home.");return}$("#ngo").disabled=true;const{data,error}=await c().rpc("pw_new",{p_kind:$("#nk").value,p_home:$("#nh").value,p_date:$("#nd").value||null});$("#ngo").disabled=false;if(error){toast(error.message);return}renderPaperwork(data)}}

/* ---------- the questions ----------
   t: text, area, date, sel, yn, checks, table, kids, file. req: required. why: for yn, the answer that needs an explanation.
   no / yes: the sentence printed when the answer needs no explanation. show: only asked when this is true. */
const YNQ=(k,q,hint,no)=>({k,t:"yn",q,hint,why:"Yes",no,req:1});
const CLOSING=w=>{const tr=w.kind==="transfer",v=tr?"transfer":"closing";return[
 ["The "+v,[
  tr?{k:"to_agency",t:"text",q:"Agency the family is moving to",req:1}:null,
  tr?{k:"to_contact",t:"text",q:"Contact person, phone and email at that agency",req:1}:null,
  {k:"reason",t:"area",q:tr?"Why the family is transferring":"Why the home is closing",hint:"Two or three full sentences. Say who made the decision and what led to it.",req:1,min:40},
  tr?null:{k:"required",t:"yn",q:"Did Benevolent House require the home to close?",hint:"The standards ask this directly.",why:"Yes",no:"Benevolent House did not require the closing.",whyq:"Why the agency required it",req:1}]],
 ["The family and home",[
  {k:"addresses",t:"area",q:"Every address in the past two years",hint:"One per line, with dates if they moved. Add directions if the address is rural.",req:1,min:10},
  {k:"household",t:"area",q:"Who lived in the home at "+v,hint:"One per line. Name the adults. List children by age and relationship only, such as Daughter, age 9.",req:1,min:5},
  {k:"verified",t:"date",q:"Date the family was first verified by Benevolent House",req:1},
  {k:"vtime",t:"text",q:"Total time verified with Benevolent House",hint:"Filled in from the dates. If the home closed and reopened, correct it.",req:1},
  {k:"vfor",t:"text",q:"What the home was verified for",hint:"Number of children, ages, sex and types of service, as on the certificate.",req:1},
  {k:"cert",t:"file",q:"Copy of the verification certificate",hint:"The standards require a copy with this summary. Upload a PDF or a clear photo.",req:1},
  {k:"strengths",t:"area",q:"What this family did well",hint:"Be specific. What would you want the next agency to know about how they cared for children?",req:1,min:60}]],
 ["Children fostered in the last two years",[{k:"kids",t:"kids",q:"Fill in each child's treatment services and reason for discharge",hint:"Pulled from the portal's placement history. For services, give the type, such as Child care services only, Emotional disorder, Autism or Primary medical needs. The printed summary shows ages, never names."},
  {k:"kids_more",t:"table",q:"Any child missing from that list?",cols:["Age when placed","Dates in the home","Type of services","Reason for discharge"]},
  {k:"nokids",t:"sel",q:"No children are listed. Is that right?",o:["Yes, no children were placed in those two years"],show:d=>!(d.kids||[]).length&&!(d.kids_more||[]).some(r=>r.some(x=>String(x||"").trim())),req:1}]],
 ["Compliance and safety",[
  YNQ("limits","Were there any other limitations on the verification?","Anything beyond the number, ages, sex and services you entered above.","There were no other limitations on the verification."),
  YNQ("risk",`Were there any risk indicators to children at the time of ${v}?`,"",`There were no indicators of risk to children at the time of ${v}.`),
  YNQ("plan","Was any compliance plan or development plan in place in the past 12 months?","",`No compliance plan or development plan was in place in the 12 months before the ${v}.`),
  YNQ("cap",`Was an Agency Home Closure Recommendation, corrective action plan or adverse action plan in place at ${v}?`,"","No Agency Home Closure Recommendation, corrective action plan or adverse action plan was in place."),
  YNQ("inv","Were any investigations pending?","",`There were no pending investigations at the time of ${v}.`),
  YNQ("def","Were any deficiencies unresolved?","",`There were no unresolved deficiencies at the time of ${v}.`)]],
 ["Recommendation",[
  {k:"future",t:"sel",q:"Would Benevolent House recommend this home for future verification?",o:["Recommended","Recommended with limitations","Not recommended"],req:1},
  {k:"future_lim",t:"area",q:"Recommended limitations or restrictions",show:d=>d.future==="Recommended with limitations",req:1,min:10},
  {k:"basis",t:"area",q:"The basis for that recommendation",hint:"Point to what you saw: visits, how they worked with the team, how children did in the home.",req:1,min:60},
  tr?null:{k:"reopen",t:"sel",q:"Would Benevolent House reopen this home if the family asked?",o:["Yes","Yes, with conditions","No"],req:1},
  tr?null:{k:"reopen_why",t:"area",q:"Conditions or reason",show:d=>d.reopen&&d.reopen!=="Yes",req:1,min:10}]]
 ].map(([h,q])=>[h,q.filter(Boolean)])};

const DISCHARGE=w=>{const p=plOf(w)||{},n=first(p.child_name);return[
 ["The discharge",[
  {k:"type",t:"sel",q:"How it happened",o:["Planned","Emergency","Child ran away and was discharged"],req:1},
  {k:"dest",t:"sel",q:`Where ${n} went`,o:["Home to a parent","Relative or kinship caregiver","Adopted by the current caregivers","Stayed with the current caregivers (custody or another agency)","Adopted by another family","Another Benevolent House home","Another foster home or agency","Residential treatment or hospital","Independent living (age 18 or older)","Other"],show:d=>!RUN(d),req:1},
  {k:"time",t:"text",q:"Time of discharge",hint:"Such as 3:30 PM",req:1},
  {k:"level",t:"text",q:"Service level at discharge",req:1},
  {k:"cw",t:"text",q:"Caseworker's name, phone and email",req:1},
  {k:"why",t:"area",q:"Why the placement ended",hint:"Two or three calm, factual sentences.",req:1,min:40},
  {k:"run",t:"area",q:`When ${n} was last seen, who was notified and when`,hint:"Caseworker, law enforcement, family, with dates and times.",show:RUN,req:1,min:40},
  {k:"held",t:"area",q:"Where the child's belongings and medication are",show:RUN,req:1,min:10},
  {k:"to_name",t:"text",q:`Person ${n} was released to`,hint:"First and last name, and relationship.",show:d=>!RUN(d)&&!ADULT(d),req:1},
  {k:"authority",t:"sel",q:"What gave that person the right to take custody",hint:"A child may be released only to one of these.",o:["DFPS or SSCC caseworker, for the child's legal custodian","The child's parent","Person with the parent's written authorization","Person authorized by a court or by law"],show:d=>!RUN(d)&&!ADULT(d),req:1},
  {k:"recv",t:"area",q:"Who receives this summary: name, address, phone",hint:"The receiving caregiver or placement, or the young adult if age 18 or older.",show:d=>!RUN(d),req:1,min:8},
  {k:"escort",t:"text",q:`Who went with ${n} to the new placement`,hint:"A caregiver or Benevolent House staff, unless the parent or law enforcement drove.",show:d=>!RUN(d)&&!STAY(d)&&!ADULT(d),req:1},
  {k:"team",t:"text",q:"Service planning team members who helped plan it",show:d=>!RUN(d),req:1}]],
 [`Preparing ${n}`,[
  {k:"team_rec",t:"area",q:`What the team recommended about telling ${n} ahead of time`,show:d=>!RUN(d),req:1,min:15},
  {k:"told",t:"yn",q:`Was ${n} told ahead of time?`,hint:"When the team recommends telling the child, the standards call for at least 4 days' notice.",why:"No",whyq:"Explain why not",show:d=>!RUN(d),req:1},
  {k:"told_on",t:"date",q:`Date ${n} was told`,show:d=>!RUN(d)&&d.told==="Yes",req:1},
  {k:"told_short",t:"area",q:"Why there was less than 4 days' notice",show:d=>!RUN(d)&&d.told==="Yes"&&!!d.told_on&&d.told_on>"2000"&&days(d.told_on,w.event_date)<4,req:1,min:20},
  {k:"response",t:"area",q:`How ${n} responded`,hint:"In the child's own words if you can. For a baby or toddler, describe what you saw.",show:d=>!RUN(d),req:1,min:25}]],
 [`Getting to know ${n}`,[
  {k:"shines",t:"area",q:`What ${n} is proud of, good at and loves`,hint:"Growth since placement, favorite foods, toys, music, sports, people.",req:1,min:60},
  {k:"routine",t:"area",q:"Daily routine, sleep and food",hint:"What makes mornings, meals and bedtime go well.",req:1,min:50},
  {k:"triggers",t:"area",q:`What is hard for ${n}`,hint:"Reminders, situations or times of day that bring up big feelings, and the early signs.",req:1,min:30},
  {k:"calms",t:"area",q:"What helps",hint:"The words, places, people and things that help this child feel safe again.",req:1,min:40}]],
 ["Services and needs",[
  {k:"services",t:"area",q:"Services provided during this placement",hint:"Therapy, case management, school supports, ECI, medical care, TST-FC supports. Name the provider.",req:1,min:40},
  {k:"behaviors",t:"area",q:"Current behaviors and needs",req:1,min:40},
  {k:"recs",t:"area",q:"Services recommended next",req:1,min:30},
  {k:"school",t:"area",q:"School or child care",hint:"Name, grade, supports in place, and what the new school needs to know.",req:1,min:15},
  {k:"family",t:"area",q:"Family and sibling connections",hint:"Siblings and where they are, visits, and the people who matter to this child.",req:1,min:20}]],
 ["Health",[
  {k:"health",t:"area",q:"Physical condition when last with us, health conditions and allergies",req:1,min:30},
  {k:"doctors",t:"area",q:"Doctor, dentist and therapist, with phone numbers",req:1,min:10},
  {k:"checkups",t:"area",q:"Last checkups",hint:"Filled in from the portal's health records. Correct anything that is off.",req:1,min:5},
  {k:"hasmeds",t:"yn",q:`Does ${n} take any medication?`,why:"",req:1},
  {k:"meds",t:"table",q:"Medications",cols:["Medication","Dose","How often","What it is for"],show:d=>d.hasmeds==="Yes",req:1},
  {k:"meds_to",t:"text",q:"Who received the medication, and when",show:d=>d.hasmeds==="Yes"&&!RUN(d),req:1}]],
 ["What is coming up",[
  {k:"hasappt",t:"yn",q:"Are any appointments already scheduled?",why:"",req:1},
  {k:"appts",t:"table",q:"Upcoming appointments",cols:["Date and time","With","Phone or address","What for"],show:d=>d.hasappt==="Yes",req:1},
  {k:"res",t:"table",q:"People and resources for the transition",hint:"Anyone the new caregiver can call.",cols:["Name or program","How they can help","Phone or email"],req:1}]],
 ["Background",[
  YNQ("open_inc","Are any incidents or investigations unresolved?","","There are no unresolved incidents or investigations."),
  {k:"assess",t:"area",q:"Assessments and evaluations completed",hint:"CANS, psychological, ECI and others, with dates. Filled in from the portal where it can be.",req:1,min:5}]],
 ["What went with the child",[
  {k:"belong",t:"text",q:"Who received the child's belongings, and when",show:d=>!RUN(d),req:1},
  {k:"docs",t:"checks",q:"Records sent",o:["Service plan","Belongings inventory","Medical and dental records","Immunization record","Medicaid or STAR Health information","Medication log","Therapy or behavior notes","School records","Psychological or other evaluations","Life book, photos and keepsakes"],req:1}]]]};

const PLAN72=w=>{const n=first((plOf(w)||{}).child_name);return[
 ["What we know today",[
  {k:"time",t:"text",q:"Time of admission",hint:"Such as 6:15 PM.",req:1},
  {k:"why",t:"area",q:`What led to ${n} needing a placement, and why the last placement ended`,req:1,min:40},
  {k:"health",t:"area",q:"Health, conditions, diet and allergies",hint:"If there are none known, say who told you so.",req:1,min:20},
  {k:"hasmeds",t:"yn",q:`Does ${n} take any medication?`,why:"",req:1},
  {k:"meds",t:"table",q:"Medications",cols:["Medication","Dose","How often","What it is for and side effects to watch"],show:d=>d.hasmeds==="Yes",req:1},
  {k:"needs",t:"area",q:"Immediate treatment and school needs",req:1,min:20},
  YNQ("risk","Any high-risk behaviors?","Running away, aggression, sexualized behavior, substance use, harm to self or others."),
  {k:"suicide",t:"area",q:"Suicide risk screening: date, who did it and the result",hint:"For a child too young to screen, say so and give the age.",req:1,min:10},
  {k:"superv",t:"area",q:"Supervision this child needs",req:1,min:20},
  YNQ("restraint","Any known reason restraint should not be used?","A medical condition, pregnancy or history of abuse, for example."),
  ...((plOf(w)||{}).kinship_home?[{k:"safety",t:"area",q:"Safety plans the caregivers will use",hint:"Required for kinship homes, 26 TAC 749.4445(e). If none are needed, say why.",req:1,min:15}]:[]),
  {k:"family",t:"area",q:"Family contact and siblings",hint:"Who may and may not have contact.",req:1,min:15}]],
 ["Documents",[{k:"f_app",t:"file",q:"Common Application or placement referral",req:1},{k:"f_2279",t:"file",q:"Placement Summary, Form 2279 (if you have it)"},{k:"f_other",t:"file",q:"Hospital discharge or other record (if any)"}]]]};
/* Dec 9, 2026, Ms. Orr: one placement form, due the next day. The admission assessment is written from it and the child's file. */
const ADMISSION=()=>[
 ["Admission",[{k:"time",t:"text",q:"Time of admission",hint:"Such as 6:15 PM.",req:1},{k:"extra",t:"area",q:"Anything the file may not show",hint:"The rest comes from the 72-hour information and the child's file."}]],
 ["Documents",[{k:"f_psych",t:"file",q:"Psychological, psychiatric or psychosocial evaluation (if any)"},{k:"f_med",t:"file",q:"Medical or dental record (if any)"},{k:"f_other",t:"file",q:"Anything else that helps (if any)"}]]];
/* the admission assessment waits for the 72-hour information instead of asking for it twice */
const waits=w=>w.kind==="admission"&&w.status==="needs_info"&&!w.saved_at&&ROWS.some(x=>x.kind==="plan72"&&x.placement_id===w.placement_id&&["needs_info","changes"].includes(x.status));
const cmOf=w=>{const p=plOf(w);if(p)return p.case_manager||"";const L=PLS.filter(x=>x.home_label===w.home_label&&x.case_manager).sort((a,b)=>String(b.placement_date).localeCompare(a.placement_date));return L.length?L[0].case_manager:""};
const ADDENDUM=()=>[
 ["What changed",[
  {k:"reason",t:"sel",q:"Reason for the addendum",o:["Someone moved in","Someone moved out","Marriage, divorce or separation","Birth or adoption","Death in the household","New address","Number of children","Ages or sex of children","Types of service or service level","Return to active from inactive","Pets","Serious health change","A foster parent away for a long time","Employment or income change","Other"],req:1},
  {k:"what",t:"area",q:"What happened",hint:"Who, what, when and why, in full sentences.",req:1,min:60},
  {k:"household",t:"area",q:"Everyone living in the home now",hint:"One per line: name, age, relationship.",req:1,min:5},
  YNQ("newadult","Is anyone new in the home age 14 or older?","List each person, the date their background check cleared, the date Benevolent House evaluated the impact on the family and children, and the date they moved in. For someone unrelated, the check and the evaluation come first."),
  {k:"visit",t:"text",q:"Date of the home visit or interview, and who was there",req:1},
  {k:"impact",t:"area",q:"How the change affects each child placed in the home",hint:"The standards require an evaluation of current placements. If no child is placed, say so.",req:1,min:20},
  {k:"support",t:"area",q:"How the family is managing the change, and what Benevolent House is doing to support them",req:1,min:40}]],
 ["Verification",[
  {k:"before",t:"text",q:"Verified for now",hint:"Number, ages, sex and services on the certificate today.",req:1},
  {k:"after",t:"text",q:"Verified for after this change",hint:"If nothing changes, say Same as before.",req:1},
  {k:"conflict",t:"area",q:"How Benevolent House confirmed the added services do not conflict with the care of children already there",show:d=>d.reason==="Types of service or service level",req:1,min:20},
  {k:"meets",t:"area",q:"How Benevolent House confirmed the home still meets the standards after this change",hint:"What was checked, by whom and when.",req:1,min:30},
  {k:"ccr",t:"yn",q:"Does this change the home's verification, or put it on or take it off inactive status?",hint:"If yes, it is reported to Child Care Regulation within two business days.",why:"No",whyq:"Why the verification stays the same",req:1},
  {k:"f_doc",t:"file",q:"Supporting document (if any)",hint:"Lease, marriage license, floor plan, fire or health inspection."}]]];
const QS={closing:CLOSING,transfer:CLOSING,discharge:DISCHARGE,plan72:PLAN72,admission:ADMISSION,addendum:ADDENDUM};

/* ---------- fill in what the portal already knows ---------- */
function kidsOf(w){const from=addY(w.event_date,-2);return PLS.filter(p=>p.home_label===w.home_label&&p.placement_date<=w.event_date&&(!p.discharge_date||p.discharge_date>=from)).sort((a,b)=>a.placement_date.localeCompare(b.placement_date))}
const addY=(s,n)=>{const d=D(s);d.setFullYear(d.getFullYear()+n);return d.toLocaleDateString("en-CA")};
async function prefill(w){const d=Object.assign({},w.data||{});const set=(k,v)=>{if(d[k]===undefined&&v)d[k]=v};
 if(w.kind==="closing"||w.kind==="transfer"){const f=FAM.find(x=>x.home_label===w.home_label);const h=homesList().find(x=>x.home===w.home_label);
  if(f&&f.street)set("addresses",[f.street,[f.city,f.state].filter(Boolean).join(", ")+(f.zip?" "+f.zip:"")].filter(Boolean).join(", "));
  set("household",h?h.people.map(a=>(a.full_name||"")+", foster parent").join("\n"):"");set("verified",h&&h.initial);set("vtime",spanWords(d.verified,w.event_date));
  const old=Array.isArray(d.kids)?d.kids:[];d.kids=kidsOf(w).map(p=>{const o=old.find(x=>x.id===p.id)||{};return{id:p.id,age:ageOn(p.child_dob,p.placement_date),from:p.placement_date,to:p.discharge_date&&p.discharge_date<=w.event_date?p.discharge_date:null,lvl:p.service_level||"",who:(p.child_name||"")+"|"+(p.child_dob||""),svc:o.svc!==undefined?o.svc:/^\s*basic\s*$/i.test(p.service_level||"")?"Child care services only":"",why:o.why!==undefined?o.why:(p.discharge_reason||"")}})}
 if(w.kind==="discharge"){const p=plOf(w);const r=await c().from("placement_records").select("*").eq("placement_id",w.placement_id);RECS=r.data||[];
  const rec=k=>(RECS.find(x=>x.rec_key===k)||{}).rec_date;const med=[rec("med_annual"),rec("med_30day"),rec("med_3day")].filter(Boolean).sort().pop(),den=[rec("dental_6mo"),rec("dental_initial")].filter(Boolean).sort().pop();
  set("checkups",[med?"Medical: "+fmt(med):"",den?"Dental: "+fmt(den):"",rec("med_annual_due")?"Next medical checkup due: "+fmt(rec("med_annual_due")):"",rec("dental_due")?"Next dental checkup due: "+fmt(rec("dental_due")):""].filter(Boolean).join("\n"));
  set("assess",[rec("cans_eci")?"CANS or ECI: "+fmt(rec("cans_eci")):"",rec("psych_eval")?"Psychological evaluation: "+fmt(rec("psych_eval")):""].filter(Boolean).join("\n"));
  if(p&&d.res===undefined){d.res=[["Benevolent House","Questions about this placement and "+first(p.child_name)+"'s care","(214) 774-4871"]];if(p.cw_name)d.res.push([p.cw_name,"DFPS or SSCC caseworker",[p.cw_phone,p.cw_email].filter(Boolean).join(", ")])}
  set("why",p&&p.discharge_reason);set("level",p&&p.service_level);set("cw",p&&[p.cw_name,p.cw_phone,p.cw_email].filter(Boolean).join(", "))}
 return d}

/* ---------- the form ---------- */
const LAZY=/^\s*(n\/?a|none|no|same|unknown|tbd|pending|ok|good|fine|see above|none at this time)\s*\.?\s*$/i;
const shown=(f,d)=>!f.show||f.show(d);
function problems(w,d){const out={};for(const[,qs]of QS[w.kind](w))for(const f of qs){if(!shown(f,d))continue;const v=d[f.k];
  if(f.t==="kids"){(v||[]).forEach(k=>{if(!k.svc.trim()||((k.to||w.kind==="closing")&&!k.why.trim()))out[f.k]="Fill in the type of services and the reason for each child.";else if(LEVELS.test(k.svc))out[f.k]="Give the type of services, such as Child care services only or Emotional disorder, not the level."});continue}
  if(f.t==="yn"){if(f.req&&!v)out[f.k]="Choose Yes or No.";else if(f.why&&v===f.why&&(String(d[f.k+"_x"]||"").trim().length<10||LAZY.test(d[f.k+"_x"])))out[f.k]="Please explain.";continue}
  if(f.t==="table"){const R=(v||[]).filter(r=>r.some(x=>String(x||"").trim()));if(f.req&&!R.length)out[f.k]="Add at least one.";else if(R.some(r=>f.cols.some((q,j)=>!String(r[j]||"").trim())))out[f.k]="Fill in every box on each line, or remove the line.";continue}
  if(f.t==="checks"){if(f.req&&!(v||[]).length)out[f.k]="Choose at least one.";continue}
  const s=String(v||"").trim();if(!s){if(f.req)out[f.k]="This is needed.";continue}
  if(f.t==="date"&&s>ymd())out[f.k]="This cannot be a future date.";
  if(f.k==="told_on"&&s>w.event_date)out[f.k]="This cannot be after the move.";
  if(f.t==="area"&&(LAZY.test(s)||s.length<(f.min||1)))out[f.k]="Please say a little more, in full sentences."}
 if(w.kind==="addendum"&&d.ccr==="No"&&ALWAYS.includes(d.reason))out.ccr="This kind of change always affects the verification. Choose Yes.";
 if(d.future==="Not recommended"&&d.reopen==="Yes")out.reopen="This does not match your recommendation above.";
 if(w.kind==="closing"||w.kind==="transfer"){const grown=flip(w.home_label).toLowerCase().split(/\W+/);const names=[...new Set(PLS.filter(p=>p.home_label===w.home_label).map(p=>first(p.child_name)).filter(n=>n.length>2&&!["baby","boy","girl"].includes(n.toLowerCase())&&!grown.includes(n.toLowerCase())))];
  const hit=t=>names.find(n=>new RegExp("(^|[^\\p{L}])"+n.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"($|[^\\p{L}])","iu").test(String(t||"")));
  for(const[,qs]of QS[w.kind](w))for(const f of qs){if(!shown(f,d)||f.t==="file")continue;const n=hit(f.t==="kids"?(d.kids||[]).map(k=>k.svc+" "+k.why).join(" "):f.t==="table"?JSON.stringify(d[f.k]||""):(d[f.k]||"")+" "+(d[f.k+"_x"]||""));if(n&&!out[f.k])out[f.k]=`This uses a child's name (${n}). This summary may go to another agency, so say "the child" instead.`}}
 return out}
function field(f,d,w0){const id="q_"+f.k,v=d[f.k],h=f.hint?`<p class="hint" id="${id}_h">${esc(f.hint)}</p>`:"",ds=f.hint?`aria-describedby="${id}_h"`:"";const opt=f.req||f.t==="kids"?"":` <span class="small muted" style="font-weight:400">(optional)</span>`;let x="";
 const lab=`<label for="${id}">${esc(f.q)}${opt}</label>${h}`,leg=`<div class="ql" id="${id}_l">${esc(f.q)}${opt}</div>${h}`;
 if(f.t==="text")x=lab+`<input type="text" id="${id}" data-k="${f.k}" maxlength="400" value="${esc(v||"")}" ${ds}>`;
 if(f.t==="date")x=lab+`<input type="date" id="${id}" data-k="${f.k}" max="${ymd()}" value="${esc(v||"")}" style="max-width:220px" ${ds}>`;
 if(f.t==="area")x=lab+`<textarea id="${id}" data-k="${f.k}" maxlength="6000" ${ds}>${esc(v||"")}</textarea>`;
 if(f.t==="sel")x=lab+`<select id="${id}" data-k="${f.k}" ${ds}><option value="">Choose</option>${f.o.map(o=>`<option ${o===v?"selected":""}>${esc(o)}</option>`).join("")}</select>`;
 if(f.t==="yn")x=leg+`<div class="pwyn" role="radiogroup" aria-labelledby="${id}_l">${["Yes","No"].map(o=>`<label><input type="radio" name="${id}" data-k="${f.k}" value="${o}" ${v===o?"checked":""}> ${o}</label>`).join("")}</div>${f.why&&v===f.why?`<textarea data-k="${f.k}_x" maxlength="4000" aria-label="${esc(f.whyq||"Please explain")}" placeholder="${esc(f.whyq||"Please explain")}">${esc(d[f.k+"_x"]||"")}</textarea>`:""}`;
 if(f.t==="checks")x=leg+`<div class="pwck" role="group" aria-labelledby="${id}_l">${f.o.map(o=>`<label><input type="checkbox" data-ck="${f.k}" value="${esc(o)}" ${(v||[]).includes(o)?"checked":""}> ${esc(o)}</label>`).join("")}</div>`;
 if(f.t==="table"){const R=(v&&v.length?v:[f.cols.map(()=>"")]);x=leg+`<div class="tscroll" style="overflow-x:auto"><table class="pwt"><thead><tr>${f.cols.map(q=>`<th>${esc(q)}</th>`).join("")}<th></th></tr></thead><tbody>${R.map((r,i)=>`<tr>${f.cols.map((q,j)=>`<td><input type="text" data-tb="${f.k}|${i}|${j}" maxlength="300" aria-label="${esc(q)}, line ${i+1}" placeholder="${esc(q)}" value="${esc(r[j]||"")}"></td>`).join("")}<td><button type="button" class="btn ghost sm" data-tdel="${f.k}|${i}" aria-label="Remove line ${i+1}">Remove</button></td></tr>`).join("")}</tbody></table></div><button type="button" class="btn ghost sm" data-tadd="${f.k}|${f.cols.length}">Add a line</button>`}
 if(f.t==="kids")x=leg+((v||[]).length?`<div class="tscroll" style="overflow-x:auto"><table class="pwt"><thead><tr><th>Child</th><th>Type of services</th><th>Reason for discharge</th></tr></thead><tbody>${v.map((k,i)=>{const p=PLS.find(z=>z.id===k.id)||{};return`<tr><td style="min-width:180px"><b>${esc(flip(p.child_name))}</b><br><span class="small muted">${esc(k.age)} when placed. ${esc(fmt(k.from))} to ${k.to?esc(fmt(k.to)):esc(fmt(w0.event_date))}${k.lvl?". Level: "+esc(k.lvl):""}</span></td><td><input type="text" data-kid="${i}|svc" maxlength="200" aria-label="Services for ${esc(p.child_name)}" value="${esc(k.svc)}"></td><td><input type="text" data-kid="${i}|why" maxlength="300" aria-label="Reason ${esc(p.child_name)} left" value="${esc(k.why)}" placeholder="${k.to?"":"Still placed at that time"}"></td></tr>`}).join("")}</tbody></table></div>`:`<p class="small">The portal shows no children placed in this home in the two years before this date.</p>`);
 if(f.t==="file")x=leg+`${v?`<span class="pill ok">Uploaded</span> <button type="button" class="btn ghost sm" data-fopen="${esc(v)}">Open</button> `:""}<label class="btn ghost sm" style="display:inline-flex">${v?"Replace":"Upload"}<input type="file" accept=".pdf,image/*" class="sr-only" data-fk="${f.k}"></label>`;
 return `<div class="pwq" data-q="${f.k}">${x}${d._from&&d._from[f.k]?`<p class="small muted" style="margin:3px 0 0">From: ${esc(d._from[f.k])}</p>`:""}<p class="err" hidden></p></div>`}

const bucketOf=p=>/^(PW\d+-\d+\.(pdf|docx)$|sup\/)/.test(p)?"paperwork":"certificates";
async function openStored(path){const t=window.open("","_blank");const{data,error}=await c().storage.from(bucketOf(path)).createSignedUrl(path,300);if(error||!data){if(t)t.close();toast("Could not open the file");return}if(t)t.location=data.signedUrl;else location.href=data.signedUrl}
async function upload(w,f){const p=await BHC.uploadCert(f,"PW"+w.id);if(!p)throw new Error("Could not upload");return p}

function head(w){const p=plOf(w);return `<div class="noprint bar"><button class="btn ghost sm" id="pwBack">Back to Paperwork</button></div><h1>${esc(KIND[w.kind])}: ${esc(subject(w))}</h1>
 <div class="card"><div class="pwfacts"><span><b>${esc(EVENT[w.kind])}:</b> ${esc(fmt(w.event_date))}</span>${p?`<span><b>Home:</b> ${esc(flip(w.home_label))}</span>`:""}<span><b>Information due:</b> ${esc(fmt(w.info_due))}</span>${cmOf(w)?`<span><b>Case manager:</b> ${esc(cmOf(w))}</span>`:""}${w.final_due?`<span><b>${ruleOf(w)?"State deadline":w.kind==="plan72"?"Plan due (Benevolent House)":"Finish by (Benevolent House)"}:</b> ${esc(fmt(w.final_due))}${ruleOf(w)?` <span class="small muted">(${esc(ruleOf(w)[0])}, ${std(ruleOf(w)[1])})</span>`:""}</span>`:""}</div>
 <p style="margin:8px 0 0">${state(w).map(pill).join(" ")||`<span class="pill ok">Finished</span>`}</p>
 ${w.flag_answer&&!w.flag_at&&!DONE(w)?`<p style="margin:10px 0 0"><b>Still needed:</b> ${esc(w.flag_answer)}</p>`:""}${["changes","writing"].includes(w.status)&&w.review_note?`<p style="margin:10px 0 0"><b>What to change:</b> ${esc(w.review_note)}</p>`:""}
 <p class="small muted" style="margin:8px 0 0">Opened ${esc(stamp(w.opened_at))}.${w.first_submitted_at?` Information entered ${esc(stamp(w.first_submitted_at))}.`:""}${w.submitted_at?` Last submitted ${esc(stamp(w.submitted_at))} by ${esc(w.submitted_name)}.`:""}${w.approved_at?` Approved ${esc(stamp(w.approved_at))} by ${esc(w.approved_name)}.`:""}${w.filed_at?` Word and PDF copies filed in Google Drive ${esc(stamp(w.filed_at))}.`:["approved","on_file"].includes(w.status)?" Copies go to Google Drive at the next run.":""}</p>${steps(w)}</div>`}
function steps(w){const a=[];
 if(w.ccr_due)a.push(w.ccr_on?`<li>Reported to Child Care Regulation on ${esc(fmt(w.ccr_on))}. <span class="small muted">Entered ${esc(stamp(w.ccr_entered_at))}</span> <button class="btn ghost sm" data-mark="ccr">Correct</button></li>`:`<li><b>Report this ${w.kind==="addendum"?"change":"closing and the reason"} to Child Care Regulation by ${esc(fmt(w.ccr_due))}.</b> ${std(kinHome(w)?"749.4511(a)":"749.933(a)")} <button class="btn ghost sm" data-mark="ccr">Record the date reported</button></li>`);
 if(w.provided_on)a.push(`<li>Given to ${esc(w.provided_to)} on ${esc(fmt(w.provided_on))}. <span class="small muted">Entered ${esc(stamp(w.provided_entered_at))}</span> <button class="btn ghost sm" data-mark="provided">Correct</button></li>`);
 else if(w.kind==="plan72"&&w.status!=="cancelled")a.push(`<li><b>Give what you know about the child to the caregivers within 24 hours of admission.</b> ${kinHome(w)?"Benevolent House deadline.":std("749.1203(b)")} <button class="btn ghost sm" data-mark="provided">Record the date given</button></li>`);
 else if(["approved","on_file"].includes(w.status)&&["discharge","transfer","admission"].includes(w.kind))a.push(`<li><b>${w.kind==="discharge"?(RUN(w.data||{})?"Send the summary to the caseworker.":"Give the summary to the receiving caregiver or placement."):w.kind==="transfer"?"Send the summary to the receiving agency right away.":"Give the assessment to the caregivers and the child's providers within 5 days."}</b> <button class="btn ghost sm" data-mark="provided">Record who received it</button></li>`);
 return a.length?`<ul style="margin:10px 0 0;padding-left:20px">${a.join("")}</ul><div id="markBox"></div>`:""}
function wireHead(w){$("#pwBack").onclick=()=>{if(dirty&&!confirm("Leave without saving your changes?"))return;dirty=false;renderPaperwork()};
 document.querySelectorAll("[data-mark]").forEach(b=>b.onclick=()=>{const k=b.dataset.mark;$("#markBox").innerHTML=`<div class="row2" style="margin-top:10px"><div><label for="mk_d">Date</label><input id="mk_d" type="date" max="${ymd()}" min="${w.event_date}" value="${ymd()}"></div>${k==="provided"?`<div><label for="mk_t">Who received it</label><input id="mk_t" type="text" maxlength="200"></div>`:""}</div><p><button class="btn sm" id="mk_s">Save</button></p>`;
  $("#mk_s").onclick=async()=>{if(dirty){toast("Save the form first.");return}const{error}=await c().rpc("pw_mark",{p_id:w.id,p_what:k,p_date:$("#mk_d").value||null,p_to:k==="provided"?$("#mk_t").value:null});if(error){toast(error.message);return}toast("Saved");renderPaperwork(w.id)}});
 wireMore(w)}
function wireOther(w){
 document.querySelectorAll("[data-lead]").forEach(b=>b.onclick=async()=>{const n=prompt(b.dataset.lead==="cancel"?"Why is this document not needed?":"Why are you reopening it?");if(!n)return;const{error}=await c().rpc("pw_lead",{p_id:w.id,p_what:b.dataset.lead,p_note:n});if(error){toast(error.message);return}dirty=false;toast("Saved");renderPaperwork(w.id)});
 const of=$("#onFile");if(of)of.onchange=async()=>{const f=of.files[0];if(!f||!confirm("Use this file as the completed "+KIND[w.kind].toLowerCase()+"? The form below will not be needed."))return;try{const p=await upload(w,f);const{error}=await c().rpc("pw_on_file",{p_id:w.id,p_rev:w.rev,p_file:p});if(error)throw error;dirty=false;toast("Uploaded. It is waiting for approval.");renderPaperwork(w.id)}catch(e){toast(e.message||"Could not upload")}}}
/* Ms. Orr, Dec 9, 2026: every item answers "it's done", "it's a mistake" and "the file isn't in Drive" with a button. None of them removes the item; leadership decides. */
const canAct=w=>["needs_info","changes","writing"].includes(w.status)&&!w.flag_at;
const WHY=w=>(w.placement_id?["The child is still in this home","The child left on a different date","The child moved to another Benevolent House home"].filter((x,i)=>w.kind==="discharge"||i===2):w.kind==="closing"?["The home is still active","The home is inactive, not closed","The home closed on a different date"]:[]).concat("Something else");
const filesOf=w=>FILES.filter(f=>f.paperwork_id===w.id||(w.placement_id&&ROWS.some(x=>x.id===f.paperwork_id&&x.placement_id===w.placement_id)));
const flagCard=w=>w.flag_at?`<div class="card"><h2 style="margin-top:0">Marked as a mistake</h2><p><b>${esc(w.flag_why)}${w.flag_date?", "+esc(fmt(w.flag_date)):""}.</b> ${esc(w.flag_note)}</p><p class="small muted">${esc(w.flag_name)}, ${esc(stamp(w.flag_at))}. Reminders are paused until Ms. Orr or Mr. Orr decides.${ruleOf(w)?` The state deadline is still ${esc(fmt(w.final_due))}.`:""}</p>${LEAD()?`${/different date/.test(w.flag_why)?`<p class="small">If she is right, correct the date on the ${w.placement_id?"child's placement":"home's page"}. This item follows the new date. Then choose Keep it due.</p>`:/another Benevolent/.test(w.flag_why)?`<p class="small">The standards ask for a summary to the new caregiver when a child is discharged or transferred (${std("749.1251(d)")}), so this is usually still needed.</p>`:/Something/.test(w.flag_why)?"":`<p class="small">If she is right, also correct the status on the ${w.placement_id?"child's placement":"home's page"}, so the portal matches.</p>`}<p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="fgKeep">Keep it due</button><button class="btn ghost" id="fgOk">Agree, it is not needed</button></p><div id="fgBox"></div>`:""}</div>`:"";
const more=w=>{const F=filesOf(w),act=canAct(w),L=LEAD();if(!act&&!F.length&&(!L||w.flag_at))return flagCard(w);
 return flagCard(w)+`<div class="card noprint">${act?`<b>Which one fits?</b><p style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0 0">${w.status==="writing"?"":`<button class="btn sm" id="chDo">I need to complete it</button>`}<label class="btn ghost sm" style="position:relative;overflow:hidden">It is already done: upload the signed copy<input type="file" id="onFile" accept=".pdf,image/*" class="sr-only"></label><button class="btn ghost sm" id="chErr">This is a mistake</button><label class="btn ghost sm" style="position:relative;overflow:hidden">Add supporting documents<input type="file" id="supF" multiple accept=".pdf,.doc,.docx,image/*" class="sr-only"></label></p><p class="small muted" style="margin:8px 0 0">Add anything that is not in Google Drive. PDF, Word or photos, as many as you need.</p><p class="small" id="supMsg" role="status"></p><div id="errBox"></div>`:""}
 ${F.length?`<p style="margin:10px 0 4px"><b>Supporting documents</b></p><ul style="margin:0;padding-left:20px">${F.map(f=>`<li>${esc(f.name)} <span class="small muted">${esc(f.added_name)}, ${esc(stamp(f.added_at))}</span> <button class="btn ghost sm" data-sopen="${esc(f.path)}">Open</button>${DONE(w)||f.paperwork_id!==w.id?"":` <button class="btn ghost sm" data-sdel="${f.id}">Remove</button>`}</li>`).join("")}</ul>`:""}
 ${L&&!w.flag_at?`<p class="small" style="margin:10px 0 0">Leadership: ${DONE(w)?`<button class="btn ghost sm" data-lead="reopen">Reopen for changes</button>`:`<button class="btn ghost sm" data-lead="cancel">Not needed</button>`}</p>`:""}</div>`};
async function addFiles(w,list){const X={pdf:"application/pdf",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",doc:"application/msword",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",heic:"image/heic",webp:"image/webp"},s=await BHC.session();let n=0;const bad=[];
 for(const f of list){const e=(f.name.split(".").pop()||"").toLowerCase();if(!X[e]||f.size>15728640){bad.push(f.name+(X[e]?" is over 15 MB":" is not a PDF, Word file or photo"));continue}
  const path=`sup/${s.user.id}/PW${w.id}-${Date.now()}-${++n}.${e}`;const u=await c().storage.from("paperwork").upload(path,f,{upsert:false,contentType:X[e]});if(u.error){bad.push(f.name+" did not upload");continue}
  const r=await c().rpc("pw_file_add",{p_id:w.id,p_path:path,p_name:f.name});if(r.error){bad.push(f.name+": "+r.error.message);continue}w.rev=r.data;FILES.push({id:0,paperwork_id:w.id,path,name:f.name,added_name:"You",added_at:new Date().toISOString()})}
 const r=await c().from("paperwork_files").select("*").is("removed_at",null).order("added_at").range(0,4999);if(r.data)FILES=r.data;return bad}
function wireMore(w){const box=$("#pwMore");const again=()=>{box.innerHTML=more(w);wireMore(w)};
 $("#chDo")&&($("#chDo").onclick=()=>{const f=$("#pwForm");if(f)f.scrollIntoView({behavior:"smooth"})});
 const S=$("#supF");if(S)S.onchange=async()=>{const L=[...S.files];if(!L.length)return;$("#supMsg").textContent="Uploading…";const bad=await addFiles(w,L);again();$("#supMsg").textContent=bad.length?bad.join(". ")+".":"Added.";};
 box.querySelectorAll("[data-sopen]").forEach(b=>b.onclick=()=>openStored(b.dataset.sopen));
 box.querySelectorAll("[data-sdel]").forEach(b=>b.onclick=async()=>{if(!confirm("Remove this file?"))return;const{error}=await c().rpc("pw_file_remove",{p_file:+b.dataset.sdel});if(error){toast(error.message);return}FILES=FILES.filter(f=>f.id!==+b.dataset.sdel);again()});
 $("#chErr")&&($("#chErr").onclick=()=>{$("#errBox").innerHTML=`<div class="form" style="margin-top:10px"><label for="eW">What is wrong?</label><select id="eW"><option value="">Choose</option>${WHY(w).map(x=>`<option>${esc(x)}</option>`).join("")}</select><div id="eDw" hidden><label for="eD">Correct date</label><input id="eD" type="date" max="${ymd()}" style="max-width:220px"></div><label for="eN">Please explain</label><textarea id="eN" maxlength="1000" rows="3" style="width:100%;min-height:80px;font:inherit"></textarea><p class="small muted">This goes to Ms. Orr and Mr. Orr to decide. It stays on the list until they do.</p><p><button class="btn sm" id="eS">Send</button> <span class="small" id="eM" role="alert"></span></p></div>`;
  $("#eW").onchange=()=>{$("#eDw").hidden=!/different date/.test($("#eW").value)};$("#eW").focus();
  $("#eS").onclick=async()=>{if(dirty&&flush){if(!await flush())return}const{error}=await c().rpc("pw_flag",{p_id:w.id,p_rev:w.rev,p_why:$("#eW").value,p_note:$("#eN").value,p_date:$("#eD").value||null});if(error){$("#eM").textContent=error.message;return}dirty=false;toast("Sent to Ms. Orr and Mr. Orr");renderPaperwork(w.id)}});
 const dec=async(ok,note)=>{const{error}=await c().rpc("pw_flag_decide",{p_id:w.id,p_rev:w.rev,p_agree:ok,p_note:note||null});if(error){toast(error.message);return}toast(ok?"Marked not needed":"Kept due. The case manager will be told.");renderPaperwork(w.id)};
 $("#fgOk")&&($("#fgOk").onclick=()=>dec(true));$("#fgKeep")&&($("#fgKeep").onclick=()=>{$("#fgBox").innerHTML=`<label for="fgN">Note to the case manager (optional)</label><textarea id="fgN" maxlength="1000" rows="3" style="width:100%;min-height:80px;font:inherit"></textarea><p><button class="btn sm" id="fgS">Keep it due</button></p>`;$("#fgS").onclick=()=>dec(false,$("#fgN").value)});
 wireOther(w)}

async function open(w){dirty=false;flush=null;window.scrollTo(0,0);if(waits(w)){const k=ROWS.find(x=>x.kind==="plan72"&&x.placement_id===w.placement_id);toast("One form covers both. Opening the 72-hour information.");return open(k)}if(!w.flag_at&&["needs_info","changes"].includes(w.status))return form(w,await prefill(w));view(w)}

function form(w,d){const S=QS[w.kind](w);const drafted=!!(w.drafted_at&&d._from),first0=drafted?new Set(Object.keys(problems(w,d))):new Set();
 const body=()=>{if(!drafted)return sect(S);const L=[];S.forEach(([h,qs])=>qs.forEach(f=>{if(first0.has(f.k)&&shown(f,d))L.push(f)}));
  return (L.length?sect([[`Please answer these (${L.length})`,L]]):`<div class="card"><b>Nothing is missing.</b> Please read the answers below and send it on.</div>`)+`<h2>Filled in from the file. Please read and correct.</h2>`+sect(S.map(([h,qs])=>[h,qs.filter(f=>!first0.has(f.k))]).filter(([h,qs])=>qs.some(f=>shown(f,d))))};
 const sect=S=>S.map(([h,qs])=>`<div class="card form"><h2 style="margin-top:0">${esc(h)}</h2>${qs.filter(f=>shown(f,d)).map(f=>field(f,d,w)).join("")}</div>`).join("");
 if(drafted)w._banner=`<div class="card"><b>This was drafted from the file to save you time.</b> ${first0.size?`${first0.size} ${first0.size===1?"answer is":"answers are"} left, at the top.`:""} You are confirming it is right, so please read each answer.${w.draft_note?`<p class="small" style="margin:8px 0 0;white-space:pre-line">${esc(w.draft_note)}</p>`:""}</div>`;
 $("#view").innerHTML=nav("paperwork")+CSS+head(w)+(w._banner||"")+`<div id="pwMore">${more(w)}</div><div id="pwForm">${body()}</div>
 <div class="pwbar noprint"><button class="btn" id="pwSend">${WRITTEN.includes(w.kind)?"Send to be written":"Send for approval"}</button><button class="btn ghost" id="pwSave">Save and finish later</button>${WRITTEN.includes(w.kind)?"":`<button class="btn ghost" id="pwPrev">Preview</button>`}<span class="small" id="pwMsg" role="status"></span></div>`;
 wireNav();wireHead(w);const F=$("#pwForm");
 const sig=()=>S.map(([,qs])=>qs.filter(f=>shown(f,d)).map(f=>f.k+(f.t==="yn"&&f.why&&d[f.k]===f.why?"+":"")).join()).join("|");let last=sig();const maybe=()=>{const n=sig();if(n!==last)redraw()};
 const redraw=()=>{last=sig();const a=document.activeElement,k=a&&a.dataset?(a.dataset.k||a.dataset.tb):"",val=a&&a.type==="radio"?a.value:"";F.innerHTML=body();if(k){const e=[...F.querySelectorAll("[data-k],[data-tb]")].find(x=>(x.dataset.k||x.dataset.tb)===k&&(!val||x.value===val));e&&e.focus({preventScroll:true})}};
 F.addEventListener("input",e=>{const t=e.target;dirty=true;if(t.dataset.k&&t.type!=="radio")d[t.dataset.k]=t.value;
  if(t.dataset.tb){const[k,i,j]=t.dataset.tb.split("|");d[k]=d[k]&&d[k].length?d[k]:[[]];while(d[k].length<=+i)d[k].push([]);d[k][+i][+j]=t.value}
  if(t.dataset.kid){const[i,k]=t.dataset.kid.split("|");d.kids[+i][k]=t.value}});
 F.addEventListener("change",async e=>{const t=e.target;if(t.dataset.k&&(t.type==="radio"||t.tagName==="SELECT")){d[t.dataset.k]=t.value;dirty=true;maybe()}
  if(t.dataset.ck){d[t.dataset.ck]=[...F.querySelectorAll(`[data-ck="${t.dataset.ck}"]:checked`)].map(x=>x.value)}
  if(t.dataset.fk&&t.files[0]){try{$("#pwMsg").textContent="Uploading…";d[t.dataset.fk]=await upload(w,t.files[0]);$("#pwMsg").textContent="Uploaded. Remember to save.";dirty=true;redraw()}catch(x){$("#pwMsg").textContent=x.message||"Could not upload"}}});
 F.addEventListener("focusout",e=>{if(e.target.type==="date"||e.target.dataset.tb)setTimeout(maybe,0)});
 F.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.fopen)openStored(b.dataset.fopen);
  if(b.dataset.tadd){const[k,n]=b.dataset.tadd.split("|");d[k]=(d[k]&&d[k].length?d[k]:[Array(+n).fill("")]).concat([Array(+n).fill("")]);dirty=true;redraw()}
  if(b.dataset.tdel){const[k,i]=b.dataset.tdel.split("|");d[k]=(d[k]||[]).filter((r,z)=>z!==+i);dirty=true;redraw()}});
 const clean=()=>{const o=JSON.parse(JSON.stringify(d));for(const[,qs]of S)for(const f of qs){if(f.t==="table"&&o[f.k])o[f.k]=o[f.k].filter(r=>r.some(x=>String(x||"").trim())).map(r=>f.cols.map((q,j)=>String(r[j]||"").trim()));if(!shown(f,d)){delete o[f.k]}if(f.t==="yn"&&f.why&&o[f.k]!==f.why)delete o[f.k+"_x"]}o._left=Object.keys(problems(w,o)).length;return o};
 const save=async send=>{const{data,error}=await c().rpc("pw_save",{p_id:w.id,p_rev:w.rev,p_data:clean(),p_submit:send});if(error){const m=$("#pwMsg");if(m)m.textContent=error.message;return false}w.rev=data;dirty=false;return true};flush=()=>save(false);
 $("#pwSave").onclick=async()=>{$("#pwSave").disabled=true;const ok=await save(false);$("#pwSave").disabled=false;if(ok)$("#pwMsg").textContent="Saved at "+new Date().toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})+"."};
 $("#pwPrev")&&($("#pwPrev").onclick=()=>{if($("#pwPv"))return;const o=document.createElement("div");o.innerHTML=`<div class="pwprev" id="pwPv"><p class="noprint"><button class="btn sm" id="pvX">Close preview</button></p>${docHtml(w,clean(),true)}</div>`;F.before(o);F.hidden=true;$("#pwPv").scrollIntoView();$("#pvX").onclick=()=>{o.remove();F.hidden=false}});
 $("#pwSend").onclick=async()=>{if(F.hidden&&$("#pvX"))$("#pvX").click();const P=problems(w,d),ks=Object.keys(P);redraw();ks.forEach(k=>{const q=F.querySelector(`[data-q="${k}"]`);if(q){q.classList.add("bad");const e=q.querySelector(".err");e.hidden=false;e.textContent=P[k]}});
  if(ks.length){$("#pwMsg").textContent=`${ks.length} ${ks.length===1?"answer needs":"answers need"} attention.`;const q=F.querySelector(".bad");q.scrollIntoView({block:"center"});const i=q.querySelector("input,textarea,select");i&&i.focus({preventScroll:true});return}
  $("#pwSend").disabled=true;const ok=await save(true);$("#pwSend").disabled=false;if(ok){toast(WRITTEN.includes(w.kind)?"Sent to be written":"Sent for approval");renderPaperwork(w.id)}}}
/* leaving a half-finished form: ask first. Before an automatic or chosen sign-out: save the draft and clear the screen. */
document.addEventListener("click",e=>{if(!dirty||!e.target.closest(".navbar button,#newsBanner"))return;if(confirm("You have answers that are not saved. Leave without saving?")){dirty=false;flush=null}else{e.preventDefault();e.stopImmediatePropagation()}},true);
window.paperworkFlush=async function(){if(dirty&&flush){try{await Promise.race([flush(),new Promise(r=>setTimeout(r,5000))])}catch(e){}}dirty=false;flush=null;const v=$("#view");if(v)v.innerHTML=""};
window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=""}});

async function view(w){const d=w.data||{},W=WRITTEN.includes(w.kind)||w.uploaded;await loadSig();
 const rd=unread(w),rev=w.status==="submitted"&&!rd&&LEAD()&&(!W||w.file_path);
 const answers=()=>(w.kind==="admission"&&d.why?PLAN72:QS[w.kind])(w).map(([h,qs])=>`<h3>${esc(h)}</h3><table class="kv"><tbody>${qs.filter(f=>shown(f,d)).map(f=>`<tr><td>${esc(f.q)}</td><td style="white-space:pre-line">${f.t==="file"?(d[f.k]?`<button class="btn ghost sm" data-fopen="${esc(d[f.k])}">Open</button>`:"Not uploaded"):f.t==="table"?(d[f.k]||[]).map(r=>esc(r.join(" · "))).join("\n"):f.t==="checks"?esc((d[f.k]||[]).join(", ")):esc((d[f.k]||"")+(d[f.k+"_x"]?": "+d[f.k+"_x"]:""))}</td></tr>`).join("")}</tbody></table>`).join("");
 $("#view").innerHTML=nav("paperwork")+CSS+head(w)+`<div id="pwMore"></div><div>`+
 (rd?`<div class="card"><h2 style="margin-top:0">Please read and confirm</h2><p>This was written from the answers and the file. Choose Read the document first. Confirming adds your signature with today's date, then it goes to Ms. Orr.</p><p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="cfOk">It is right</button><button class="btn ghost" id="cfNo">Something needs to change</button></p><div id="cfBox"></div></div>`:rev?`<div class="card"><h2 style="margin-top:0">Your review</h2><p>${W?"Open the finished document and read it through.":"Read the summary below."} Approving adds your signature with today's date${W&&!w.doc?" to the approval record":""}.</p><p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="rvOk">Approve</button><button class="btn ghost" id="rvNo">Needs changes</button></p><div id="rvBox"></div></div>`:w.status==="submitted"?`<div class="card">Waiting for Ms. Orr or Mr. Orr to approve.</div>`:"")+
 `<p class="noprint" style="display:flex;gap:8px;flex-wrap:wrap">${!W&&w.status==="approved"?`<button class="btn" id="pwPrint">Print or save as PDF</button>`:""}${w.doc&&w.status==="approved"?`<button class="btn" id="pwFinal">Print or save as PDF</button>`:w.file_path?`<button class="btn ${W||w.status==="on_file"?"":"ghost"}" data-fopen="${esc(w.file_path)}">${w.status==="submitted"?"Read the document":"Open the finished document"}</button>`:""}${w.docx_path&&w.file_path?`<button class="btn ghost" data-fopen="${esc(w.docx_path)}">Word copy</button>`:""}${!W&&d.cert?`<button class="btn ghost" data-fopen="${esc(d.cert)}">Open the verification certificate (attach a copy)</button>`:""}${w.status==="writing"?`<button class="btn ghost" id="pwEdit">Edit the answers</button>`:""}${WRITTEN.includes(w.kind)&&!w.uploaded&&["writing","submitted"].includes(w.status)?`<label class="btn ghost">${w.file_path?"Replace":"Attach"} the finished document<input type="file" id="attF" accept=".pdf" class="sr-only"></label>`:""}</p>`+
 (w.status==="on_file"||w.status==="cancelled"?`<div class="card">${w.status==="on_file"?"The completed document was uploaded "+esc(stamp(w.submitted_at))+" by "+esc(w.submitted_name)+".":"Marked not needed "+esc(stamp(w.closed_at))+": "+esc(w.closed_note||"")}</div>`:w.uploaded?`<div class="card">This document was completed on paper. Open the file above to read it.</div>`:W?`<div class="card">${answers()}</div>`:w.flag_at?"":`<div class="pwprev">${docHtml(w,d,w.status!=="approved")}</div>`)+`</div>`;$("#pwMore").innerHTML=more(w);
 wireNav();wireHead(w);
 const rk=w.id+":"+w.file_path,gate=()=>{const need=W&&w.file_path&&!READ.has(rk);["#cfOk","#rvOk"].forEach(q=>{const b=$(q);if(b){b.disabled=need;b.title=need?"Open the document first":""}})};
 document.querySelectorAll("[data-fopen]").forEach(b=>b.onclick=()=>{openStored(b.dataset.fopen);if(b.dataset.fopen===w.file_path||b.dataset.fopen===w.docx_path){READ.add(rk);gate()}});gate();
 const conf=async(ok,note)=>{const{error}=await c().rpc("pw_confirm",{p_id:w.id,p_rev:w.rev,p_ok:ok,p_note:note||null});if(error){toast(error.message);return}toast(ok?"Confirmed. It is with Ms. Orr.":"Sent back to be corrected");renderPaperwork(w.id)};
 $("#cfOk")&&($("#cfOk").onclick=()=>conf(true));$("#cfNo")&&($("#cfNo").onclick=()=>{$("#cfBox").innerHTML=`<label for="cfN">What needs to change?</label><textarea id="cfN" maxlength="1000" rows="3" style="width:100%;min-height:80px;font:inherit"></textarea><p><button class="btn sm" id="cfS">Send back</button></p>`;$("#cfN").focus();$("#cfS").onclick=()=>conf(false,$("#cfN").value)});
 $("#pwFinal")&&($("#pwFinal").onclick=()=>finalPdf(w));$("#pwPrint")&&($("#pwPrint").onclick=()=>printDoc(w,d));$("#pwEdit")&&($("#pwEdit").onclick=async()=>form(w,await prefill(w)));
 const at=$("#attF");if(at)at.onchange=async()=>{if(!at.files[0])return;try{const p=await upload(w,at.files[0]);const{error}=await c().rpc("pw_attach",{p_id:w.id,p_rev:w.rev,p_file:p});if(error)throw error;toast("Attached. It is waiting for approval.");renderPaperwork(w.id)}catch(e){toast(e.message||"Could not upload")}};
 const go=async(ok,n)=>{const{error}=await c().rpc("pw_review",{p_id:w.id,p_rev:w.rev,p_ok:ok,p_note:n||null});if(error){toast(error.message);return}toast(ok?"Approved and signed":"Sent back for changes");renderPaperwork(w.id)};
 $("#rvOk")&&($("#rvOk").onclick=()=>go(true));
 $("#rvNo")&&($("#rvNo").onclick=()=>{$("#rvBox").innerHTML=`<label for="rvN">What should change</label><textarea id="rvN" style="width:100%;min-height:80px" maxlength="1000"></textarea><p><button class="btn sm" id="rvS">Send back</button></p>`;$("#rvN").focus();$("#rvS").onclick=()=>go(false,$("#rvN").value)})}

/* ---------- the finished documents ---------- */
const DOCCSS=`.pwdoc{font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;line-height:1.42;color:#222}.pwdoc .mast{text-align:center;border-bottom:3px solid #2E7D4F;padding-bottom:10px;margin-bottom:14px}.pwdoc .mast img{height:.95in}.pwdoc .mast .o{font-size:14pt;font-weight:700;color:#7B4B2A;margin-top:4px}.pwdoc .mast .t{font-size:17pt;color:#2E7D4F;margin:2px 0}.pwdoc .mast .a{font-size:9pt;color:#666}.pwdoc h2{background:#2E7D4F;color:#fff;font-size:11.5pt;margin:16px 0 8px;padding:5px 10px;break-after:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pwdoc h3{font-size:10.5pt;color:#5E3920;margin:10px 0 2px;break-after:avoid}.pwdoc p{margin:0 0 6px;white-space:pre-line;orphans:3;widows:3}.pwdoc table{width:100%;font-size:10pt;line-height:1.35;border-collapse:collapse;margin:4px 0 8px}.pwdoc th,.pwdoc td{border:1px solid #CFC4B8;padding:5px 8px;text-align:left;vertical-align:top;white-space:pre-line}.pwdoc tr{break-inside:avoid}.pwdoc th{background:#F1E8DD;color:#5E3920;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pwdoc .k td:nth-child(odd){background:#F8F4EF;font-weight:700;width:21%;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pwdoc .k td:nth-child(even){width:29%}.pwdoc .know{border:2px solid #7B4B2A;border-radius:8px;padding:4px 14px 8px;margin:12px 0}.pwdoc .know .kt{color:#7B4B2A;font-size:13pt;font-weight:700;margin:6px 0 0;break-after:avoid}.pwdoc .sg{break-inside:avoid;margin-top:14px}.pwdoc .sg td{height:.62in;vertical-align:bottom}.pwdoc .sg img{height:.5in;max-width:2.3in;object-fit:contain;display:block}.pwdoc .draft{background:#FFF4D6;border:1px solid #E9D28A;padding:6px 10px;margin-bottom:10px;font-weight:700}`;
const kv=R=>{R=R.filter(Boolean);let h="";for(let i=0;i<R.length;i+=2)h+=`<tr><td>${esc(R[i][0])}</td><td>${esc(R[i][1])}</td>${R[i+1]?`<td>${esc(R[i+1][0])}</td><td>${esc(R[i+1][1])}</td>`:"<td></td><td></td>"}</tr>`;return`<table class="k"><tbody>${h}</tbody></table>`};
const sec=(t,v)=>`<h3>${esc(t)}</h3><p>${esc(v||"")}</p>`;
const ynp=(d,f)=>d[f.k]===f.why?d[f.k+"_x"]:d[f.k]?f.no:"";
const tbl=(cols,R)=>`<table><thead><tr>${cols.map(x=>`<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${(R||[]).map(r=>`<tr>${cols.map((x,j)=>`<td>${esc(r[j]||"")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
function sigs(w,draft){const row=(lab,name,at)=>{const k=sigKey(name),T=STITLE[k]||[name||"",""],img=!draft&&k&&SIGS[k];return`<tr><td style="width:17%"><b>${lab}</b></td><td style="width:37%">${img?`<img src="${img}" alt="Signature">`:""}</td><td>${esc(T[0])}${T[1]?"\n"+esc(T[1]):""}</td><td style="width:19%">${draft?"":esc(stampDay(at))}</td></tr>`};
 return`<div class="sg"><h2>Signatures</h2><table><thead><tr><th></th><th>Signature</th><th>Name and title</th><th>Date</th></tr></thead><tbody>${row("Prepared by",w.submitted_name,w.submitted_at)}${row("Approved by",w.approved_name,w.approved_at)}</tbody></table></div>`}
function docHtml(w,d,draft){
 const title=w.kind==="closing"?"Foster Home Closing Summary":w.kind==="transfer"?"Foster Home Transfer Summary":d.dest==="Another Benevolent House home"||d.dest==="Another foster home or agency"?"Transfer Summary":"Discharge Summary";
 let h=`<style>${DOCCSS}</style><div class="pwdoc">${draft?`<div class="draft noprint">Preview. Signatures and dates are added when it is approved.</div>`:""}<div class="mast"><img src="${location.origin}/bh-logo.png" alt=""><div class="o">Benevolent House</div><div class="t">${title}</div><div class="a">PO Box 2518, Red Oak, TX 75154 &nbsp;|&nbsp; Office (214) 774-4871 &nbsp;|&nbsp; Fax (214) 651-7323</div></div>`;
 if(w.kind!=="discharge"){const tr=w.kind==="transfer",v=tr?"transfer":"closing",F={};CLOSING(w).forEach(([,q])=>q.forEach(f=>F[f.k]=f));const K=d.kids||[],X=(d.kids_more||[]).filter(r=>r.some(x=>String(x||"").trim())),N=new Set(K.map(k=>k.who||k.id)).size+X.length;const ids=[...new Set(K.map(k=>k.who||k.id))];
  h+=kv([["Family",flip(w.home_label)],[tr?"Transfer requested":"Date closed",fmt(w.event_date)],["First verified",fmt(d.verified)],["Time verified with Benevolent House",d.vtime||""],["Verified for",d.vfor||""],["Children fostered in the last two years",String(N)],tr?["Receiving agency",(d.to_agency||"")+"\n"+(d.to_contact||"")]:["Verification certificate","Copy attached"],tr?["Verification certificate","Copy attached"]:null]);
  h+=`<h2>Reason for the ${v}</h2><p>${esc(d.reason||"")}</p>${tr?"":`<p>${esc(d.required==="Yes"?"Benevolent House required the closing. "+(d.required_x||""):d.required?F.required.no:"")}</p>`}`;
  h+=`<h2>The family and home</h2>${sec("Addresses in the past two years",d.addresses)}${sec("Household at the time of "+v,d.household)}${sec("Strengths of the family",d.strengths)}`;
  h+=`<h2>Children fostered in the last two years</h2>${N?tbl(["Child","Age when placed","Dates in the home","Type of services","Reason for discharge"],K.map(k=>["Child "+(ids.indexOf(k.who||k.id)+1),k.age,fmt(k.from)+" to "+(k.to?fmt(k.to):tr?"present":fmt(w.event_date)),k.svc,k.why||(k.to?"":"The child was placed in the home at the time of "+v+".")]).concat(X.map((r,i)=>["Child "+(ids.length+i+1)].concat(r)))):`<p>No children were placed in the home in the two years before the ${v}.</p>`}`;
  h+=`<h2>Compliance and safety</h2>${[["Other limitations on the verification","limits"],["Risk indicators","risk"],["Compliance or development plans in the past 12 months","plan"],["Closure recommendation, corrective action or adverse action","cap"],["Pending investigations","inv"],["Unresolved deficiencies","def"]].map(([t,k])=>sec(t,ynp(d,F[k]))).join("")}`;
  h+=`<h2>Recommendation</h2>${sec("Future verification",({"Recommended":"Benevolent House recommends this home for future verification.","Recommended with limitations":"Benevolent House recommends this home for future verification with these limitations: "+(d.future_lim||""),"Not recommended":"Benevolent House does not recommend this home for future verification."})[d.future])}${sec("Basis for the recommendation",d.basis)}${tr?"":sec("Reopening the home",({"Yes":"Benevolent House recommends reopening the home if the family asks to return.","Yes, with conditions":"Benevolent House recommends reopening the home with these conditions: "+(d.reopen_why||""),"No":"Benevolent House does not recommend reopening the home. "+(d.reopen_why||"")})[d.reopen])}`;
 }else{const p=plOf(w)||{},n=first(p.child_name),nm=flip(p.child_name);
  h+=kv([["Child",nm],["Date of birth",fmt(p.child_dob)+(p.child_dob?" (age "+ageOn(p.child_dob,w.event_date)+")":"")],["Placed",fmt(p.placement_date)],["Discharged",fmt(w.event_date)+(d.time?", "+d.time:"")],["Time in this home",spanWords(p.placement_date,w.event_date)],["Caregivers",flip(w.home_label)],["Service level",d.level||""],["Caseworker",(d.cw||"").replace(/, /g,"\n")],["Type of discharge",d.type||""],RUN(d)?null:["Destination",d.dest||""]]);
  h+=`<div class="know"><div class="kt">Getting to know ${esc(n)}</div>${sec("What "+n+" loves, is good at and is proud of",d.shines)}${sec("Daily routine, sleep and food",d.routine)}${sec("What can be hard",d.triggers)}${sec("What helps",d.calms)}</div>`;
  const R=RUN(d),A=ADULT(d);h+=`<h2>${STAY(d)||R?"The discharge":"The move"}</h2>${sec("Why the placement ended",d.why)}`+(R?sec("When "+n+" was last seen and who was notified",d.run)+sec("Belongings and medication",d.held):kv([A?null:["Released to",d.to_name||""],A?null:["Authority to take custody",d.authority||""],["Summary provided to",d.recv||""],d.escort?["Accompanied by",d.escort]:null,["Planned with",d.team||""],["Belongings given to",d.belong||""]]));
  if(!R)h+=sec("Preparing "+n,(d.team_rec||"")+"\n"+(d.told==="Yes"?`${n} was told on ${fmt(d.told_on)}.${d.told_short?" "+d.told_short:""}`:(d.told_x||"")))+sec(n+"'s response",d.response);
  h+=`<h2>Services and needs</h2>${sec("Services provided during this placement",d.services)}${sec("Current behaviors and needs",d.behaviors)}${sec("Recommended services",d.recs)}${sec("School or child care",d.school)}${sec("Family and sibling connections",d.family)}`;
  h+=`<h2>Health</h2>${sec("Physical condition, health conditions and allergies",d.health)}${sec("Doctor, dentist and therapist",d.doctors)}${sec("Last checkups",d.checkups)}<h3>Medications</h3>${d.hasmeds==="Yes"?tbl(["Medication","Dose","How often","What it is for"],d.meds)+(R?"":`<p>Medication was given to: ${esc(d.meds_to||"")}</p>`):d.hasmeds?`<p>${esc(n)} does not take any medication.</p>`:""}`;
  h+=`<h2>Upcoming appointments and resources</h2>${d.hasappt==="Yes"?tbl(["Date and time","With","Phone or address","What for"],d.appts):d.hasappt?`<p>No appointments were scheduled at the time of discharge.</p>`:""}<h3>People and resources</h3>${tbl(["Name or program","How they can help","Phone or email"],d.res)}`;
  h+=`<h2>Background information</h2>${sec("Incidents and investigations",ynp(d,{k:"open_inc",why:"Yes",no:"There are no unresolved incidents or investigations."}))}${sec("Assessments and evaluations",d.assess)}${sec("Records sent",(d.docs||[]).join(", "))}`}
 return h+sigs(w,draft)+(w.kind==="discharge"&&w.provided_on?`<p style="margin-top:8px"><b>Summary provided to:</b> ${esc(w.provided_to)}, ${esc(fmt(w.provided_on))}</p>`:"")+`</div>`}
/* a written document plus its signature page */
async function finalPdf(w){const t=window.open("","_blank");try{await loadSig();const{data,error}=await c().storage.from("paperwork").createSignedUrl(w.file_path,300);if(error)throw error;
 if(!window.PDFLib)await new Promise((ok,no)=>{const x=document.createElement("script");x.src="../pdf-lib.min.js";x.onload=ok;x.onerror=no;document.head.appendChild(x)});
 const{PDFDocument,StandardFonts,rgb}=PDFLib,doc=await PDFDocument.load(await (await fetch(data.signedUrl)).arrayBuffer()),F=await doc.embedFont(StandardFonts.Helvetica),B=await doc.embedFont(StandardFonts.HelveticaBold),pg=doc.addPage([612,792]),G=rgb(.18,.49,.31),K=rgb(.13,.13,.13);
 const tx=(s,x,y,z,f,k)=>pg.drawText(String(s),{x,y,size:z||10.5,font:f||F,color:k||K});tx("Benevolent House",54,730,13,B,rgb(.48,.29,.16));tx(KIND[w.kind]+": "+subject(w),54,712,11);pg.drawRectangle({x:54,y:676,width:504,height:22,color:G});tx("Signatures",62,683,11.5,B,rgb(1,1,1));
 let y=610;for(const[l,n,at]of[["Prepared by",w.confirmed_name,w.confirmed_at],["Approved by",w.approved_name,w.approved_at]]){const k=sigKey(n),T=STITLE[k]||[n||"",""];tx(l,54,y+30,10.5,B);if(k&&SIGS[k]){const im=/^data:image\/png/.test(SIGS[k])?await doc.embedPng(SIGS[k]):await doc.embedJpg(SIGS[k]),q=Math.min(170/im.width,44/im.height);pg.drawImage(im,{x:140,y:y+14,width:im.width*q,height:im.height*q})}tx(T[0],330,y+34,10.5,B);tx(T[1],330,y+20,10);tx(stampDay(at),54+400+20,y+34,10);pg.drawLine({start:{x:54,y:y},end:{x:558,y:y},thickness:.7,color:rgb(.81,.77,.72)});y-=74}
 doc.setAuthor("Benevolent House");doc.setCreator("Benevolent House");doc.setProducer("Benevolent House");doc.setTitle(KIND[w.kind]+" - "+subject(w));const u=URL.createObjectURL(new Blob([await doc.save()],{type:"application/pdf"}));if(t)t.location=u;else location.href=u}catch(e){if(t)t.close();toast("Could not open the document")}}
async function printDoc(w,d){let cert="";if(d.cert){if(/\.(jpe?g|png|webp)$/i.test(d.cert)){const r=await c().storage.from("certificates").createSignedUrl(d.cert,300);if(r.data)cert=`<div style="break-before:page;text-align:center"><img src="${esc(r.data.signedUrl)}" alt="Verification certificate" style="max-width:100%;max-height:9.2in"></div>`}if(!cert){openStored(d.cert);toast("The certificate opened in its own tab. Print it too and place it behind the summary.")}}
 const t=`Benevolent House ${KIND[w.kind]} - ${subject(w)}`;const f=document.createElement("iframe");f.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0";document.body.appendChild(f);
 const x=f.contentDocument;x.open();x.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(t)}</title><style>@page{size:letter;margin:.6in .65in .7in;@top-right{content:"${subject(w).replace(/[^A-Za-z0-9 ,.\-]/gu,ch=>"\\"+ch.codePointAt(0).toString(16)+" ")}";font:8.5pt Arial;color:#666}@bottom-center{content:"Page " counter(page) " of " counter(pages);font:8.5pt Arial;color:#666}}body{margin:0}.noprint{display:none}</style></head><body>${docHtml(w,d,false)}${cert}</body></html>`);x.close();
 const old=document.title;const go=()=>{document.title=t;try{f.contentWindow.focus();f.contentWindow.print()}catch(e){}document.title=old;setTimeout(()=>f.remove(),60000)};
 Promise.all([...x.images].map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r}))).then(()=>setTimeout(go,150))}
})();
