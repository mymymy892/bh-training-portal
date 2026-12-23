/* Staff Dashboard: Time Away and Respite (leadership and staff with the Manage families permission). */
(function(){
const OFFICE_CHECKS=[["provider_phone","Provider confirmed by phone (required to approve)"],["ten_days","10 or more days notice"],["bgc","Provider background checks on file"],["t3c_home","T3C: provider is a verified BH home, TST-FC complete"],["mbh","Mental and Behavioral Health package: home verified for treatment services"],["parent","Respite: parent or caseworker informed; plan and length explained to child"],["conflict","No conflict of care with children already in the provider home"]];
const STATUS={notice:["none","Notice"],pending:["due","Waiting"],approved:["ok","Approved"],not_approved:["over","Not approved"],cancelled:["none","Cancelled"]};
let TA=[],TS=[],OFF={},calMonth=null,openId=null,tab="queue";
const dt=d=>new Date(d).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
const day=d=>new Date(d).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
const nightsOf=(a,b)=>{const s=new Date(a),e=new Date(b);s.setHours(0,0,0,0);e.setHours(0,0,0,0);return Math.max(0,Math.round((e-s)/864e5))};
function bizDays(from){let d=new Date(from),n=0;const now=new Date();d.setDate(d.getDate()+1);d.setHours(0,0,0,0);while(d<=now){const w=d.getDay();if(w&&w<6)n++;d.setDate(d.getDate()+1)}return n}
function kindLabel(x){return x.kind==="care"||x.kind==="emergency"?(x.care_type==="respite"?"Respite":"Overnight care")+(x.kind==="emergency"?", emergency":""):x.kind==="trip"?"Trip":"Sleepover"}
const signersOf=id=>TS.filter(s=>s.request_id===id);
const nameOf=id=>{const p=(typeof PEOPLE!=="undefined"?PEOPLE:[]).find(p=>p.id===id);return p?p.full_name:""};
function flags(x){const f=[];const now=Date.now(),start=new Date(x.start_at);
 if(x.kind==="emergency")f.push(["over","Emergency"]);
 if(x.kind==="care"&&(start-new Date(x.created_at))/864e5<10)f.push(["due","Under 10 days notice"]);
 if((x.children||[]).some(k=>k.t3c))f.push(["due","T3C"]);
 if(x.kind==="trip"&&x.region&&x.region!=="texas")f.push(["due",x.region==="outside_us"?"Outside the U.S.":"Out of state"]);
 if(x.kind==="trip"&&x.dfps_needed&&!x.dfps_approved&&x.status==="notice"){const late=start<now,soon=(start-now)/864e5<=3;f.push([late||soon?"over":"due",late?"Trip started, caseworker approval not confirmed":"Caseworker approval not confirmed"])}
 if(x.kind==="trip"&&x.dfps_approved&&x.dfps_marked_role==="family")f.push(["none","Family says caseworker approved"]);
 if(x.kind==="emergency"&&x.status==="pending")f.push(["due","Approved by phone, needs sign-off"]);
 if(x.kind==="emergency"&&x.source==="portal"&&x.phone_approved_at&&bizDays(x.phone_approved_at)>1&&new Date(x.created_at)-new Date(x.phone_approved_at)>864e5)f.push(["over","Form filed late"]);
 if(x.status==="pending"){const b=bizDays(x.created_at);
  if(start<now&&x.kind!=="emergency")f.push(["over","Started without approval"]);
  else if(start>=now&&(start-now)/864e5<=3)f.push(["over","Starts within 3 days"]);
  if(b>=2)f.push(["over","Waiting "+b+" business days, supervisor follow-up"]);else if(b>=1)f.push(["due","Waiting 1 business day, case manager follow-up"]);
  const un=signersOf(x.id).filter(s=>!s.signed_at).length;if(un)f.push(["none",un+" signature"+(un>1?"s":"")+" missing"])}
 if(x.source!=="portal")f.push(["none","Logged from "+x.source]);
 return f}
const pills=f=>f.map(([k,t])=>`<span class="pill ${k}">${esc(t)}</span>`).join(" ");

window.renderAway=async function(){DN.at("away",null,"Family Time Away");
 $("#view").innerHTML=nav("away")+`<div class="card">Loading…</div>`;wireNav();
 const c=BHC.client();const[a,b,o]=await Promise.all([c.from("time_away").select("*").order("start_at"),c.from("time_away_signers").select("*"),c.from("time_away_office").select("*")]);
 OFF={};(o.data||[]).forEach(r=>OFF[r.request_id]=r.office||{});
 if(a.error){$("#view").innerHTML=nav("away")+`<div class="card">Could not load: ${esc(a.error.message)}</div>`;wireNav();return}
 TA=a.data||[];TS=b.data||[];draw()};
window.awayPendingCount=()=>TA.filter(x=>x.status==="pending").length;

function draw(){
 const tabs=[["queue","Requests"],["cal","Calendar"],["days","T3C respite days"],["log","Log a paper or phone request"]];
 $("#view").innerHTML=nav("away")+`<h1>Time away and respite</h1>
 <p class="lead">Trips, sleepovers, overnight care and respite from every home, in one place. Staff with the Manage families permission see this tab.</p>
 ${(()=>{const now=Date.now(),pend=TA.filter(x=>x.status==="pending"),soon=pend.filter(x=>{const d=(new Date(x.start_at)-now)/864e5;return d>=0&&d<=3}).length,late=pend.filter(x=>new Date(x.start_at)<now&&x.kind!=="emergency").length,trips=TA.filter(x=>x.kind==="trip"&&x.status==="notice"&&x.dfps_needed&&!x.dfps_approved&&new Date(x.end_at)>now).length;
   return `<div class="card" style="border-left:4px solid ${soon||late?"var(--red)":"var(--line)"}"><b>Needs action today:</b> ${pend.length} waiting for a decision, ${soon} starting within 3 days, ${late} started without approval, ${trips} ${trips===1?"trip":"trips"} without confirmed caseworker approval.</div>`})()}
 <style>.rtabs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}.rtabs button{background:#fff;border:1px solid var(--line);border-radius:999px;padding:8px 14px;font:inherit;font-weight:600;cursor:pointer;min-height:44px}.rtabs button[aria-selected="true"]{background:var(--brown,#7B4B2A);border-color:var(--brown,#7B4B2A);color:#fff}</style><div class="rtabs" role="tablist">${tabs.map(([k,t])=>`<button role="tab" aria-selected="${tab===k}" data-tab="${k}">${t}</button>`).join("")}</div><div id="awayBody"></div>`;
 wireNav();document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;draw()});
 ({queue,cal,days,log})[tab]()}

