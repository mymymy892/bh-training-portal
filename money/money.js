/* Benevolent House: leadership-only page. The database refuses everyone else, so this file holds no figures. */
(function(){
const $=s=>document.querySelector(s),app=$("#app"),dlg=$("#dlg");
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const usd=n=>n==null||isNaN(n)?"":(n<0?"-":"")+"$"+Math.abs(+n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const D=s=>s?new Date(String(s).slice(0,10)+"T12:00:00"):null;
const fd=s=>{const d=D(s);return d?(d.getMonth()+1)+"/"+d.getDate()+"/"+d.getFullYear():""};
const fmd=s=>{const d=D(s);return d?(d.getMonth()+1)+"/"+d.getDate():""};
const ymd=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const addDays=(s,n)=>{const d=D(s);d.setDate(d.getDate()+n);return ymd(d)};
const days=(a,b)=>Math.round((D(b)-D(a))/864e5);
const MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
const mName=s=>{const d=D(s);return MONTHS[d.getMonth()]+" "+d.getFullYear()};
const LEVELS={basic:"Basic",standard:"Standard",moderate:"Moderate",specialized:"Specialized",intense:"Intense",therapeutic:"Therapeutic"};
const lvl=c=>LEVELS[c]||"Not set";
const levelCode=t=>{t=String(t||"");return /therap|thp|tep|treatment/i.test(t)?"therapeutic":/intens/i.test(t)?"intense":/spec|tier ?3/i.test(t)?"specialized":/mod|tier ?2/i.test(t)?"moderate":/standard/i.test(t)?"standard":/basic|baisc|tier ?1/i.test(t)?"basic":null};
const sum=(a,f)=>a.reduce((t,x)=>t+(+f(x)||0),0);
const key1=s=>String(s||"").toLowerCase().split(/[ ,&]/)[0];
let TAB="home",MONTH=null,DATA=null,SETUP=null,PAYER=null,REV=true,sb=null;

/* Straight adoption placements: counted and shown, but no daily payment, so they stay out of every total and alert. */
const ADOPT="adoption";
function expTxt(ex,none){const miss=new Set(ex.filter(x=>x.rate==null).map(x=>x.pid||x.child)).size,t=sum(ex,x=>x.billing);return !miss?usd(t):t>0?`at least ${usd(t)} (${miss} ${miss===1?"child has":"children have"} no rate on file yet)`:none}
function adoptCard(){const k={};(DATA.adopt||[]).forEach(l=>{(k[l.pid||l.child]=k[l.pid||l.child]||[]).push(l)});const ids=Object.keys(k);
 return `<div class="card"><h2 style="margin-top:0">Pending adoptions (${ids.length})</h2>${ids.length?`<div class="tscroll"><table><thead><tr><th>Child</th><th>PID</th><th>Home</th><th>Legal county</th><th>Placed</th><th class="num">Days in ${esc(mName(MONTH))}</th></tr></thead><tbody>${ids.map(i=>{const r=k[i],l=r[r.length-1];return `<tr><td>${esc(l.child)}</td><td>${esc(l.pid||"")}</td><td>${esc(l.home)}</td><td>${esc(l.county||"")}</td><td>${fd(l.placed)}</td><td class="num">${sum(r,x=>x.nights)}</td></tr>`}).join("")}</tbody></table></div><p class="small muted" style="margin:8px 0 0">Adoption only, not foster care. No daily payment is expected and none is counted in the totals on this page. Benevolent House is paid when the adoption paperwork is submitted.</p>`:`<span class="muted">None in ${esc(mName(MONTH))}.</span>`}</div>`}

function toast(t){const e=document.createElement("div");e.className="toast";e.textContent=t;document.body.appendChild(e);setTimeout(()=>e.remove(),3800)}
async function rpc(fn,what,arg){const{data,error}=await sb.rpc(fn,fn==="money_get"?{p_what:what,p_arg:arg||{}}:{p_what:what,p:arg||{}});if(error)throw new Error(error.message);return data}
async function save(what,row,quiet){try{const r=await rpc("money_save",what,row);if(!quiet)toast("Saved");return r}catch(e){toast(/Not allowed/.test(e.message)?"Could not save.":"Could not save. Check that the dates and amounts are filled in, then try again.");throw e}}
async function load(){DATA=await rpc("money_get","month",{month:MONTH});const A=l=>l.payer===ADOPT;DATA.adopt=DATA.lines.filter(A);DATA.lines=DATA.lines.filter(l=>!A(l));DATA.other=(DATA.other||[]).filter(l=>!A(l));if(!SETUP)SETUP=await rpc("money_get","setup")}
const pName=id=>{const p=(DATA.payers||[]).find(x=>x.id===id);return p?p.name.replace(/ \(.*/,""):"No payer on file"};
const pFull=id=>(DATA.payers||[]).find(x=>x.id===id)||{};

/* ---------- generic form in a dialog ---------- */
function form(title,fields,vals,onSave,onDelete,delLabel){
 vals=vals||{};
 dlg.innerHTML=`<form class="f" method="dialog"><h2 style="margin-top:0">${esc(title)}</h2>${fields.map(f=>`<label for="ff_${f.k}">${esc(f.label)}</label>${f.type==="select"?`<select id="ff_${f.k}">${f.options.map(o=>`<option value="${esc(o[0])}" ${String(vals[f.k]??f.def??"")===String(o[0])?"selected":""}>${esc(o[1])}</option>`).join("")}</select>`:f.type==="area"?`<textarea id="ff_${f.k}" placeholder="${esc(f.ph||"")}">${esc(vals[f.k]??"")}</textarea>`:f.type==="file"?`<input id="ff_${f.k}" type="file" multiple>`:`<input id="ff_${f.k}" type="${f.type||"text"}" ${f.step?`step="${f.step}"`:""} value="${esc(vals[f.k]??f.def??"")}" placeholder="${esc(f.ph||"")}">`}${f.help?`<div class="small muted">${esc(f.help)}</div>`:""}`).join("")}
 <p style="margin:16px 0 0;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="ff_ok" type="button">Save</button><button class="btn ghost" id="ff_x" type="button">Cancel</button><span style="flex:1"></span>${onDelete?`<button class="btn red sm" id="ff_del" type="button">${esc(delLabel||"Remove")}</button>`:""}</p></form>`;
 dlg.showModal();
 $("#ff_x").onclick=()=>dlg.close();
 $("#ff_ok").onclick=async()=>{const o={};for(const f of fields){const el=$("#ff_"+f.k);o[f.k]=f.type==="file"?el.files:f.type==="check"?el.checked:el.value.trim()}
  $("#ff_ok").disabled=true;try{await onSave(o);dlg.close();await refresh()}catch(e){$("#ff_ok").disabled=false}};
 if(onDelete)$("#ff_del").onclick=async()=>{if($("#ff_del").dataset.sure!=="1"){$("#ff_del").dataset.sure="1";$("#ff_del").textContent="Click again to remove";return}try{await onDelete();dlg.close();await refresh()}catch(e){}};
}

/* ---------- the comparison: what we expect against what the payer sent ---------- */
function expected(payer){return DATA.lines.filter(l=>l.payer===payer)}
function compare(st){
 const ex=expected(st.payer_id),by={},out=[];
 ex.slice().sort((a,b)=>a.start<b.start?-1:1).forEach(l=>{(by[l.pid||("name:"+l.child)]=by[l.pid||("name:"+l.child)]||{e:[],s:[]}).e.push(l)});
 [].forEach(l=>{(by[l.pid]=by[l.pid]||{e:[],s:[]}).e.push(l)});
 (st.lines||[]).forEach(l=>{const k=l.pid||("name:"+l.child_name);(by[k]=by[k]||{e:[],s:[]}).s.push(l)});
 const mEnd=addDays(ymd(new Date(D(DATA.month).getFullYear(),D(DATA.month).getMonth()+1,1)),-1);
 Object.keys(by).forEach(pid=>{const g=by[pid],why=[];
  const eN=sum(g.e,x=>x.nights),sN=sum(g.s,x=>x.days),eA=sum(g.e,x=>x.billing),sA=sum(g.s,x=>x.amount);
  const name=(g.e[0]&&g.e[0].child)||(g.s[0]&&g.s[0].child_name)||pid;
  if(!g.s.length){why.push(`Not on the statement. We expect ${eN} ${eN===1?"day":"days"}.`)}
  else if(!g.e.length){const other=DATA.lines.filter(l=>l.pid===pid);
   why.push(other.length?`On the statement, but our records show ${other[0].county||"no"} legal county, paid by ${pName(other[0].payer)}.`:"On the statement, but not in a Benevolent House home this month in our records.")}
  else{
   if(eN!==sN){const last=g.e[g.e.length-1],first=g.e[0];
    if(last.discharged&&last.discharged<=addDays(mEnd,1)&&!DATA.lines.some(l=>l.pid===pid&&l.start===last.discharged))why.push(`Discharged ${fd(last.discharged)}. The day of discharge is not paid, so ${eN} days (${fmd(first.start)} through ${fmd(last.end)}), not ${sN}.`);
    else if(first.placed>=DATA.month)why.push(`Placed ${fd(first.placed)}, so ${eN} days, not ${sN}.`);
    else why.push(`Days: we count ${eN}, the statement shows ${sN}.`)}
   const eR=[...new Set(g.e.map(x=>+x.rate))].sort((a,b)=>a-b),sR=[...new Set(g.s.map(x=>+x.rate))].sort((a,b)=>a-b);
   if(g.e.some(x=>x.rate==null))why.push("No rate on file for this child's level and age. Add it under Rates and payers.");
   else if(eR.join()!==sR.join())why.push(`Rate: we expect ${eR.map(usd).join(" and ")} (${lvl(g.e[0].level)}, age ${g.e[0].age}), the statement shows ${sR.map(usd).join(" and ")}.`);
   const eL=[...new Set(g.e.map(x=>x.level))],sL=[...new Set(g.s.map(x=>levelCode(x.level_label)))];
   if(eL.slice().sort().join()!==sL.slice().sort().join()&&!g.s.every(x=>g.e.some(y=>y.rate_label&&y.rate_label===x.level_label)))why.push(`Level: we show ${eL.map(lvl).join(" then ")}, the statement shows ${g.s.map(x=>x.level_label).join(", ")}.`);
   const sH=g.s.map(x=>String(x.home||"").toLowerCase()).join(" | ");
   if(g.e.some(x=>!new RegExp("\\b"+key1(x.home).replace(/[^a-z0-9]/g,".")+"\\b").test(sH))){const mv=g.e.length>1?g.e.map(x=>`${x.home.split(",")[0]} home ${fmd(x.start)} to ${fmd(x.end)}`).join("; "):`our records show the ${g.e[0].home.split(",")[0]} home`;
    why.push(`Home: ${mv}. The statement shows ${g.s.map(x=>x.home).join(", ")}.${Math.abs(eA-sA)<.005?" No payment change.":""}`)}
  }
  if(!why.length&&Math.abs(eA-sA)>=.005)why.push(`Amount: we expect ${usd(eA)}, the statement shows ${usd(sA)}, with the same days, level and rate. Look for an adjustment or deduction.`);
  out.push({pid,name,eN,sN,eA,sA,diff:Math.round((eA-sA)*100)/100,why,e:g.e,s:g.s,status:(st.status&&st.status[pid])||null})});
 out.sort((a,b)=>(b.why.length>0)-(a.why.length>0)||a.name.localeCompare(b.name));
 return out}
const STAT={open:"Not sent yet",sent:"Sent to payer",agreed:"Payer agreed",denied:"Payer denied",paid:"Paid or corrected",closed:"Closed"};

/* ---------- what needs attention ---------- */
function needs(){
 const T=DATA.today,N=[],add=(sev,text,go)=>N.push({sev,text,go});
 const payers=[...new Set(DATA.lines.map(l=>l.payer).filter(Boolean))];
 DATA.statements.forEach(st=>{const c=compare(st).filter(x=>x.why.length),open=c.filter(x=>!x.status||x.status.status==="open");
  if(open.length){const left=st.respond_by?days(T,st.respond_by):null;add(left!=null&&left<0?"over":left!=null&&left<=3?"due":"na",`${pName(st.payer_id)}: ${open.length} ${open.length===1?"difference":"differences"} not sent yet${st.respond_by?`. Respond by ${fd(st.respond_by)}${left<0?" (past)":left===0?" (today)":left===1?" (tomorrow)":""}`:""}.`,["check",st.payer_id])}
  const due=st.kind==="pre_invoice"&&pFull(st.payer_id).pay_by_day?ymd(new Date(D(DATA.month).getFullYear(),D(DATA.month).getMonth()+1,pFull(st.payer_id).pay_by_day)):null;
  const paid=st.paid_on||DATA.deposits.some(d=>d.payer_id===st.payer_id);
  if(due&&!paid){const left=days(T,due);if(left<0)add("over",`${pName(st.payer_id)}: payment for ${mName(DATA.month)} was due ${fd(due)} and is not recorded as received.`,["check",st.payer_id]);else if(left<=7)add("due",`${pName(st.payer_id)}: payment for ${mName(DATA.month)} is due ${fd(due)}.`,["check",st.payer_id])}});
 DATA.mail.filter(m=>m.direction==="sent"&&m.reply_by&&!m.answered_on).forEach(m=>{const left=days(T,m.reply_by);
  if(left<0)add("over",`No answer yet to the ${fd(m.sent_on)} email to ${pName(m.payer_id)} ("${m.subject}"). A reply was expected by ${fd(m.reply_by)}.`,["check",m.payer_id]);
  else if(left<=3)add("due",`Waiting on ${pName(m.payer_id)} to answer the ${fd(m.sent_on)} email. Expected by ${fd(m.reply_by)}.`,["check",m.payer_id])});
 payers.forEach(p=>{if(!pFull(p).active)return;if(!DATA.statements.some(s=>s.payer_id===p)){const ex=expected(p);add("due",`${pName(p)}: no statement on file for ${mName(DATA.month)}. We expect ${expTxt(ex,"payment")} for ${new Set(ex.map(x=>x.pid)).size} ${new Set(ex.map(x=>x.pid)).size===1?"child":"children"}.`,["check",p])}});
 const np=DATA.lines.filter(l=>!l.payer);if(np.length){const kids=[...new Set(np.map(l=>l.child))];add("over",`${kids.length} ${kids.length===1?"child has":"children have"} no payer on file for ${mName(DATA.month)}: ${kids.join("; ")}. Legal ${[...new Set(np.map(l=>l.county||"county not set"))].length===1?"county":"counties"}: ${[...new Set(np.map(l=>l.county||"not set"))].join(", ")}.`,["rates"])}
 const nr=DATA.lines.filter(l=>l.payer&&l.level&&l.rate==null);if(nr.length)add("due",`No payer rate on file for: ${[...new Set(nr.map(l=>`${l.child} (${pName(l.payer)}, ${lvl(l.level)}, age ${l.age})`))].join("; ")}.`,["rates"]);
 const nf=DATA.lines.filter(l=>l.level&&l.fp_rate==null);if(nf.length)add("due",`No foster parent rate on file for: ${[...new Set(nf.map(l=>`${l.child} (${lvl(l.level)})`))].join("; ")}.`,["rates"]);
 const nl=DATA.lines.filter(l=>!l.level);if(nl.length)add("due",`No level on file for: ${[...new Set(nl.map(l=>l.child))].join("; ")}. Set it on the placement or add the authorization.`,["ct"]);
 const na=DATA.lines.filter(l=>l.level&&l.level_src!=="auth"&&!["basic","standard"].includes(l.level));
 if(na.length)add("due",`Paid above the basic level with no current authorization on file: ${[...new Set(na.map(l=>`${l.child} (${lvl(l.level)})`))].join("; ")}.`,["ct"]);
 DATA.auths.filter(a=>a.eff_to).forEach(a=>{const left=days(T,a.eff_to);const inCare=DATA.lines.some(l=>l.pid===a.dfps_id&&(!l.discharged));const newer=DATA.auths.some(b=>b.dfps_id===a.dfps_id&&b.id!==a.id&&(!b.eff_to||b.eff_to>a.eff_to));
  if(!inCare||newer)return;if(left<0)add("over",`Authorization expired ${fd(a.eff_to)}: ${a.child_name} (${lvl(a.level)}). No newer one is on file.`,["ct"]);else if(left<=60)add(left<=14?"over":"due",`Authorization expires ${fd(a.eff_to)} (${left} ${left===1?"day":"days"}): ${a.child_name} (${lvl(a.level)}).`,["ct"])});
 (DATA.late||[]).forEach(x=>add("na",`Entered late: ${x.child} (${x.home}) was placed ${fd(x.event)} and entered ${fd(x.entered)}.`,["ct"]));
 const o={over:0,due:1,na:2};N.sort((a,b)=>o[a.sev]-o[b.sev]);return N}

/* ---------- screens ---------- */
function shell(body){
 const d=D(MONTH),opts=[];const t=new Date();for(let i=0;i<18;i++){const x=new Date(t.getFullYear(),t.getMonth()-i,1);opts.push(ymd(x))}if(!opts.includes(MONTH))opts.push(MONTH);
 app.innerHTML=`<div class="bar noprint"><h1 style="margin:0;flex:1">Money</h1><label for="mo" class="small muted">Service month</label><select id="mo">${opts.map(o=>`<option value="${o}" ${o===MONTH?"selected":""}>${mName(o)}</option>`).join("")}</select></div>
 <nav class="navbar noprint" role="tablist">${[["home","This month"],["check","Payer check"],["ct","Client tracking"],["rates","Rates and payers"]].map(([k,l])=>`<button role="tab" aria-selected="${k===TAB}" data-tab="${k}">${l}</button>`).join("")}</nav>${body}`;
 $("#mo").onchange=async e=>{MONTH=e.target.value;await refresh()};
 app.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{TAB=b.dataset.tab;render()});
 app.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{const g=b.dataset.go.split("|");TAB=g[0];if(g[1])PAYER=g[1];render();window.scrollTo(0,0)});
}
function render(){({home:rHome,check:rCheck,ct:rCT,rates:rRates})[TAB]()}
async function refresh(){try{await load();render()}catch(e){app.innerHTML=`<div class="card">This page could not load. ${esc(e.message==="Not allowed"?"It is not available for this account.":"Check your connection and refresh.")}</div>`}}

function rHome(){
 const N=needs(),payers=[...new Set(DATA.lines.map(l=>l.payer).filter(Boolean).concat(DATA.statements.map(s=>s.payer_id)))];
 const rows=payers.map(p=>{const st=DATA.statements.find(s=>s.payer_id===p),c=st?compare(st).filter(x=>x.why.length):[],sent=c.filter(x=>x.status&&x.status.status!=="open"),ans=c.filter(x=>x.status&&["agreed","denied","paid","closed"].includes(x.status.status)),paid=st&&(st.paid_on||DATA.deposits.some(d=>d.payer_id===p));
  const s=(ok,t,wait)=>`<span class="step ${ok?"done":wait?"wait":""}">${ok?"✓ ":""}${esc(t)}</span>`;
  return `<tr><td><b>${esc(pName(p))}</b><br><span class="small muted">${new Set(expected(p).map(x=>x.pid)).size} children, we expect ${expTxt(expected(p),"(rate missing)")}</span></td><td><div class="steps">${s(!!st,st?`Statement received ${fd(st.received_on)}`:"Statement not received",!st)}${st?s(true,c.length?`Checked: ${c.length} ${c.length===1?"difference":"differences"}`:"Checked: all match"):""}${c.length?s(sent.length===c.length,sent.length===c.length?"Differences sent":`${c.length-sent.length} not sent`,true):""}${c.length?s(ans.length===c.length&&c.length>0,ans.length===c.length?"Payer answered":"Waiting on payer",sent.length>0):""}${st?s(!!paid,paid?"Paid":"Not paid yet"):""}</div></td><td><button class="btn sm ghost" data-go="check|${esc(p)}">Open</button></td></tr>`}).join("");
 const ct=DATA.ct;
 shell(`<div class="card"><h2 style="margin-top:0">Needs you (${N.length})</h2>${N.length?`<ul class="need">${N.map(n=>`<li><span class="pill ${n.sev}">${n.sev==="over"?"Now":n.sev==="due"?"Soon":"Note"}</span><span class="t">${esc(n.text)}</span>${n.go?`<button class="btn sm ghost" data-go="${esc(n.go.join("|"))}">Open</button>`:""}</li>`).join("")}</ul>`:`<p class="muted" style="margin:0">Nothing needs you for ${mName(MONTH)}.</p>`}</div>
 ${adoptCard()}
 <h2>${mName(MONTH)} by payer</h2><div class="tscroll"><table><tbody>${rows||`<tr><td class="muted">No placement days this month.</td></tr>`}
 <tr><td><b>Client tracking to Back Office</b><br><span class="small muted">Foster parent payout ${usd(sum(DATA.lines,x=>x.fp_pay))}</span></td><td><div class="steps"><span class="step done">Sheet ready below</span><span class="step wait">Staff review: not yet</span><span class="step wait">Your approval: not yet</span><span class="step wait">Not sent to Back Office</span></div></td><td><button class="btn sm ghost" data-go="ct">Open</button></td></tr></tbody></table></div>
 <h2>Open items</h2><div class="tscroll"><table><thead><tr><th>Item</th><th>Who</th><th>Status</th><th></th></tr></thead><tbody>${DATA.open_items.map(o=>`<tr><td><b>${esc(o.title)}</b>${o.detail?`<br><span class="small muted">${esc(o.detail)}</span>`:""}</td><td>${esc(o.owner||"")}</td><td><span class="pill ${o.status==="done"?"ok":o.status==="waiting"?"due":"na"}">${o.status==="done"?"Done":o.status==="waiting"?"Waiting":"Open"}</span></td><td><button class="btn sm ghost" data-oi="${o.id}">Edit</button></td></tr>`).join("")}</tbody></table></div>
 <p class="noprint"><button class="btn sm" id="oiAdd">Add an open item</button></p>`);
 const oiF=[{k:"title",label:"Item"},{k:"detail",label:"Details",type:"area"},{k:"owner",label:"Who has it"},{k:"status",label:"Status",type:"select",options:[["open","Open"],["waiting","Waiting on someone"],["done","Done"]]}];
 $("#oiAdd").onclick=()=>form("Add an open item",oiF,{},v=>save("open_item",v));
 app.querySelectorAll("[data-oi]").forEach(b=>b.onclick=()=>{const o=DATA.open_items.find(x=>x.id==b.dataset.oi);form("Open item",oiF,o,v=>save("open_item",Object.assign({id:o.id},v)),()=>save("open_item",{id:o.id,delete:true}))});
}

function rCheck(){
 const payers=[...new Set(DATA.lines.map(l=>l.payer).filter(Boolean).concat(DATA.statements.map(s=>s.payer_id)))];
 if(!PAYER||!payers.includes(PAYER))PAYER=payers[0]||null;
 if(!PAYER){shell(`<div class="card">No placement days for ${mName(MONTH)}.</div>`);return}
 const st=DATA.statements.find(s=>s.payer_id===PAYER),ex=expected(PAYER),P=pFull(PAYER),c=st?compare(st):[],bad=c.filter(x=>x.why.length),good=c.filter(x=>!x.why.length);
 const eT=sum(ex,x=>x.billing),sT=st?(st.total!=null?+st.total:sum(st.lines,x=>x.amount)):null;
 const other=DATA.other.filter(l=>l.payer===PAYER&&l.rate!=null),oT=sum(other,x=>x.billing),oName=((SETUP.schedules||[]).find(s=>s.payer_id===PAYER&&!s.in_use)||{}).name,iName=((SETUP.schedules||[]).find(s=>s.payer_id===PAYER&&s.in_use&&s.eff_from<=MONTH&&(!s.eff_to||s.eff_to>=MONTH))||{}).name;
 const mail=DATA.mail.filter(m=>m.payer_id===PAYER),deps=DATA.deposits.filter(d=>d.payer_id===PAYER);
 shell(`<div class="bar noprint"><label for="py"><b>Payer</b></label><select id="py">${payers.map(p=>`<option value="${esc(p)}" ${p===PAYER?"selected":""}>${esc(pName(p))}</option>`).join("")}</select><span class="small muted">${esc(P.notes||"")}</span></div>
 <div class="tiles"><div class="tile"><b>${expTxt(ex,"Rate missing")}</b><span>We expect, for ${new Set(ex.map(x=>x.pid)).size} children${iName?` (${esc(iName)})`:""}</span></div><div class="tile"><b>${st?usd(sT):"No statement"}</b><span>${st?`They sent, received ${fd(st.received_on)}`:"Nothing from the payer is on file yet"}</span></div><div class="tile"><b>${st?usd(eT-sT):""}</b><span>${st?(Math.abs(eT-sT)<.005?"No difference":eT<sT?"They show more than we expect":"They show less than we expect"):"Difference"}</span></div></div>
 ${other.length?`<p class="small muted" style="margin:0 0 6px">At the other schedule on file (${esc(oName||"")}), the same days come to <b>${usd(oT)}</b>.</p>`:""}
 ${st?`<h2>Differences (${bad.length})</h2>${bad.length?`<div class="tscroll"><table><thead><tr><th>Child</th><th>Our days</th><th>Their days</th><th class="num">We expect</th><th class="num">They show</th><th class="num">Difference</th><th>Why</th><th>Status</th></tr></thead><tbody>${bad.map(x=>`<tr><td><b>${esc(x.name)}</b><br><span class="small muted">PID ${esc(x.pid)}</span></td><td>${x.e.map(l=>`${fmd(l.start)} to ${fmd(l.end)} (${l.nights})`).join("<br>")||"None"}</td><td>${x.s.map(l=>`${fmd(l.start_date)} to ${fmd(l.end_date)} (${l.days})`).join("<br>")||"None"}</td><td class="num">${usd(x.eA)}</td><td class="num">${usd(x.sA)}</td><td class="num"><b>${usd(x.diff)}</b></td><td>${x.why.map(esc).join("<br>")}</td><td><select data-st="${esc(x.pid)}" aria-label="Status for ${esc(x.name)}">${Object.keys(STAT).map(k=>`<option value="${k}" ${((x.status&&x.status.status)||"open")===k?"selected":""}>${STAT[k]}</option>`).join("")}</select>${x.status&&x.status.note?`<div class="small muted">${esc(x.status.note)}</div>`:""}</td></tr>`).join("")}<tr class="tot"><td colspan="3">Total of differences</td><td class="num">${usd(sum(bad,x=>x.eA))}</td><td class="num">${usd(sum(bad,x=>x.sA))}</td><td class="num">${usd(sum(bad,x=>x.diff))}</td><td colspan="2"></td></tr></tbody></table></div>
 <p class="noprint"><button class="btn sm ghost" id="markSent">Mark all as sent today</button> <button class="btn sm" id="copyForm">Copy these rows for the payer's discrepancy form</button> <span class="small muted">Paste into row 7 of the form, then send it from Outlook yourself.</span></p>`:`<div class="card">Every child on the statement matches our records.</div>`}
 <details class="card"><summary><b>${good.length} children match</b></summary><p class="small">${good.map(x=>`${esc(x.name)} (${x.eN} days, ${usd(x.eA)})`).join("; ")}</p></details>`:`<div class="card">When the statement or pre-invoice arrives, add it here and the portal lists every difference.</div>`}
 <h2>Statement</h2><div class="card">${st?`<b>${st.kind==="pre_invoice"?"Pre-invoice":st.kind==="remittance"?"Remittance":"Statement"}</b>, ${st.lines.length} lines, total ${usd(sT)}. Received ${fd(st.received_on)||"(date not set)"}${st.respond_by?`. Respond by <b>${fd(st.respond_by)}</b>`:""}${st.paid_on?`. Paid ${fd(st.paid_on)}`:""}.${st.file_path?` <a href="#" data-file="${esc(st.file_path)}">Open ${esc(st.file_name||"the file")}</a>`:st.file_name?` <span class="small muted">File: ${esc(st.file_name)} (not uploaded here yet)</span>`:""}${st.note?`<div class="small muted">${esc(st.note)}</div>`:""}<p class="noprint" style="margin:10px 0 0"><button class="btn sm ghost" id="stEdit">Edit dates or replace lines</button></p>`:`<button class="btn sm" id="stAdd">Add the statement</button>`}</div>
 <h2>Payments received</h2><div class="card">${deps.length?deps.map(d=>`<div>${fd(d.received_on)}: <b>${usd(d.amount)}</b> ${esc(d.note||"")} <button class="btn sm ghost" data-dep="${d.id}">Edit</button></div>`).join(""):`<span class="muted">None recorded for ${mName(MONTH)}.${P.pay_by_day?` ${esc(pName(PAYER))} pays by day ${P.pay_by_day} of the following month.`:""}</span>`}<p class="noprint" style="margin:10px 0 0"><button class="btn sm ghost" id="depAdd">Record a payment</button></p></div>
 <h2>Emails and forms</h2><div class="card">${mail.length?mail.map(mailCard).join(""):`<span class="muted">Nothing logged for ${mName(MONTH)}.</span>`}<p class="noprint" style="margin:10px 0 0"><button class="btn sm" id="mailAdd">Log an email or form</button></p></div>
 ${P.discrepancy_how?`<p class="small muted"><b>How ${esc(pName(PAYER))} takes discrepancies:</b> ${esc(P.discrepancy_how)} ${P.contacts?"Contacts: "+esc(P.contacts):""}</p>`:""}`);
 $("#py").onchange=e=>{PAYER=e.target.value;render()};
 app.querySelectorAll("[data-st]").forEach(s=>s.onchange=async()=>{await save("diff",{statement_id:st.id,pid:s.dataset.st,status:s.value});await refresh()});
 const ms=$("#markSent");if(ms)ms.onclick=async()=>{for(const x of bad.filter(x=>!x.status||x.status.status==="open"))await save("diff",{statement_id:st.id,pid:x.pid,status:"sent",note:"Sent "+fd(DATA.today)},true);toast("Marked as sent. Log the email below so the reply clock starts.");await refresh()};
 const cf=$("#copyForm");if(cf)cf.onclick=async()=>{const rows=bad.filter(x=>x.e.length||x.s.length).map(x=>{const e0=x.e[0],eL=x.e[x.e.length-1],s0=x.s[0],sL=x.s[x.s.length-1];return[x.name,x.pid,e0?fd(e0.start):"",eL?fd(eL.end):"",x.eN,e0?(e0.rate_label||lvl(e0.level)):"",e0&&e0.rate!=null?e0.rate:"",x.eA.toFixed(2),s0?fd(s0.start_date):"",sL?fd(sL.end_date):"",x.sN,s0?s0.level_label:"",s0?s0.rate:"",x.sA.toFixed(2),x.diff.toFixed(2),x.why.join(" ")].join("\t")}).join("\n");
  try{await navigator.clipboard.writeText(rows);toast("Copied. Paste into row 7 of the payer's form.")}catch(e){toast("Could not copy. Select the table and copy it by hand.")}};
 const stF=[{k:"kind",label:"What is it",type:"select",options:[["pre_invoice","Pre-invoice"],["statement","Statement"],["remittance","Remittance (payment detail)"]]},{k:"received_on",label:"Date received",type:"date"},{k:"respond_by",label:"Respond by",type:"date"},{k:"paid_on",label:"Date paid (leave blank until paid)",type:"date"},{k:"total",label:"Total on the statement",type:"number",step:"0.01"},{k:"note",label:"Note"},{k:"file",label:"The file itself (kept private here)",type:"file"},
  {k:"paste",label:"Lines (optional: copy the rows from the payer's spreadsheet, including the heading row, and paste here)",type:"area",ph:"Client Name\tPID\t..."}];
 async function stSave(v,id){const row={id,payer_id:PAYER,service_month:MONTH,kind:v.kind,received_on:v.received_on,respond_by:v.respond_by,paid_on:v.paid_on,total:v.total,note:v.note};
  if(v.file&&v.file.length){const f=v.file[0],path=`${MONTH.slice(0,7)}/${PAYER}/${Date.now()}-${f.name.replace(/[^A-Za-z0-9._ -]/g,"")}`;const{error}=await sb.storage.from("money").upload(path,f);if(error){toast("The file did not upload");throw error}row.file_path=path;row.file_name=f.name}
  if(v.paste){const L=parsePaste(v.paste);if(!L.length){toast("Could not read those lines. Include the heading row.");throw new Error("paste")}row.lines=L;row.total=sum(L,x=>x.amount).toFixed(2)}
  await save("statement",row)}
 if($("#stAdd"))$("#stAdd").onclick=()=>form("Add the statement for "+mName(MONTH),stF,{received_on:DATA.today},v=>stSave(v,null));
 if($("#stEdit"))$("#stEdit").onclick=()=>form("Statement for "+mName(MONTH),stF,st,v=>stSave(v,st.id),()=>save("statement",{id:st.id,delete:true}),"Remove this statement and its lines");
 const depF=[{k:"received_on",label:"Date received",type:"date"},{k:"amount",label:"Amount",type:"number",step:"0.01"},{k:"note",label:"Note"}];
 $("#depAdd").onclick=()=>form("Record a payment from "+pName(PAYER),depF,{received_on:DATA.today},v=>save("deposit",Object.assign({payer_id:PAYER,service_month:MONTH},v)));
 app.querySelectorAll("[data-dep]").forEach(b=>b.onclick=()=>{const d=deps.find(x=>x.id==b.dataset.dep);form("Payment",depF,d,v=>save("deposit",Object.assign({id:d.id,payer_id:PAYER,service_month:MONTH},v)),()=>save("deposit",{id:d.id,delete:true}))});
 wireMail(mail,PAYER);
}
const mF=[{k:"direction",label:"Sent or received",type:"select",options:[["sent","We sent it"],["received","We received it"],["note","Note only"]]},{k:"sent_on",label:"Date",type:"date"},{k:"sender",label:"From"},{k:"recipients",label:"To and copied"},{k:"subject",label:"Subject"},{k:"summary",label:"What it says, in a sentence or two",type:"area"},{k:"reply_by",label:"Reply expected by (for emails we sent)",type:"date"},{k:"answered_on",label:"Date answered",type:"date"},{k:"file",label:"Add files (the saved email, the form, attachments)",type:"file"}];
async function mSave(v,old,payer){const files=(old&&old.files||[]).slice();for(const f of(v.file||[])){const path=`${MONTH.slice(0,7)}/${payer||"back-office"}/${Date.now()}-${f.name.replace(/[^A-Za-z0-9._ -]/g,"")}`;const{error}=await sb.storage.from("money").upload(path,f);if(error){toast("A file did not upload");throw error}const i=files.findIndex(x=>!x.path&&x.name===f.name);if(i>=0)files[i]={name:f.name,path};else files.push({name:f.name,path})}
  await save("mail",{id:old&&old.id,payer_id:payer||"",service_month:MONTH,direction:v.direction,sent_on:v.sent_on+"T12:00:00-06:00",sender:v.sender,recipients:v.recipients,subject:v.subject,summary:v.summary,reply_by:v.reply_by,answered_on:v.answered_on,files})}
function mailCard(m){return `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="pill ${m.direction==="sent"?"ok":"na"}">${m.direction==="sent"?"Sent":m.direction==="received"?"Received":"Note"}</span> <b>${fd(m.sent_on)}</b> ${esc(m.sender||"")} to ${esc(m.recipients||"")}<br><b>${esc(m.subject||"")}</b><br><span class="small">${esc(m.summary||"")}</span><br>${(m.files||[]).map(f=>f.path?`<a href="#" data-file="${esc(f.path)}">${esc(f.name)}</a>`:`<span class="small muted">${esc(f.name)} (not uploaded here yet)</span>`).join(" · ")}${m.direction==="sent"&&m.reply_by?`<div class="small">${m.answered_on?`Answered ${fd(m.answered_on)}`:`Reply expected by ${fd(m.reply_by)}`}</div>`:""}<button class="btn sm ghost noprint" data-mail="${m.id}" style="margin-top:4px">Edit or add files</button></div>`}
function wireMail(list,payer){
 app.querySelectorAll("[data-file]").forEach(a=>a.onclick=async e=>{e.preventDefault();const{data,error}=await sb.storage.from("money").createSignedUrl(a.dataset.file,120);if(error)toast("Could not open the file");else window.open(data.signedUrl,"_blank","noopener")});
 const add=$("#mailAdd");if(add)add.onclick=()=>form("Log an email or form",mF,{sent_on:DATA.today,direction:"sent"},v=>mSave(v,null,payer));
 app.querySelectorAll("[data-mail]").forEach(b=>b.onclick=()=>{const m=list.find(x=>x.id==b.dataset.mail);form("Email or form",mF,Object.assign({},m,{sent_on:String(m.sent_on).slice(0,10)}),v=>mSave(v,m,payer),()=>save("mail",{id:m.id,delete:true}))});
}
function parsePaste(t){const rows=t.split(/\r?\n/).map(r=>r.split("\t")).filter(r=>r.some(c=>c.trim()));if(rows.length<2)return[];
 const h=rows[0].map(x=>x.toLowerCase().trim()),col=(...n)=>{for(const k of n){const i=h.findIndex(x=>new RegExp("(^|[^a-z])"+k.replace(/[#]/g,"\\$&")+"($|[^a-z])").test(x));if(i>=0)return i}return -1};
 const ix={child_name:col("client name","child","name"),pid:col("pid","client id"),home:col("foster home name","home name","facility","home"),start_date:col("start date","pay start date","start"),end_date:col("end date","pay end date","end"),level_label:col("service package / loc","loc","level of care","level"),days:col("# of days","days","nights"),rate:col("rate"),amount:col("total","amount","amount paid","billing"),adjustment:col("adjustment"),legal_county:col("legal county","county")};
 if(ix.child_name<0||ix.amount<0)return[];
 const dt=s=>{s=String(s||"").trim();let m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);if(m)return(m[3].length===2?"20"+m[3]:m[3])+"-"+m[1].padStart(2,"0")+"-"+m[2].padStart(2,"0");return /^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):""};
 const num=s=>{s=String(s||"").replace(/[$,\s]/g,"");return /^\(.*\)$/.test(s)?"-"+s.slice(1,-1):s};
 return rows.slice(1).map(r=>{const g=k=>ix[k]>=0?(r[ix[k]]||"").trim():"";return{child_name:g("child_name"),pid:g("pid"),home:g("home"),start_date:dt(g("start_date")),end_date:dt(g("end_date")),level_label:g("level_label"),days:num(g("days"))===""?"":String(Math.round(+num(g("days")))),rate:num(g("rate")),amount:num(g("amount")),adjustment:g("adjustment"),legal_county:g("legal_county")}}).filter(x=>x.child_name&&x.pid&&x.amount!=="")}

function rCT(){
 const L=DATA.lines,groups={};L.forEach(l=>{const p=l.payer||"~none";(groups[p]=groups[p]||{})[l.home]=(groups[p][l.home]||[]).concat(l)});
 const mEnd=addDays(ymd(new Date(D(MONTH).getFullYear(),D(MONTH).getMonth()+1,1)),-1);
 const ev=l=>{const e=[];const a=DATA.auths.find(x=>x.id===l.auth_id);
  if(a)e.push(`${a.label||lvl(a.level)} effective ${fd(a.eff_from)}${a.eff_to?", expires "+fd(a.eff_to):""}`);else if(!["basic","standard"].includes(l.level))e.push("No current authorization on file");
  if(l.placed>=MONTH&&l.start===l.placed)e.push("Placed "+fd(l.placed));if(l.discharged&&l.discharged<=addDays(mEnd,1)&&addDays(l.end,1)===l.discharged)e.push((L.some(x=>x.pid===l.pid&&x.start===l.discharged)?"Moved ":"Discharged ")+fd(l.discharged));
  return e.join(" · ")};
 const cols=REV?12:10;let html="",gF=0,gB=0;
 Object.keys(groups).sort().forEach(p=>{let pF=0,pB=0;html+=`<tr class="grp"><td colspan="${cols}">${esc(p==="~none"?"NO PAYER ON FILE":pName(p).toUpperCase())}</td></tr>`;
  Object.keys(groups[p]).sort().forEach(h=>{const rows=groups[p][h];rows.forEach(l=>{html+=`<tr><td>${esc(l.child)}</td><td>${esc(l.pid||"")}</td><td>${esc(h)}</td><td>${esc(ev(l))}</td><td>${esc(lvl(l.level))}</td><td>${fd(l.start)}</td><td>${fd(l.end)}</td><td class="num">${l.nights}</td><td class="num">${l.fp_rate!=null?usd(l.fp_rate):"Missing"}</td><td class="num">${l.fp_pay!=null?usd(l.fp_pay):"Missing"}</td>${REV?`<td class="num">${l.rate!=null?usd(l.rate):"Missing"}</td><td class="num">${l.billing!=null?usd(l.billing):"Missing"}</td>`:""}</tr>`});
   const f=sum(rows,x=>x.fp_pay),b=sum(rows,x=>x.billing);pF+=f;pB+=b;html+=`<tr class="tot"><td colspan="8"></td><td>Home total</td><td class="num">${usd(f)}</td>${REV?`<td></td><td class="num">${usd(b)}</td>`:""}</tr>`});
  gF+=pF;gB+=pB;html+=`<tr class="tot"><td colspan="8"></td><td>${esc(p==="~none"?"No payer":pName(p))} total</td><td class="num">${usd(pF)}</td>${REV?`<td></td><td class="num">${usd(pB)}</td>`:""}</tr>`});
 shell(`<div class="bar noprint"><b>Version:</b><button class="btn sm ${REV?"":"ghost"}" id="vR">With revenue</button><button class="btn sm ${REV?"ghost":""}" id="vN">Without revenue</button><span style="flex:1"></span><button class="btn sm ghost" id="pr">Print</button></div>
 <h2 style="margin-top:4px">Benevolent House Client Tracking, ${mName(MONTH)}${REV?" (with revenue, leadership only)":""}</h2>
 <div class="tiles"><div class="tile"><b>${usd(gF)}</b><span>Foster parent payout</span></div>${REV?`<div class="tile"><b>${usd(gB)}</b><span>Billing to payers${L.some(l=>l.rate==null)?" (some rates missing, so this is low)":""}</span></div>`:""}<div class="tile"><b>${new Set(L.map(l=>l.pid)).size}</b><span>Children, in ${new Set(L.map(l=>l.home)).size} homes</span></div></div>
 <div class="tscroll"><table><thead><tr><th>Client name</th><th>PID</th><th>Home</th><th>Event</th><th>Level</th><th>Pay start</th><th>Pay end</th><th class="num">Nights</th><th class="num">FP rate</th><th class="num">FP payment</th>${REV?`<th class="num">Payer rate</th><th class="num">Billing</th>`:""}</tr></thead><tbody>${html}<tr class="tot"><td colspan="8"></td><td>Grand total</td><td class="num">${usd(gF)}</td>${REV?`<td></td><td class="num">${usd(gB)}</td>`:""}</tr></tbody></table></div>
 ${(DATA.adopt||[]).length?`<p class="small"><b>Pending adoptions, not on this sheet (no daily payment):</b> ${[...new Set(DATA.adopt.map(l=>esc(l.child)+" ("+esc(l.home)+")"))].join("; ")}</p>`:""}
 <h2 class="noprint">Emails with Back Office</h2><div class="card noprint">${DATA.mail.filter(m=>!m.payer_id).map(mailCard).join("")||`<span class="muted">Nothing logged for ${mName(MONTH)}.</span>`}<p style="margin:10px 0 0"><button class="btn sm" id="mailAdd">Log an email or form</button></p></div>
 <div class="card noprint small">This sheet is built live from the placements and authorizations in the portal. The day of placement is paid and the day of discharge is not. Approvals and the email to Back Office are the next step of the build; nothing is sent from here yet.</div>`);
 wireMail(DATA.mail.filter(m=>!m.payer_id),null);$("#vR").onclick=()=>{REV=true;render()};$("#vN").onclick=()=>{REV=false;render()};$("#pr").onclick=()=>window.print();
}

function rRates(){
 const S=SETUP,pOpt=S.payers.map(p=>[p.id,p.name]),lOpt=Object.keys(LEVELS).map(k=>[k,LEVELS[k]]);
 shell(`<h2>Payers</h2><div class="tscroll"><table><thead><tr><th>Payer</th><th>Pays for these legal counties</th><th>Rules</th><th></th></tr></thead><tbody>${S.payers.map(p=>`<tr><td><b>${esc(p.name)}</b>${p.active?"":` <span class="pill na">Closed</span>`}</td><td>${S.counties.filter(c=>c.payer_id===p.id).map(c=>`<a href="#" data-cty="${c.id}">${esc(c.county)}</a> <span class="small muted">${fd(c.eff_from)}${c.eff_to?" to "+fd(c.eff_to):" onward"}</span>`).join("<br>")||`<span class="muted">None</span>`}</td><td class="small">${p.pay_by_day?`Pays by day ${p.pay_by_day} of the following month. `:""}${p.respond_days?`Respond to the pre-invoice within ${p.respond_days} days. `:""}${p.dispute_days?`Disputes within ${p.dispute_days} days of payment. `:""}${esc(p.statement_where||"")}</td><td><button class="btn sm ghost" data-payer="${esc(p.id)}">Edit</button></td></tr>`).join("")}</tbody></table></div>
 <p><button class="btn sm" id="ctyAdd">Add a county to a payer</button> <button class="btn sm ghost" id="payerAdd">Add a payer</button></p>
 <h2>Payer daily rates</h2>${S.schedules.map(s=>`<div class="card"><b>${esc((S.payers.find(p=>p.id===s.payer_id)||{}).name||s.payer_id)}: ${esc(s.name)}</b> <span class="pill ${s.in_use?"ok":"na"}">${s.in_use?"In use":"On file, not in use"}</span> <span class="small muted">${fd(s.eff_from)}${s.eff_to?" to "+fd(s.eff_to):" onward"}</span> <button class="btn sm ghost" data-sch="${s.id}">Edit</button>${s.note?`<div class="small muted">${esc(s.note)}</div>`:""}
 <table style="margin-top:8px"><thead><tr><th>Level</th><th>Ages</th><th class="num">Daily rate</th><th>Payer's name for it</th><th></th></tr></thead><tbody>${s.rates.map(r=>`<tr><td>${lvl(r.level)}</td><td>${r.age_min===0&&r.age_max>=99?"All ages":r.age_max>=99?r.age_min+" and up":r.age_min+" to "+r.age_max}</td><td class="num">${usd(r.daily)}</td><td>${esc(r.payer_label||"")}</td><td><button class="btn sm ghost" data-rate="${r.id}" data-s="${s.id}">Edit</button></td></tr>`).join("")}</tbody></table><p style="margin:8px 0 0"><button class="btn sm ghost" data-rateadd="${s.id}">Add a rate</button></p></div>`).join("")}
 <p><button class="btn sm" id="schAdd">Add a rate schedule</button></p>
 <h2>Foster parent daily rates</h2><div class="tscroll"><table><thead><tr><th>Level</th><th class="num">Daily rate</th><th>From</th><th></th></tr></thead><tbody>${S.fp_rates.map(f=>`<tr><td>${lvl(f.level)}</td><td class="num">${usd(f.daily)}</td><td>${fd(f.eff_from)}${f.eff_to?" to "+fd(f.eff_to):""}</td><td><button class="btn sm ghost" data-fp="${f.id}">Edit</button></td></tr>`).join("")}</tbody></table></div><p><button class="btn sm" id="fpAdd">Add a foster parent rate</button></p>
 <h2>Children paid by a payer other than their county's</h2><div class="tscroll"><table><thead><tr><th>PID</th><th>Payer</th><th>From</th><th>Note</th><th></th></tr></thead><tbody>${S.child_payer.map(c=>`<tr><td>${esc(c.dfps_id)}</td><td>${esc((S.payers.find(p=>p.id===c.payer_id)||{}).name||"")}</td><td>${fd(c.eff_from)}${c.eff_to?" to "+fd(c.eff_to):""}</td><td>${esc(c.note||"")}</td><td><button class="btn sm ghost" data-cp="${c.id}">Edit</button></td></tr>`).join("")||`<tr><td class="muted" colspan="5">None</td></tr>`}</tbody></table></div><p><button class="btn sm" id="cpAdd">Add one</button></p>`);
 const again=async f=>{await f;SETUP=null};
 const pF=[{k:"name",label:"Name"},{k:"active",label:"Open or closed",type:"select",options:[["true","Open"],["false","Closed"]]},{k:"pay_by_day",label:"Pays by this day of the following month",type:"number"},{k:"respond_days",label:"Days to respond to a pre-invoice",type:"number"},{k:"dispute_days",label:"Days after payment to start a dispute",type:"number"},{k:"statement_where",label:"Where its statements appear",type:"area"},{k:"discrepancy_how",label:"How it takes discrepancies",type:"area"},{k:"contacts",label:"Contacts",type:"area"},{k:"notes",label:"Notes",type:"area"}];
 app.querySelectorAll("[data-payer]").forEach(b=>b.onclick=()=>{const p=S.payers.find(x=>x.id===b.dataset.payer);form(p.name,pF,Object.assign({},p,{active:String(p.active)}),v=>again(save("payer",Object.assign({id:p.id,sort:p.sort},v))))});
 $("#payerAdd").onclick=()=>form("Add a payer",[{k:"id",label:"Short code (lowercase letters, no spaces, for example ocok)"}].concat(pF),{active:"true"},v=>again(save("payer",v)));
 const cF=[{k:"payer_id",label:"Payer",type:"select",options:pOpt},{k:"county",label:"Legal county"},{k:"eff_from",label:"From",type:"date"},{k:"eff_to",label:"Through (leave blank if still current)",type:"date"}];
 $("#ctyAdd").onclick=()=>form("Add a county to a payer",cF,{},v=>again(save("county",v)));
 app.querySelectorAll("[data-cty]").forEach(a=>a.onclick=e=>{e.preventDefault();const c=S.counties.find(x=>x.id==a.dataset.cty);form("County",cF,c,v=>again(save("county",Object.assign({id:c.id},v))),()=>again(save("county",{id:c.id,delete:true})))});
 const sF=[{k:"name",label:"Name of this schedule"},{k:"in_use",label:"Use this schedule for what we expect",type:"select",options:[["true","Yes, in use"],["false","No, keep on file to compare"]]},{k:"eff_from",label:"From",type:"date"},{k:"eff_to",label:"Through (leave blank if still current)",type:"date"},{k:"note",label:"Note",type:"area"}];
 $("#schAdd").onclick=()=>form("Add a rate schedule",[{k:"payer_id",label:"Payer",type:"select",options:pOpt}].concat(sF),{in_use:"true"},v=>again(save("schedule",v)));
 app.querySelectorAll("[data-sch]").forEach(b=>b.onclick=()=>{const s=S.schedules.find(x=>x.id==b.dataset.sch);form("Rate schedule",sF,Object.assign({},s,{in_use:String(s.in_use)}),v=>again(save("schedule",Object.assign({id:s.id,payer_id:s.payer_id},v))),()=>again(save("schedule",{id:s.id,delete:true})))});
 const rF=[{k:"level",label:"Level",type:"select",options:lOpt},{k:"age_min",label:"Youngest age (0 for all ages)",type:"number",def:0},{k:"age_max",label:"Oldest age (99 for all ages)",type:"number",def:99},{k:"daily",label:"Daily rate",type:"number",step:"0.01"},{k:"payer_label",label:"What the payer calls this level"}];
 app.querySelectorAll("[data-rateadd]").forEach(b=>b.onclick=()=>form("Add a rate",rF,{},v=>again(save("rate",Object.assign({schedule_id:b.dataset.rateadd},v)))));
 app.querySelectorAll("[data-rate]").forEach(b=>b.onclick=()=>{const r=S.schedules.find(x=>x.id==b.dataset.s).rates.find(x=>x.id==b.dataset.rate);form("Rate",rF,r,v=>again(save("rate",Object.assign({id:r.id},v))),()=>again(save("rate",{id:r.id,delete:true})))});
 const fF=[{k:"level",label:"Level",type:"select",options:lOpt},{k:"daily",label:"Daily rate",type:"number",step:"0.01"},{k:"eff_from",label:"From",type:"date"},{k:"eff_to",label:"Through (leave blank if still current)",type:"date"}];
 $("#fpAdd").onclick=()=>form("Add a foster parent rate",fF,{},v=>again(save("fp_rate",v)));
 app.querySelectorAll("[data-fp]").forEach(b=>b.onclick=()=>{const f=S.fp_rates.find(x=>x.id==b.dataset.fp);form("Foster parent rate",fF,f,v=>again(save("fp_rate",Object.assign({id:f.id},v))),()=>again(save("fp_rate",{id:f.id,delete:true})))});
 const xF=[{k:"dfps_id",label:"Child's PID"},{k:"payer_id",label:"Payer",type:"select",options:pOpt},{k:"eff_from",label:"From",type:"date"},{k:"eff_to",label:"Through (leave blank if still current)",type:"date"},{k:"note",label:"Note"}];
 $("#cpAdd").onclick=()=>form("Child paid by a different payer",xF,{},v=>again(save("child_payer",v)));
 app.querySelectorAll("[data-cp]").forEach(b=>b.onclick=()=>{const c=S.child_payer.find(x=>x.id==b.dataset.cp);form("Child paid by a different payer",xF,c,v=>again(save("child_payer",Object.assign({id:c.id},v))),()=>again(save("child_payer",{id:c.id,delete:true})))});
}

/* ---------- start ---------- */
async function start(){
 if(!window.BHC||!BHC.available()){app.innerHTML=`<div class="card">This page could not load. Check your connection and refresh.</div>`;return}
 sb=BHC.client();let p=null;try{p=await BHC.profile()}catch(e){}
 if(!p){app.innerHTML=`<div class="card" id="si"></div>`;window.BHSignIn($("#si"),()=>start(),{roles:["Staff"]});return}
 let role="none";try{const r=await sb.rpc("my_role");role=r.data}catch(e){}
 let lead=false;try{lead=!!(await sb.rpc("bh_is_lead")).data}catch(e){}
 if(role!=="leadership"||!lead){app.innerHTML=`<div class="card"><h1>Page not found</h1><p>Return to the <a href="../admin/">Staff Dashboard</a>.</p></div>`;return}
 document.title="Money · Benevolent House";$("#sub").textContent="Leadership only";
 const t=new Date();MONTH=ymd(new Date(t.getFullYear(),t.getMonth()-1,1));
 const q=new URLSearchParams(location.search).get("m");if(/^\d{4}-\d{2}$/.test(q||""))MONTH=q+"-01";
 await refresh();
}
start();
})();
