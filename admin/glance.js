/* Agency at a glance: the first thing on Today. Every number is counted live from the Homes and Placements records, and opens the names behind it. */
(function(){
"use strict";
const SSCCS=["TFCN","OCOK","DFPS","Texans Together","EMPOWER","Other"],TYPES=["Foster","Kinship","Adoptive"],NONE="Not set";
const CONTRACTED=["TFCN","OCOK","DFPS","Texans Together"],LEVELS=["Basic","Moderate","Specialized","Intense","Standard","Therapeutic"];
let KIDS=null,WHY=null,pick=null,seq=0,bad=false;
const CSS=`<style>.gl h3{margin:16px 0 6px;font-size:1rem}.gl .gr{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:8px}.gl .gb{overflow-wrap:anywhere;min-width:0;background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 12px;text-align:left;font:inherit;color:var(--ink);cursor:pointer;min-height:44px}.gl .gb:hover{background:#FAF6F1}.gl .gb[aria-pressed="true"]{box-shadow:inset 0 -3px 0 var(--brown);background:#FAF6F1}.gl .gb b{display:block;font-size:1.6rem;line-height:1.1;font-variant-numeric:tabular-nums}.gl .gb span{font-size:.9rem;color:var(--muted)}.gl .gb.miss{border-left:4px solid #C98A1B}.gl .gb.sm b{display:inline;font-size:1.15rem;margin-right:6px}.gl .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:0 28px}.gl .chk{border-left:4px solid var(--red);background:#FDF3F1;border-radius:8px;padding:10px 14px;margin:12px 0 0}.gl .chk a{font-weight:600}#glList{margin-top:16px;scroll-margin-top:12px}#glList select,#glList input{font:inherit;padding:6px 8px;border:1px solid #CFC4B8;border-radius:8px;max-width:170px}</style>`;
const by=(a,b)=>String(a).localeCompare(String(b));
const homeKind=x=>x.matched&&!["Closed","Withdrawn"].includes(x.standing)?"Matched":x.standing;
/* one spelling per level, so "basic" and "Basic" are counted together */
/* adoption motivated is a trait, not a status: these homes are also counted in their status above */
const adopting=()=>homesList().filter(x=>x.adopt&&!["Closed","Withdrawn"].includes(x.standing));
const val=(p,k)=>{const v=String(p[k]||"").trim().replace(/\s+/g," ");if(!v)return NONE;if(k!=="service_level")return v;const l=v.toLowerCase();return LEVELS.find(x=>x.toLowerCase()===l)||((KIDS||[]).map(x=>String(x.service_level||"").trim().replace(/\s+/g," ")).filter(x=>x.toLowerCase()===l).sort()[0])||v};
const tally=(L,k,order)=>{const m={};if(order&&L===KIDS)CONTRACTED.forEach(c=>{m[c]=0});L.forEach(p=>{const v=val(p,k);m[v]=(m[v]||0)+1});return Object.entries(m).sort((a,b)=>(a[0]===NONE)-(b[0]===NONE)||(order?order.indexOf(a[0])-order.indexOf(b[0]):b[1]-a[1]||by(a[0],b[0])))};
const FIELD={type:["placement_type","placement type"],sscc:["sscc","SSCC"],level:["service_level","level or service package"]};
function match(){if(!pick)return null;const[k,v,v2]=pick;
 if(k==="home")return v==="Adopt"?adopting().sort((a,b)=>by(homeKind(a),homeKind(b))||by(a.home,b.home)):homesList().filter(x=>homeKind(x)===v);
 if(k==="all")return KIDS.slice();
 if(k==="both")return KIDS.filter(p=>val(p,"sscc")===v&&val(p,"service_level")===v2);
 return KIDS.filter(p=>val(p,FIELD[k][0])===v)}
function title(){const[k,v,v2]=pick;
 if(k==="home")return v==="Adopt"?"Adoption motivated homes":v==="Matched"?"Matched adoption only (not licensed)":v+" homes";
 if(k==="all")return "All children placed";if(k==="both")return `${v}, ${v2}`;
 return v===NONE?`No ${FIELD[k][1]} on file`:k==="type"?v+" placements":v}
const box=(k,v,n,l,cls,v2)=>`<button type="button" class="gb ${cls||""}" data-gl="${esc(JSON.stringify([k,v,v2||""]))}" aria-pressed="${!!pick&&pick[0]===k&&pick[1]===v&&(pick[2]||"")===(v2||"")}"><b>${n}</b> <span>${esc(l)}</span></button>`;

function checks(){const H=homesList(),out=[];
 const off=H.filter(x=>!["Active","Matched"].includes(homeKind(x))).map(x=>[x,KIDS.filter(p=>p.home_label===x.home).length]).filter(r=>r[1]);
 off.forEach(([x,n])=>out.push(`<a href="#" data-ghome="${esc(x.home)}">${esc(x.home)}</a> is marked ${esc(x.standing)} but has ${n===1?"1 child":n+" children"} placed.`));
 const known=new Set(H.map(x=>x.home)),lost=KIDS.filter(p=>!known.has(p.home_label));
 if(lost.length)out.push(`${lost.length===1?"1 child is":lost.length+" children are"} placed in a home that is not on the Homes list: ${[...new Set(lost.map(p=>p.home_label))].map(esc).join("; ")}.`);
 return out}

/* why a home is inactive; one marked in the portal with no reason is called out until someone gives it */
const whyOf=x=>(WHY||[]).find(r=>(r.emails||[]).some(e=>(x.emails||[]).includes(e)));
const whyCell=x=>{const r=whyOf(x);return r&&r.reason?`${esc(r.reason)}${r.by_name?`<br><span class="small muted">${esc(r.by_name)}</span>`:""}`:r&&r.asked?`<a href="#" data-gwhy="${esc(x.home)}">Not given. Add it</a>`:`<span class="muted">Not recorded (before the portal)</span>`};
const noWhy=()=>homesList().filter(x=>homeKind(x)==="Inactive"&&(r=>r&&r.asked&&!r.reason)(whyOf(x)));
function list(){const R=match();if(!R)return "";const homes=pick[0]==="home",edit=!homes&&can("manage_families");
 const why=homes&&pick[1]==="Inactive"&&WHY;const kidsIn=h=>(KIDS||[]).filter(p=>p.home_label===h).length;
 const head=`<div id="glList"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px"><h3 style="margin:0" id="glHead" tabindex="-1">${esc(title())} (${R.length})</h3><button type="button" class="btn ghost sm" id="glClose">Close list</button></div>`;
 if(!R.length)return head+`<p class="muted">None right now.</p></div>`;
 if(homes)return head+`<div class="tscroll"><table class="hometable"><thead><tr><th>Home</th>${pick[1]==="Adopt"?"<th>Status</th>":""}<th>Since</th>${why?"<th>Reason</th>":""}${KIDS?"<th>Children placed</th>":""}</tr></thead><tbody>${R.map(x=>`<tr><td data-l="Home"><a href="#" data-ghome="${esc(x.home)}">${esc(x.home)}</a></td>${pick[1]==="Adopt"?`<td data-l="Status">${esc(homeKind(x)==="Matched"?"Matched adoption only":x.standing)}</td>`:""}<td data-l="Since">${esc(fmtYmd(x.since))}</td>${why?`<td data-l="Reason">${whyCell(x)}</td>`:""}${KIDS?`<td data-l="Children placed">${kidsIn(x.home)}</td>`:""}</tr>`).join("")}</tbody></table></div></div>`;
 const sel=(p,k,O,l)=>p[k]?esc(p[k]):edit?`<select data-gq="${p.id}" data-k="${k}" aria-label="${esc(l)} for ${esc(p.child_name)}"><option value="">Choose</option>${O.map(o=>`<option>${esc(o)}</option>`).join("")}</select>`:NONE;
 const LV=[...new Set(LEVELS.concat(tally(KIDS,"service_level").map(r=>r[0]).filter(x=>x!==NONE)))];
 const lv=p=>val(p,"service_level")!==NONE?esc(val(p,"service_level"))+(p.t3c?" (T3C)":""):sel(Object.assign({},p,{service_level:""}),"service_level",LV,"Level or service package");
 return head+`<div class="tscroll"><table class="hometable"><thead><tr><th>Child</th><th>Home</th><th>Placed</th><th>Type</th><th>SSCC</th><th>Level or service package</th></tr></thead><tbody>${R.sort((a,b)=>by(a.home_label,b.home_label)||by(a.child_name,b.child_name)).map(p=>`<tr><td data-l="Child"><b>${esc(p.child_name)}</b></td><td data-l="Home"><a href="#" data-ghome="${esc(p.home_label)}">${esc(p.home_label)}</a></td><td data-l="Placed">${esc(fmtYmd(p.placement_date))}</td><td data-l="Type">${sel(p,"placement_type",TYPES,"Placement type")}</td><td data-l="SSCC">${sel(p,"sscc",SSCCS,"SSCC")}</td><td data-l="Level">${lv(p)}</td></tr>`).join("")}</tbody></table></div>${edit&&R.some(p=>["placement_type","sscc","service_level"].some(k=>val(p,k)===NONE))?`<p style="position:sticky;bottom:0;background:#fff;padding:10px 0;margin:0"><button type="button" class="btn" id="glSave" disabled>Save answers</button></p>`:""}${edit?`<p class="small muted">Choose the missing answers, then save them together. To correct one already on file, or to enter a level that is not listed, open the child in Placements.</p>`:""}</div>`}

function draw(){const el=document.getElementById("glance");if(!el)return;const H=homesList(),n=k=>H.filter(x=>homeKind(x)===k).length;
 let h=CSS+`<div class="card gl"><h2 style="margin-top:0">Agency at a glance</h2><p class="small muted" style="margin:0">Counted live from the portal. Click a number to see the names.</p><h3>Families</h3><div class="gr">${box("home","Active",n("Active"),"Active")}${box("home","Inactive",n("Inactive"),"Inactive")}${box("home","Matched",n("Matched"),"Matched adoption only (not licensed)")}${box("home","Applicant",n("Applicant"),"Applicants")}${box("home","Adopt",adopting().length,"Adoption motivated")}</div><p class="small muted" style="margin:6px 0 0">Adoption motivated families are also counted under their status.</p>`;
 if(KIDS){const T=k=>KIDS.filter(p=>val(p,"placement_type")===k).length,miss=T(NONE),S=tally(KIDS,"sscc",SSCCS);
  h+=`<h3>Children placed</h3><div class="gr">${box("all","",KIDS.length,"All children")}${TYPES.map(t=>box("type",t,T(t),t+" placements")).join("")}${miss?box("type",NONE,miss,"Type not set","miss"):""}</div>${miss?`<p class="small" style="margin:6px 0 0">Foster, kinship and adoptive counts are not complete until those ${miss} are filled in. Click "Type not set" to finish them.</p>`:""}
  <div class="two"><div><h3>By SSCC</h3><div class="gr">${S.map(([k,c])=>box("sscc",k,c,k,k===NONE?"miss":"")).join("")}</div></div><div><h3>By level of care or service package</h3><div class="gr">${KIDS.length?"":`<span class="muted">None right now.</span>`}${tally(KIDS,"service_level").map(([k,c])=>box("level",k,c,k,k===NONE?"miss":"")).join("")}</div></div></div>
  ${KIDS.length?"<h3>Level within each SSCC</h3>":""}<div class="two">${S.filter(r=>r[1]).map(([k])=>`<div style="margin:0 0 8px"><div class="small" style="font-weight:600;margin-bottom:4px">${esc(k)}</div><div style="display:flex;flex-wrap:wrap;gap:6px">${tally(KIDS.filter(p=>val(p,"sscc")===k),"service_level").map(([l,c])=>box("both",k,c,l,"sm"+(l===NONE?" miss":""),l)).join("")}</div></div>`).join("")}</div>`;
  const C=checks();if(C.length)h+=`<div class="chk"><b>These records disagree. Please correct the one that is wrong.</b><ul style="margin:6px 0 0;padding-left:20px">${C.map(c=>`<li>${c}</li>`).join("")}</ul></div>`}
 const NW=noWhy();if(NW.length)h+=`<div class="chk"><b>Marked inactive with no reason given</b><ul style="margin:6px 0 0;padding-left:20px">${NW.map(x=>{const r=whyOf(x);return `<li><a href="#" data-gwhy="${esc(x.home)}">${esc(x.home)}</a>, inactive since ${esc(fmtYmd(x.since))}${r.by_name?`, marked by ${esc(r.by_name)}`:""}. Click to add the reason.</li>`}).join("")}</ul></div>`;
 if(bad)h+=`<p class="small" style="color:var(--red)">The children could not be counted just now. Refresh the page to try again.</p>`;
 el.innerHTML=h+list()+`</div>`;
 const left=()=>{const n=[...el.querySelectorAll("[data-gq]")].filter(i=>i.value).length;return !n||confirm(`Leave without saving ${n} ${n===1?"answer":"answers"}?`)};
 const back=v=>{if(!left())return;pick=null;draw();const x=[...document.querySelectorAll("#glance [data-gl]")].find(z=>z.dataset.gl===JSON.stringify(v));if(x){x.focus();x.scrollIntoView({block:"nearest"})}};
 el.querySelectorAll("[data-gl]").forEach(b=>b.onclick=()=>{const v=JSON.parse(b.dataset.gl);if(pick&&JSON.stringify(pick)===b.dataset.gl)return back(v);if(!left())return;pick=v;draw();const t=document.getElementById("glHead");t.focus({preventScroll:true});document.getElementById("glList").scrollIntoView({block:"start",behavior:"smooth"})});
 const cl=document.getElementById("glClose");if(cl)cl.onclick=()=>back(pick);
 el.querySelectorAll("[data-ghome]").forEach(a=>a.onclick=e=>{e.preventDefault();const x=homesList().find(z=>z.home===a.dataset.ghome);if(x)homeHistory(x);else toast("That home is not on the Homes list")});
 el.querySelectorAll("[data-gwhy]").forEach(a=>a.onclick=e=>{e.preventDefault();if(!left())return;const x=homesList().find(z=>z.home===a.dataset.gwhy);if(x)addReason(x)});
 const sv=document.getElementById("glSave"),Q=()=>[...el.querySelectorAll("[data-gq]")].filter(i=>i.value);
 if(sv){const up=()=>{const n=Q().length;sv.disabled=!n;sv.textContent=n?`Save ${n} ${n===1?"answer":"answers"}`:"Save answers"};el.querySelectorAll("[data-gq]").forEach(i=>i.onchange=up);up();
  sv.onclick=async()=>{const by={};Q().forEach(i=>{(by[i.dataset.gq]=by[i.dataset.gq]||{})[i.dataset.k]=i.value});sv.disabled=true;sv.textContent="Saving";let ok=0;const bad=[];
   for(const[id,v]of Object.entries(by)){const p=(KIDS||[]).find(x=>x.id===+id);let error;try{({error}=await BHC.client().rpc("pl_quick",{p_id:+id,p_type:v.placement_type||null,p_sscc:v.sscc||null,p_level:v.service_level||null}))}catch(e){error=e}
    if(error)bad.push((p?p.child_name:"A child")+": "+error.message);else{ok++;if(p)Object.assign(p,v);BHC.log("placement_fill",Object.keys(v).join(", ")+" for placement "+id)}}
   if(!KIDS||!document.getElementById("glance"))return;draw();const t=document.getElementById("glHead");t&&t.focus();
   if(bad.length)alert(`Saved ${ok}. Not saved:\n`+bad.join("\n"));else toast(ok===1?"Saved for 1 child":`Saved for ${ok} children`)}}}

window.renderGlance=async function(){const my=++seq;pick=null;KIDS=null;WHY=null;bad=false;draw();if(!can("manage_families"))return;
 const wy=BHC.client().rpc("inactive_reasons").then(r=>r.error?null:r.data,()=>null);
 const{data,error}=await BHC.client().from("placements").select("id,child_name,home_label,placement_date,placement_type,sscc,service_level,t3c").is("discharge_date",null).order("id").range(0,999);
 const w=await wy;
 if(my!==seq||!document.getElementById("glance"))return;
 WHY=w;if(error){bad=true;draw();return}
 KIDS=data||[];draw()};
})();