function card(x){
 const st=STATUS[x.status]||["none",x.status];const open=openId===x.id;const sg=signersOf(x.id);
 const head=`<button class="btn ghost sm" data-open="${x.id}" aria-expanded="${open}" style="width:100%;justify-content:space-between;text-align:left"><span><b>${esc(x.home_label)}</b>&nbsp;&middot; ${esc(kindLabel(x))}&nbsp;&middot; ${esc(day(x.start_at))} to ${esc(day(x.end_at))}</span><span class="pill ${st[0]}">${st[1]}</span></button>`;
 const fl=pills(flags(x));
 if(!open)return`<div style="margin:8px 0">${head}${fl?`<div style="margin:4px 2px">${fl}</div>`:""}</div>`;
 const pv=x.provider||{};
 const kids=(x.children||[]).map(k=>`${esc(k.name)}${k.dob?", born "+esc(day(k.dob+"T12:00")):""}${k.level?", "+esc(k.level):""}${k.t3c?" (T3C)":""}`).join("<br>");
 const info=(x.info_given||[]).length;
 return`<div class="card" style="margin:8px 0">${head}<div style="margin:6px 2px">${fl}</div>
 <table class="hometable"><tbody>
 <tr><td>Children</td><td>${kids}</td></tr>
 <tr><td>When</td><td>${esc(dt(x.start_at))} to ${esc(dt(x.end_at))} (${nightsOf(x.start_at,x.end_at)} nights)</td></tr>
 ${x.destination?`<tr><td>Destination</td><td>${esc(x.destination)}</td></tr>`:""}
 ${x.location?`<tr><td>Where</td><td>${esc(x.location)}</td></tr>`:""}
 ${pv.names?`<tr><td>${x.kind==="sleepover"?"Supervising adult":"Provider"}</td><td>${esc(pv.names)}${pv.phone?"&nbsp;&middot; "+esc(pv.phone):""}${pv.email?"&nbsp;&middot; "+esc(pv.email):""}${pv.type?"<br><span class='small muted'>"+({bh:"Verified BH foster home",other_agency:"Home with "+esc(pv.agency_name||"another agency"),vetted:"Adult approved through BH"}[pv.type]||"")+"</span>":""}</td></tr>`:""}
 ${x.kind==="care"||x.kind==="emergency"?`<tr><td>Child information</td><td>${info} of 7 items checked by the family</td></tr>`:""}
 ${x.pay_terms?`<tr><td>Payment terms</td><td>${esc(x.pay_terms)}</td></tr>`:""}
 ${x.phone_approved_by?`<tr><td>Phone approval</td><td>${esc(x.phone_approved_by)}${x.phone_approved_at?", "+esc(dt(x.phone_approved_at)):""}</td></tr>`:""}
 ${x.notes?`<tr><td>Notes</td><td>${esc(x.notes)}</td></tr>`:""}
 <tr><td>Sent</td><td>${esc(dt(x.created_at))} by ${esc(x.submitted_name||nameOf(x.created_by)||"staff")}</td></tr>
 ${sg.map(s=>`<tr><td>${s.role==="provider"?"Provider signature":"Agency signature"}</td><td>${s.signed_at?`${esc(s.signed_name)}, ${esc(dt(s.signed_at))}${s.signed_how==="paper"?" (paper)":""}`:`<span class="pill due">Not signed</span> <span class="small muted">${s.email?(s.emailed_at?"Emailed to "+esc(s.email):s.email_error?"Email to "+esc(s.email)+" failed":"Email to "+esc(s.email)+" not sent yet"):"No email on file"}</span> ${x.status==="pending"?`<button class="btn ghost sm" data-resend="${s.id}" data-email="${esc(s.email||"")}">Send email</button>`:""} <button class="btn ghost sm" data-copy="${s.token}">Copy link</button> ${area("requests","edit")&&x.status==="pending"?`<button class="btn ghost sm" data-paper="${s.id}">Signed on paper</button>`:""}`}</td></tr>`).join("")}
 ${x.decided_at?`<tr><td>Decision</td><td>${esc(STATUS[x.status][1])} by ${esc(nameOf(x.decided_by)||"staff")}, ${esc(dt(x.decided_at))}${x.decision_note?"<br>"+esc(x.decision_note):""}${OFF[x.id]?"<br><span class='small muted'>Office checks: "+(OFFICE_CHECKS.filter(([k])=>OFF[x.id][k]).map(([,t])=>esc(t)).join("; ")||"none checked")+"</span>":""}</td></tr>`:""}
 ${x.kind==="trip"&&x.dfps_needed?`<tr><td>Caseworker approval</td><td>${x.dfps_approved?(x.dfps_marked_role==="family"?"Family says approved":"Confirmed by staff")+(x.dfps_marked_at?", "+esc(dt(x.dfps_marked_at)):""):"Not confirmed"}</td></tr>`:""}
 </tbody></table>
 ${x.status==="pending"&&area("requests","edit")?`<h3>Office checks</h3>${OFFICE_CHECKS.map(([k,t])=>`<label style="display:flex;gap:8px;align-items:center;font-weight:400;margin:6px 0"><input type="checkbox" class="oc" value="${k}" style="width:auto"> ${esc(t)}</label>`).join("")}
 <div class="frow" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px"><div><label for="pcb">Phone call made by</label><input id="pcb" value="${esc((ME&&ME.full_name)||"")}"></div><div><label for="pcd">Date of call</label><input id="pcd" type="date" value="${new Date().toLocaleDateString("en-CA")}"></div></div>
 <label for="dn">Note to the family <span class="small muted">(optional)</span></label><textarea id="dn" rows="2" style="width:100%"></textarea>
 <p style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" data-dec="1">Approve</button><button class="btn ghost" data-dec="0">Not approved</button></p>`:""}
 ${x.kind==="trip"&&x.dfps_needed&&(!x.dfps_approved||x.dfps_marked_role==="family")&&x.status==="notice"&&area("requests","edit")?`<p><button class="btn ghost sm" data-dfps="${x.id}">Caseworker approval received</button></p>`:""}
 </div>`}

function wireCards(){
 document.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{openId=openId===+b.dataset.open?null:+b.dataset.open;draw()});
 document.querySelectorAll("[data-copy]").forEach(b=>b.onclick=async()=>{const u=location.origin+"/sign/?t="+b.dataset.copy;try{await navigator.clipboard.writeText(u);toast("Signing link copied")}catch(e){prompt("Copy this link:",u)}});
 document.querySelectorAll("[data-resend]").forEach(b=>b.onclick=async()=>{const e=prompt("Send the signing email to this address (change it if needed):",b.dataset.email||"");if(e===null)return;const{error}=await BHC.client().rpc("ta_resend",{p_signer:+b.dataset.resend,p_email:e.trim()});if(error){toast(error.message);return}
  try{const ses=await BHC.session();const r=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/time-away-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({request_id:openId})});const j=await r.json();toast(j.sent?"Email sent":"Email not sent: "+((j.errors||[])[0]||j.error||"unknown"))}catch(err){toast("Email not sent")}renderAway()});
 document.querySelectorAll("[data-paper]").forEach(b=>b.onclick=async()=>{const n=prompt("Name of the person who signed the paper form:");if(!n||n.trim().length<3)return;const{error}=await BHC.client().rpc("ta_mark_signed",{p_signer:+b.dataset.paper,p_name:n.trim()});if(error){toast("Could not save: "+error.message);return}toast("Saved");renderAway()});
 document.querySelectorAll("[data-dfps]").forEach(b=>b.onclick=async()=>{const{error}=await BHC.client().rpc("ta_dfps_ok",{p_id:+b.dataset.dfps});if(error){toast("Could not save: "+error.message);return}toast("Saved");renderAway()});
 document.querySelectorAll("[data-dec]").forEach(b=>b.onclick=async()=>{const ok=b.dataset.dec==="1";if(!confirm(ok?"Approve this request? This is the Benevolent House signature.":"Mark this request not approved?"))return;
  const office={};document.querySelectorAll(".oc").forEach(c=>office[c.value]=c.checked);office.by=(ME&&ME.full_name)||"";office.phone_by=($("#pcb")||{}).value||"";office.phone_date=($("#pcd")||{}).value||"";
  if(ok&&!office.provider_phone){toast("Call the provider to confirm, then check that box before approving.");return}
  const{error}=await BHC.client().rpc("ta_decide",{p_id:openId,p_approve:ok,p_note:($("#dn")||{}).value||"",p_office:office});
  if(error){toast(error.message);return}toast(ok?"Approved":"Saved");renderAway()})}

function queue(){
 const now=Date.now();
 const pending=TA.filter(x=>x.status==="pending"||(x.kind==="trip"&&x.status==="notice"&&x.dfps_needed&&!x.dfps_approved&&new Date(x.end_at)>now)).sort((a,b)=>new Date(a.start_at)-new Date(b.start_at));
 const upcoming=TA.filter(x=>["approved","notice"].includes(x.status)&&new Date(x.end_at)>now&&!pending.includes(x)).sort((a,b)=>new Date(a.start_at)-new Date(b.start_at));
 const recent=TA.filter(x=>!(x.status==="pending")&&new Date(x.end_at)<=now).sort((a,b)=>new Date(b.start_at)-new Date(a.start_at)).slice(0,25);
 $("#awayBody").innerHTML=`<h2>Needs a decision or follow-up (${pending.length})</h2>${pending.length?pending.map(card).join(""):`<div class="card small muted">Nothing waiting.</div>`}
 <h2>Away now or coming up (${upcoming.length})</h2>${upcoming.length?upcoming.map(card).join(""):`<div class="card small muted">No one is scheduled to be away.</div>`}
 <h2>Recent</h2>${recent.length?recent.map(card).join(""):`<div class="card small muted">No past requests yet.</div>`}`;
 wireCards()}

function cal(){
 const base=calMonth||new Date();const y=base.getFullYear(),m=base.getMonth();
 const first=new Date(y,m,1),last=new Date(y,m+1,0);const pad=first.getDay();
 const items=TA.filter(x=>!["cancelled","not_approved"].includes(x.status));
 let cells="";for(let i=0;i<pad;i++)cells+=`<div class="cday off"></div>`;
 for(let d=1;d<=last.getDate();d++){const ds=new Date(y,m,d),de=new Date(y,m,d,23,59);
  const on=items.filter(x=>new Date(x.start_at)<=de&&new Date(x.end_at)>=ds);
  cells+=`<div class="cday"><div class="cnum">${d}</div>${on.map(x=>`<button class="cchip ${x.status}" data-go="${x.id}" title="${esc(x.home_label+": "+kindLabel(x))}">${esc(x.home_label)}</button>`).join("")}</div>`}
 $("#awayBody").innerHTML=`<style>.calg{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.chd{font-size:.8rem;color:var(--muted);text-align:center}.cday{background:#fff;border:1px solid var(--line);border-radius:8px;min-height:84px;padding:4px}.cday.off{background:transparent;border:0}.cnum{font-size:.8rem;color:var(--muted)}.cchip{display:block;width:100%;text-align:left;border:0;border-radius:6px;padding:2px 5px;margin:2px 0;font-size:.72rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;background:#E3F1E8;color:#1f5a37}.cchip.pending{background:#FFF1CC;color:#6b5100}.cchip.notice{background:#E8EEF6;color:#244a73}@media(max-width:700px){.cday{min-height:60px}.cchip{font-size:.62rem}}</style>
 <div style="display:flex;align-items:center;gap:10px;margin:8px 0"><button class="btn ghost sm" id="cp" aria-label="Previous month">‹</button><h2 style="margin:0">${first.toLocaleDateString("en-US",{month:"long",year:"numeric"})}</h2><button class="btn ghost sm" id="cn" aria-label="Next month">›</button></div>
 <p class="small muted"><span class="pill ok">Approved</span> <span class="pill due">Waiting</span> <span class="pill none">Notice (trip or sleepover)</span></p>
 <div class="calg">${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=>`<div class="chd">${d}</div>`).join("")}${cells}</div>`;
 $("#cp").onclick=()=>{calMonth=new Date(y,m-1,1);cal()};$("#cn").onclick=()=>{calMonth=new Date(y,m+1,1);cal()};
 document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{openId=+b.dataset.go;tab="queue";draw();const el=document.querySelector(`[data-open="${openId}"]`);el&&el.scrollIntoView({block:"center"})})}

function days(){
 const now=new Date();const fyStart=new Date(now.getMonth()>=8?now.getFullYear():now.getFullYear()-1,8,1);const fyEnd=new Date(fyStart.getFullYear()+1,7,31,23,59);
 const m={};TA.filter(x=>(x.kind==="care"||x.kind==="emergency")&&x.status==="approved").forEach(x=>{
  (x.children||[]).filter(k=>k.t3c).forEach(k=>{const s=new Date(Math.max(new Date(x.start_at),fyStart)),e=new Date(Math.min(new Date(x.end_at),fyEnd));if(e<=s)return;
   const key=(k.name||"").trim().toLowerCase()+"|"+(k.dob||"");m[key]=m[key]||{name:k.name,dob:k.dob,home:x.home_label,n:0,list:[],r:[]};
   m[key].r.push([+s,+e]);m[key].list.push(day(x.start_at)+" to "+day(x.end_at))})});
 Object.values(m).forEach(v=>{v.r.sort((a,b)=>a[0]-b[0]);let tot=0,cs=null,ce=null;v.r.forEach(([s,e])=>{if(cs===null){cs=s;ce=e}else if(s<=ce){ce=Math.max(ce,e)}else{tot+=ce-cs;cs=s;ce=e}});if(cs!==null)tot+=ce-cs;v.n=Math.max(1,Math.ceil(tot/864e5))});
 const rows=Object.values(m).sort((a,b)=>b.n-a.n);
 $("#awayBody").innerHTML=`<div class="card"><p style="margin-top:0"><b>Staff only.</b> Approved overnight care and respite days for children marked T3C, counted from September 1, ${fyStart.getFullYear()} to August 31, ${fyStart.getFullYear()+1}. Families never see this count.</p>
 ${rows.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Child</th><th>Home</th><th>Days</th><th>Stays</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.name)}</b>${r.dob?"<br><span class='small muted'>born "+esc(day(r.dob+"T12:00"))+"</span>":""}</td><td>${esc(r.home)}</td><td><b>${r.n}</b></td><td class="small">${r.list.map(esc).join("<br>")}</td></tr>`).join("")}</tbody></table></div>`:`<p class="small muted">No approved T3C respite yet this year.</p>`}</div>`}

function log(){
 if(!area("requests","edit")){$("#awayBody").innerHTML=`<div class="card">You can look at requests here, but not log new ones.</div>`;return}
 const homes=[...new Set((typeof APPROVED!=="undefined"?APPROVED:[]).filter(a=>a.home_label&&a.access==="caregiver"&&a.caregiver_type!=="Contracted Provider").map(a=>a.home_label))].sort();
 $("#awayBody").innerHTML=`<div class="card"><p style="margin-top:0">Use this when a family sends the paper form or calls, so every arrangement lives in the portal.</p>
 <div class="frow"><div><label for="lh">Home</label><select id="lh"><option value="">Choose a home</option>${homes.map(h=>`<option>${esc(h)}</option>`).join("")}</select></div>
 <div><label for="ls">Came in by</label><select id="ls"><option value="paper">Paper form</option><option value="phone">Phone</option></select></div>
 <div><label for="lk">Type</label><select id="lk"><option value="care">Overnight care or respite</option><option value="emergency">Emergency care</option><option value="trip">Trip</option><option value="sleepover">Sleepover</option></select></div></div>
 <label for="lc">Children (one per line: name, date of birth as MM/DD/YYYY, then T3C if served under T3C)</label><textarea id="lc" rows="3" style="width:100%" placeholder="Sample Child, 03/14/2015, T3C"></textarea>
 <div class="frow"><div><label for="la">Start</label><input id="la" type="datetime-local"></div><div><label for="lb">End</label><input id="lb" type="datetime-local"></div></div>
 <label for="ll">Where the child will stay or destination</label><input id="ll" style="width:100%">
 <div class="frow"><div><label for="lp">Provider or supervising adult</label><input id="lp"></div><div><label for="lpt">Provider type</label><select id="lpt"><option value="bh">Verified BH foster home</option><option value="other_agency">Home with another agency</option><option value="vetted">Adult approved through BH</option></select></div></div>
 <label for="ln">Notes</label><textarea id="ln" rows="2" style="width:100%"></textarea>
 <p class="small muted">Respite and overnight care still need the provider's signature: after saving, use "Signed on paper" or copy the signing link.</p>
 <p><button class="btn" id="lsave">Save</button></p><p class="small" id="lerr" style="color:var(--red)"></p></div>
 <style>.frow{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}</style>`;
 $("#lsave").onclick=async()=>{const e=$("#lerr");e.textContent="";const h=$("#lh").value,k=$("#lk").value,a=$("#la").value,b=$("#lb").value;
  const kids=$("#lc").value.split("\n").map(l=>l.trim()).filter(Boolean).map(l=>{const p=l.split(",").map(s=>s.trim());const md=(p[1]||"").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return{name:p[0],dob:md?`${md[3]}-${md[1].padStart(2,"0")}-${md[2].padStart(2,"0")}`:"",t3c:/t3c/i.test(p.slice(2).join(" "))}});
  if(!h||!kids.length||!a||!b){e.textContent="Choose the home and add the children and dates.";return}
  if(new Date(b)<=new Date(a)){e.textContent="The end must be after the start.";return}
  const care=k==="care"||k==="emergency";const hrs=(new Date(b)-new Date(a))/36e5;
  if(care&&kids.some(c=>c.t3c)&&$("#lpt").value!=="bh"){e.textContent="A child served under T3C may stay only in a verified BH foster home.";return}
  const p={kind:k,children:kids,start_at:new Date(a).toISOString(),end_at:new Date(b).toISOString(),notes:$("#ln").value.trim(),submitted_name:"Logged by "+((ME&&ME.full_name)||"staff")};
  if(k==="trip")p.destination=$("#ll").value.trim();else p.location=$("#ll").value.trim();
  if(care){p.care_type=hrs>72?"respite":"overnight";p.provider={names:$("#lp").value.trim(),type:$("#lpt").value}}else if(k==="sleepover")p.provider={names:$("#lp").value.trim()};
  if(k==="emergency"){p.phone_approved_by=(ME&&ME.full_name)||"";p.phone_approved_at=new Date().toISOString()}
  const{error}=await BHC.client().rpc("ta_staff_log",{p,p_home:h,p_source:$("#ls").value});
  if(error){e.textContent="Could not save: "+error.message;return}toast("Saved");tab="queue";renderAway()}}
})();
