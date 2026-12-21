/* Agency at a glance: the first thing on Today. Every number is counted live from the Homes and Placements records, and opens the names behind it. */
(function(){
"use strict";
const SSCCS=["TFCN","OCOK","DFPS","Texans Together","EMPOWER","Other"],TYPES=["Foster","Kinship","Adoptive"],NONE="Not set";
const CONTRACTED=["TFCN","OCOK","DFPS","Texans Together"],LEVELS=["Basic","Moderate","Specialized","Intense","Standard","Therapeutic"];
let pIdx=-1,loading=false,KIDS=null,WHY=null,pick=null,seq=0,bad=false;
const CSS=`<style>.gl .glmore{margin-top:14px;border-top:1px solid var(--line);padding-top:6px}.gl .glmore>summary{cursor:pointer;font-weight:700;color:var(--brown-dk);padding:8px 0}.gl h3{margin:20px 0 8px;font-size:1rem}.gl .hl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px}@media(max-width:700px){.gl .hl{grid-template-columns:1fr}}.gl .mt{background:#FAF6F1;border-radius:10px;padding:4px 6px 10px;min-width:0}.gl .gb{font:inherit;color:var(--ink);background:transparent;border:0;border-radius:8px;cursor:pointer;text-align:left;min-height:44px}.gl .gb:focus-visible{outline:3px solid var(--brown);outline-offset:2px}@media(pointer:coarse){.gl .gb{min-height:44px}}.gl .gb:hover{background:#F1E8DD}.gl .gb[aria-pressed="true"]{box-shadow:inset 0 -3px 0 var(--brown);background:#F1E8DD}.gl .big{display:block;width:100%;padding:8px 10px}.gl .big b{display:block;font-size:2rem;line-height:1.1;color:var(--brown);font-variant-numeric:tabular-nums}.gl .big span{font-size:.95rem;color:var(--ink);font-weight:600}.gl .sub{display:flex;flex-wrap:wrap;gap:2px 4px;padding:0 4px}.gl .sub .gb{font-size:.86rem;color:var(--muted);padding:4px 6px;min-height:32px;text-decoration:underline;text-decoration-color:currentColor;text-decoration-thickness:1px;text-underline-offset:3px}.gl .sub .gb.fix{color:var(--amber);font-weight:600;text-decoration-color:currentColor;background:var(--amber-bg)}.gl .sub .note{font-size:.86rem;color:var(--muted);padding:4px 6px}.gl .warn{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;background:var(--amber-bg);border-left:4px solid #C98A1B;border-radius:0;padding:10px 14px;margin:14px 0 0;color:var(--amber)}.gl .warn .gb{color:var(--amber);font-weight:600;text-decoration:underline;padding:4px 6px;min-height:36px}.gl .warn .gb:hover{background:#FBE9B7}.gl .sr{display:grid;grid-template-columns:minmax(120px,170px) 64px 1fr;align-items:center;gap:6px 10px;padding:6px 0;border-bottom:1px solid var(--line)}.gl .sr:last-of-type{border-bottom:0}.gl .sr .nm{font-weight:600}.gl .sr .gb.n{background:#F3EDE6;justify-self:start;font-weight:700;font-size:1.2rem;color:var(--brown);padding:4px 10px;font-variant-numeric:tabular-nums}.gl .lv{display:flex;flex-wrap:wrap;gap:6px}.gl .lv .gb{background:#F3EDE6;color:var(--brown-dk);padding:4px 10px;min-height:36px;font-size:.92rem}.gl .lv .gb b{font-variant-numeric:tabular-nums;margin-right:5px}.gl .lv .gb:hover{background:#E9DFD3}.gl .lv .gb.miss{background:var(--amber-bg);color:var(--amber)}.gl .alls{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:10px;font-size:.9rem;color:var(--muted)}@media(max-width:560px){.gl .sr{grid-template-columns:1fr auto}.gl .sr .lv{grid-column:1/-1}}.gl .warn .gb{text-align:left}.gl .warn ul{margin:0;padding-left:0;list-style:none;display:flex;flex-wrap:wrap;gap:2px 14px}.gl .redlist{margin:8px 0 0;padding-left:20px}.gl .chk{border-left:4px solid var(--red);background:#FDF3F1;border-radius:0;padding:10px 14px;margin:12px 0 0}.gl .chk a{font-weight:600}#glPop{position:absolute;z-index:60;max-width:300px;min-width:200px;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px rgba(43,35,32,.16);padding:10px 14px;font-size:.9rem;color:var(--ink);max-height:420px;overflow-y:auto}#glPop .pl{font:inherit;font-size:.86rem;background:none;border:0;padding:6px 0;margin-right:14px;color:var(--brown);font-weight:600;text-decoration:underline;cursor:pointer;min-height:32px}#glPop .pl:focus-visible{outline:3px solid var(--brown);outline-offset:2px}#glPop b.t{display:block;color:var(--brown);margin-bottom:4px}#glPop ul{margin:0;padding-left:18px}#glPop li{margin:1px 0}#glPop .m{color:var(--muted);font-size:.82rem;margin-top:6px}.glsave{position:sticky;bottom:0;background:#fff;border-top:1px solid var(--line);padding:10px 12px;margin:0;display:flex;gap:12px;align-items:center;z-index:2}.glsave .btn:disabled{opacity:1;background:#D8D2CC;color:#4A403B}#glList{margin-top:16px;scroll-margin-top:12px}#glList select,#glList input{font:inherit;padding:6px 8px;border:1px solid #CFC4B8;border-radius:8px;max-width:170px}@media(max-width:700px){.gl .hl{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.gl .big{padding:6px 4px}.gl .big b{font-size:1.5rem}.gl .big span{font-size:.8rem}.gl .sub{padding:0}.gl .sub .gb{padding:4px;font-size:.8rem}}</style>`;
/* the SSCC and level details stay folded until opened, and each person's browser remembers the choice */
const MK="bh_glance_more";const moreOpen=()=>{try{return localStorage.getItem(MK)==="1"}catch(e){return false}};
const by=(a,b)=>String(a).localeCompare(String(b));
const homeKind=x=>x.matched&&!["Closed","Withdrawn"].includes(x.standing)?"Matched":x.standing;
/* one spelling per level, so "basic" and "Basic" are counted together */
/* adoption motivated is a trait, not a status: these homes are also counted in their status above */
const adoptingActive=()=>homesList().filter(x=>x.adopt&&homeKind(x)==="Active");
const adopting=()=>homesList().filter(x=>x.adopt&&!["Closed","Withdrawn"].includes(x.standing));
const val=(p,k)=>{const v=String(p[k]||"").trim().replace(/\s+/g," ");if(!v)return NONE;if(k==="placement_type"){const t=TYPES.find(x=>x.toLowerCase()===v.toLowerCase());return t||v}if(k!=="service_level")return v;const l=v.toLowerCase();return LEVELS.find(x=>x.toLowerCase()===l)||((KIDS||[]).map(x=>String(x.service_level||"").trim().replace(/\s+/g," ")).filter(x=>x.toLowerCase()===l).sort()[0])||v};
const tally=(L,k,order)=>{const m={};if(order&&L===KIDS)CONTRACTED.forEach(c=>{m[c]=0});L.forEach(p=>{const v=val(p,k);m[v]=(m[v]||0)+1});return Object.entries(m).sort((a,b)=>(a[0]===NONE)-(b[0]===NONE)||(order?((x=>{const i=order.indexOf(x);return i<0?999:i})(a[0])-(x=>{const i=order.indexOf(x);return i<0?999:i})(b[0])||by(a[0],b[0])):b[1]-a[1]||by(a[0],b[0])))};
const FIELD={type:["placement_type","placement type"],sscc:["sscc","SSCC"],level:["service_level","level or service package"]};
function match(pk){pk=pk||pick;if(!pk)return null;const[k,v,v2]=pk;
 if(k==="home"&&v==="NoWhy")return noWhy().sort((a,b)=>by(a.home,b.home));
 if(k==="home"&&v==="AdoptActive")return adoptingActive().sort((a,b)=>by(a.home,b.home));
 if(k==="home")return v==="Adopt"?adopting().sort((a,b)=>by(homeKind(a),homeKind(b))||by(a.home,b.home)):homesList().filter(x=>homeKind(x)===v);
 if(k==="all")return KIDS.slice();
 if(k==="both")return KIDS.filter(p=>val(p,"sscc")===v&&val(p,"service_level")===v2);
 return KIDS.filter(p=>val(p,FIELD[k][0])===v)}
function title(pk){const[k,v,v2]=pk||pick;
 if(k==="home"&&v==="NoWhy")return "Inactive with no reason given";
 if(k==="home"&&v==="AdoptActive")return "Active homes that are adoption motivated";
 if(k==="home")return v==="Adopt"?"Adoption motivated homes, any status":v==="Matched"?"Matched adoption only (not licensed)":v+" homes";
 if(k==="all")return "All children placed";if(k==="both")return `${v}, ${v2}`;
 return v===NONE?`No ${FIELD[k][1]} on file`:k==="type"?v+" placements":v}
const box=(k,v,n,l,cls,v2)=>`<button type="button" class="gb ${cls||""}" data-gl="${esc(JSON.stringify([k,v,v2||""]))}" aria-pressed="${!!pick&&pick[0]===k&&pick[1]===v&&(pick[2]||"")===(v2||"")}"><b>${n}</b> <span>${esc(l)}</span></button>`;

const btn=(k,v,html,cls,v2,lab)=>`<button type="button" class="gb ${cls||""}" data-gl="${esc(JSON.stringify([k,v,v2||""]))}" aria-pressed="${!!pick&&pick[0]===k&&pick[1]===v&&(pick[2]||"")===(v2||"")}"${lab?` aria-label="${esc(lab)}"`:""}>${html}</button>`;
const plural=(n,one,many)=>n+" "+(n===1?one:many);
function checks(){const H=homesList(),out=[];
 const off=H.filter(x=>!["Active","Matched"].includes(homeKind(x))).map(x=>[x,KIDS.filter(p=>p.home_label===x.home).length]).filter(r=>r[1]);
 off.forEach(([x,n])=>out.push(`<a href="#" data-ghome="${esc(x.home)}">${esc(x.home)}</a> is marked ${esc(x.standing)} but has ${n===1?"1 child":n+" children"} placed.`));
 const known=new Set(H.map(x=>x.home)),lost=KIDS.filter(p=>!known.has(p.home_label));
 if(lost.length)out.push(`${lost.length===1?"1 child is":lost.length+" children are"} placed in a home that is not on the Homes list: ${[...new Set(lost.map(p=>p.home_label))].map(esc).join("; ")}.`);
 return out}

/* why a home is inactive. Since Dec 9, 2026 the database will not let anyone mark a home inactive without a reason,
   so a home marked in the portal with no reason was marked before that rule. Those are not records to fix; a reason can still be added. */
const whyOf=x=>(WHY||[]).find(r=>(r.emails||[]).some(e=>(x.emails||[]).includes(e)));
const whyCell=x=>{const r=whyOf(x);return r&&r.reason?`${esc(r.reason)}${r.by_name?`<br><span class="small muted">${esc(r.by_name)}</span>`:""}`:r&&r.asked?`<span class="muted">Not recorded (marked before a reason was required)</span> <a href="#" class="small" data-gwhy="${esc(x.home)}">Add one</a>`:`<span class="muted">Not recorded (before the portal)</span>`};
const noWhy=()=>homesList().filter(x=>homeKind(x)==="Inactive"&&(r=>r&&r.asked&&!r.reason)(whyOf(x)));
function list(){const R=match();if(!R)return "";const homes=pick[0]==="home",edit=!homes&&can("manage_families");
 const why=homes&&["Inactive","NoWhy"].includes(pick[1])&&WHY;const kidsIn=h=>(KIDS||[]).filter(p=>p.home_label===h).length;
 const head=`<div id="glList"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px"><h3 style="margin:0" id="glHead" tabindex="-1">${esc(title())} (${R.length})</h3><button type="button" class="btn ghost sm" id="glClose">Close list</button>${homes&&pick[1]==="AdoptActive"&&adopting().length>adoptingActive().length?`<button type="button" class="btn ghost sm" data-gl="${esc(JSON.stringify(["home","Adopt",""]))}">Also show ${adopting().length-adoptingActive().length} adoption motivated homes that are not active</button>`:""}${homes&&pick[1]==="Adopt"?`<button type="button" class="btn ghost sm" data-gl="${esc(JSON.stringify(["home","AdoptActive",""]))}">Show active homes only</button>`:""}</div>`;
 if(!R.length)return head+`<p class="muted">None right now.</p></div>`;
 if(homes)return head+`<div class="tscroll"><table class="hometable"><thead><tr><th>Home</th>${pick[1]==="Adopt"?"<th>Status</th>":""}<th>Since</th>${why?"<th>Reason</th>":""}${KIDS?"<th>Children placed</th>":""}</tr></thead><tbody>${R.map(x=>`<tr><td data-l="Home"><a href="#" data-ghome="${esc(x.home)}">${esc(x.home)}</a></td>${pick[1]==="Adopt"?`<td data-l="Status">${esc(homeKind(x)==="Matched"?"Matched adoption only":x.standing)}</td>`:""}<td data-l="Since">${esc(fmtYmd(x.since))}</td>${why?`<td data-l="Reason">${whyCell(x)}</td>`:""}${KIDS?`<td data-l="Children placed">${kidsIn(x.home)}</td>`:""}</tr>`).join("")}</tbody></table></div></div>`;
 const sel=(p,k,O,l)=>p[k]?esc(p[k]):edit?`<select data-gq="${p.id}" data-k="${k}" aria-label="${esc(l)} for ${esc(p.child_name)}"><option value="">Choose</option>${O.map(o=>`<option>${esc(o)}</option>`).join("")}</select>`:NONE;
 const LV=[...new Set(LEVELS.concat(tally(KIDS,"service_level").map(r=>r[0]).filter(x=>x!==NONE)))];
 const lv=p=>val(p,"service_level")!==NONE?esc(val(p,"service_level"))+(p.t3c?" (T3C)":""):sel(Object.assign({},p,{service_level:""}),"service_level",LV,"Level or service package");
 return head+`<div class="tscroll"><table class="hometable"><thead><tr><th>Child</th><th>Home</th><th>Placed</th><th>Type</th><th>SSCC</th><th>Level or service package</th></tr></thead><tbody>${R.sort((a,b)=>by(a.home_label,b.home_label)||by(a.child_name,b.child_name)).map(p=>`<tr><td data-l="Child"><b>${esc(p.child_name)}</b></td><td data-l="Home"><a href="#" data-ghome="${esc(p.home_label)}">${esc(p.home_label)}</a></td><td data-l="Placed">${esc(fmtYmd(p.placement_date))}</td><td data-l="Type">${sel(p,"placement_type",TYPES,"Placement type")}</td><td data-l="SSCC">${sel(p,"sscc",SSCCS,"SSCC")}</td><td data-l="Level">${lv(p)}</td></tr>`).join("")}</tbody></table></div>${edit&&R.some(p=>["placement_type","sscc","service_level"].some(k=>val(p,k)===NONE))?`<p class="glsave"><button type="button" class="btn" id="glSave" disabled>Save answers</button> <span class="small muted" id="glCount"></span></p>`:""}${edit?`<p class="small muted">Choose the missing answers, then save them together. To correct one already on file, or to enter a level that is not listed, open the child in Placements.</p>`:""}</div>`}

function draw(){const el=document.getElementById("glance");if(!el)return;const H=homesList(),n=k=>H.filter(x=>homeKind(x)===k).length;
 const ina=n("Inactive"),mat=n("Matched"),ad=adopting().length,adA=adoptingActive().length;
 const fam=`<div class="mt">${btn("home","Active",`<b>${n("Active")}</b><span>Active families</span>`,"big")}<div class="sub">${adA?btn("home","AdoptActive",`${adA} adoption motivated`):""}${ina?btn("home","Inactive",`${ina} inactive`):""}${mat?btn("home","Matched",`${mat} matched adoption only`):""}</div></div>`;
 const appl=`<div class="mt">${btn("home","Applicant",`<b>${n("Applicant")}</b><span>Applicants in process</span>`,"big")}</div>`;
 let h=CSS+`<div class="card gl"><h2 style="margin-top:0">Agency at a glance</h2><p class="small muted" style="margin:0">Counted live from the portal. Click any number to see the names.</p>`;
 const W=[];
 if(!KIDS){h+=`<div class="hl">${fam}${loading||bad?`<div class="mt"><div class="big"><b>${loading?"…":"–"}</b><span>Children placed${bad?" (not available)":""}</span></div></div>`:""}${appl}</div>`}
 else{const T=k=>KIDS.filter(p=>val(p,"placement_type")===k).length,mT=T(NONE),mS=KIDS.filter(p=>val(p,"sscc")===NONE).length,mL=KIDS.filter(p=>val(p,"service_level")===NONE).length;
  const allMiss=KIDS.length&&mT===KIDS.length;
  const typ=allMiss?btn("type",NONE,"Placement type not set yet. Fill in now","fix"):tally(KIDS,"placement_type",TYPES).filter(r=>r[1]&&r[0]!==NONE).map(([t,c])=>btn("type",t,`${c} ${t.toLowerCase()}`)).join("")+(mT?btn("type",NONE,`${mT} not set`):"");
  h+=`<div class="hl">${fam}<div class="mt">${btn("all","",`<b>${KIDS.length}</b><span>Children placed</span>`,"big")}<div class="sub">${typ}</div></div>${appl}</div>`;
  const kc=x=>plural(x,"child","children");
  if(mT&&!allMiss)W.push(btn("type",NONE,`${kc(mT)} missing placement type`));
  if(mS)W.push(btn("sscc",NONE,`${kc(mS)} missing SSCC`));
  if(mL)W.push(btn("level",NONE,`${kc(mL)} missing level of care`));}
  const C=KIDS?checks():[];
 if(W.length||C.length)h+=`<div class="warn"><b>Records to fix:</b><ul>${W.map(w=>`<li>${w}</li>`).join("")}</ul>${C.length?`<ul class="redlist" style="display:block;list-style:disc;padding-left:20px;width:100%;color:var(--red)">${C.map(c=>`<li>${c}</li>`).join("")}</ul>`:""}</div>`;
 if(KIDS&&KIDS.length){const rows=tally(KIDS,"sscc",SSCCS).filter(r=>r[1]),cols=tally(KIDS,"service_level",LEVELS).filter(r=>r[1]);
  const lab=l=>l===NONE?"level not set":l;
  h+=`<details class="glmore" id="glMoreD"${moreOpen()||(pick&&["sscc","level","both"].includes(pick[0])&&pick[1]!==NONE)?" open":""}><summary>Children by SSCC and level of care</summary><div role="list" style="margin-top:8px">${rows.map(([s,c])=>`<div class="sr" role="listitem"><span class="nm">${esc(s===NONE?"SSCC not set":s)}</span>${btn("sscc",s,String(c),"n",null,`${c}, ${s===NONE?"SSCC not set":s} total`)}<div class="lv">${tally(KIDS.filter(p=>val(p,"sscc")===s),"service_level",LEVELS).filter(r=>r[1]).map(([l,k])=>btn("both",s,`<b>${k}</b>${esc(lab(l))}`,l===NONE?"miss":"",l,`${k} ${lab(l)}, ${s===NONE?"no SSCC":s}`)).join("")}</div></div>`).join("")}</div>
  <div class="alls"><span>All levels of care:</span><div class="lv">${cols.map(([l,k])=>btn("level",l,`<b>${k}</b>${esc(lab(l))}`,l===NONE?"miss":"",null,`${k} ${lab(l)}, all SSCCs`)).join("")}</div></div></details>`}
 if(bad)h+=`<p class="small" style="color:var(--red)">The children could not be counted just now. Refresh the page to try again.</p>`;
 hidePop();el.innerHTML=h+list()+`</div>`;if(pick){const all=[...el.querySelectorAll("[data-gl]")],on=all.filter(b=>b.getAttribute("aria-pressed")==="true");if(on.length>1&&all[pIdx]&&on.includes(all[pIdx]))on.forEach(b=>{if(b!==all[pIdx])b.setAttribute("aria-pressed","false")})}wirePop(el);
 const mo=document.getElementById("glMoreD");if(mo)mo.querySelector("summary").addEventListener("click",()=>{try{localStorage.setItem(MK,mo.open?"0":"1")}catch(e){}});
 const left=()=>{const n=[...el.querySelectorAll("[data-gq]")].filter(i=>i.value).length;return !n||confirm(`Leave without saving ${n} ${n===1?"answer":"answers"}?`)};
 const back=v=>{if(!left())return;pick=null;draw();const all=[...document.querySelectorAll("#glance [data-gl]")],x=all[pIdx]&&all[pIdx].dataset.gl===JSON.stringify(v)?all[pIdx]:all.find(z=>z.dataset.gl===JSON.stringify(v));if(x){x.focus();x.scrollIntoView({block:"nearest"})}};
 el.querySelectorAll("[data-gl]").forEach(b=>b.onclick=()=>{const v=JSON.parse(b.dataset.gl);if(pick&&JSON.stringify(pick)===b.dataset.gl)return back(v);if(!left())return;pIdx=[...el.querySelectorAll("[data-gl]")].indexOf(b);pick=v;draw();const t=document.getElementById("glHead");t.focus({preventScroll:true});document.getElementById("glList").scrollIntoView({block:"start",behavior:"smooth"})});
 const cl=document.getElementById("glClose");if(cl)cl.onclick=()=>back(pick);
 el.querySelectorAll("[data-ghome]").forEach(a=>a.onclick=e=>{e.preventDefault();const x=homesList().find(z=>z.home===a.dataset.ghome);if(x)homeHistory(x);else toast("That home is not on the Homes list")});
 el.querySelectorAll("[data-gwhy]").forEach(a=>a.onclick=e=>{e.preventDefault();if(!left())return;const x=homesList().find(z=>z.home===a.dataset.gwhy);if(x)addReason(x)});
 const sv=document.getElementById("glSave"),Q=()=>[...el.querySelectorAll("[data-gq]")].filter(i=>i.value);
 if(sv){const up=()=>{const n=Q().length;sv.disabled=!n;sv.textContent=n?`Save ${n} ${n===1?"answer":"answers"}`:"Save answers";const gc=document.getElementById("glCount");if(gc)gc.textContent=`${n} of ${el.querySelectorAll("[data-gq]").length} answers chosen`};el.querySelectorAll("[data-gq]").forEach(i=>i.onchange=up);up();
  sv.onclick=async()=>{const by={};Q().forEach(i=>{(by[i.dataset.gq]=by[i.dataset.gq]||{})[i.dataset.k]=i.value});sv.disabled=true;sv.textContent="Saving";let ok=0;const bad=[];
   for(const[id,v]of Object.entries(by)){const p=(KIDS||[]).find(x=>x.id===+id);let error;try{({error}=await BHC.client().rpc("pl_quick",{p_id:+id,p_type:v.placement_type||null,p_sscc:v.sscc||null,p_level:v.service_level||null}))}catch(e){error=e}
    if(error)bad.push((p?p.child_name:"A child")+": "+error.message);else{ok++;if(p)Object.assign(p,v);BHC.log("placement_fill",Object.keys(v).join(", ")+" for placement "+id)}}
   if(!KIDS||!document.getElementById("glance"))return;draw();const t=document.getElementById("glHead");t&&t.focus();
   if(bad.length)alert(`Saved ${ok}. Not saved:\n`+bad.join("\n"));else toast(ok===1?"Saved for 1 child":`Saved for ${ok} children`)}}}

/* hover or keyboard focus on a number shows a quick preview of the names; clicking still opens the full list */
let popT=null,popB=null;
const popEl=()=>{let d=document.getElementById("glPop");if(!d){d=document.createElement("div");d.id="glPop";d.setAttribute("role","dialog");d.setAttribute("aria-label","Names");d.hidden=true;document.body.appendChild(d);
 d.addEventListener("mouseenter",()=>clearTimeout(popT));d.addEventListener("mouseleave",()=>laterHide());d.addEventListener("focusin",()=>clearTimeout(popT));d.addEventListener("focusout",e=>{if(!d.contains(e.relatedTarget)&&e.relatedTarget!==popB)laterHide()})}return d};
function laterHide(){clearTimeout(popT);popT=setTimeout(hidePop,250)}
function hidePop(){clearTimeout(popT);const d=document.getElementById("glPop");if(d)d.hidden=true;popB=null}
function place(b,d){const r=b.getBoundingClientRect(),w=d.offsetWidth,hh=d.offsetHeight;
 let left=r.left+window.scrollX;left=Math.max(8,Math.min(left,window.scrollX+document.documentElement.clientWidth-w-8));
 let top=r.bottom+window.scrollY+6;if(r.bottom+hh+10>window.innerHeight&&r.top>hh+10)top=r.top+window.scrollY-hh-6;
 d.style.left=left+"px";d.style.top=top+"px"}
function showPop(b,all){const pk=JSON.parse(b.dataset.gl),R=match(pk);if(!R)return;const d=popEl(),kid=pk[0]!=="home",MAX=8;popB=b;
 const nm=x=>kid?`${esc(x.child_name)} <span class="muted">· ${esc(x.home_label)}</span>`:esc(x.home);
 const L=R.slice().sort((a,c)=>kid?by(a.child_name,c.child_name):by(a.home,c.home)),show=all?L:L.slice(0,MAX);
 d.innerHTML=`<b class="t">${esc(title(pk))} (${R.length})</b>${R.length?`<ul>${show.map(x=>`<li>${nm(x)}</li>`).join("")}</ul>`:`<span class="muted">None right now.</span>`}<div class="m">${!all&&R.length>MAX?`<button type="button" class="pl" id="glMore">and ${R.length-MAX} more. Show all ${R.length}</button>`:""}${R.length?`<button type="button" class="pl" id="glOpen">Open the full list</button>`:""}</div>`;
 d.hidden=false;place(b,d);b.setAttribute("aria-describedby","glPop");
 const mo=document.getElementById("glMore");if(mo)mo.onclick=()=>{showPop(b,true);const f=d.querySelector("#glOpen");if(f)f.focus({preventScroll:true});d.scrollTop=0};
 const op=document.getElementById("glOpen");if(op)op.onclick=()=>{hidePop();b.click()}}
function wirePop(el){if(!window.matchMedia||!matchMedia("(hover:hover)").matches)return;
 el.querySelectorAll("[data-gl]").forEach(b=>{b.addEventListener("mouseenter",()=>{clearTimeout(popT);popT=setTimeout(()=>showPop(b),250)});b.addEventListener("mouseleave",laterHide);b.addEventListener("focus",()=>showPop(b));b.addEventListener("blur",e=>{const d=document.getElementById("glPop");if(!(d&&d.contains(e.relatedTarget)))laterHide()});b.addEventListener("click",hidePop)})}
document.addEventListener("keydown",e=>{if(e.key==="Escape")hidePop()});
window.addEventListener("scroll",()=>{const d=document.getElementById("glPop");if(d&&!d.hidden&&popB)place(popB,d)},{passive:true});

window.renderGlance=async function(){const my=++seq;pick=null;KIDS=null;WHY=null;bad=false;loading=can("manage_families");draw();if(!loading)return;
 const wy=BHC.client().rpc("inactive_reasons").then(r=>r.error?null:r.data,()=>null);
 const{data,error}=await BHC.client().from("placements").select("id,child_name,home_label,placement_date,placement_type,sscc,service_level,t3c").is("discharge_date",null).order("id").range(0,999);
 const w=await wy;
 if(my!==seq||!document.getElementById("glance"))return;
 WHY=w;loading=false;if(error){bad=true;draw();return}
 KIDS=data||[];draw()};
})();
