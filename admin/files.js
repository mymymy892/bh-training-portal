/* Staff Dashboard: Children, the Child File and the Family File (Ms. Orr, December 17, 2026).
   Google Drive stays the filing cabinet and the place to edit. The portal keeps a list of what is in each child's and each
   family's Drive folder, refreshed every day, so staff can find a document from the child's or family's page and open it in
   Drive. Placements link a child to a family. Nothing here changes a Drive file. Staff with Manage families only. */
(function(){
let PLS=null,TOPS=null,LINKS=null,PW=null,LAST=null,cTab="in",cQ="",cSort="name";
const c=()=>BHC.client();
const D=s=>s?new Date(String(s).slice(0,10)+"T12:00"):null;
const dShort=s=>s?D(s).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const dWhen=s=>s?new Date(s).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const norm=s=>String(s||"").toLowerCase().replace(/&/g," and ").replace(/[^a-z0-9]+/g,"");
const first=n=>{n=String(n||"").trim();const i=n.indexOf(",");return i<0?n:(n.slice(i+1).trim()+" "+n.slice(0,i).trim()).trim()};
function age(dob){if(!dob)return"";const b=D(dob),n=new Date();let m=(n.getFullYear()-b.getFullYear())*12+n.getMonth()-b.getMonth();if(n.getDate()<b.getDate())m--;if(m<0)return"";return m<24?m+(m===1?" month":" months"):Math.floor(m/12)+" years"}
function span(a,b){const x=D(a),y=b?D(b):new Date();if(!x)return"";let m=(y.getFullYear()-x.getFullYear())*12+y.getMonth()-x.getMonth();if(y.getDate()<x.getDate())m--;if(m<1){const d=Math.max(0,Math.round((y-x)/864e5));return d+(d===1?" day":" days")}const yr=Math.floor(m/12);m%=12;return[yr?yr+(yr===1?" year":" years"):"",m?m+(m===1?" month":" months"):""].filter(Boolean).join(" ")}
const KIND={closing:"Closing summary",transfer:"Transfer summary",discharge:"Discharge summary",plan72:"72-hour plan",admission:"Admission assessment",addendum:"Home study addendum"};
const PWST={needs_info:["Waiting for information","due"],writing:["Being written","due"],submitted:["Waiting for approval","due"],changes:["Changes asked","due"],approved:["Approved","ok"],on_file:["On file","ok"],cancelled:["Not needed","none"]};

/* ---------- data ---------- */
async function loadBase(force){
 if(PLS&&TOPS&&LINKS&&!force)return;
 const[p,t,l,w,r]=await Promise.all([
  c().from("placements").select("id,home_label,child_name,child_dob,sex,county,placement_date,discharge_date,discharge_reason,sscc,service_level,cw_name,cw_email,case_manager").order("placement_date",{ascending:false}),
  c().from("drive_items").select("id,top_title,root").eq("is_top",true),
  c().from("drive_links").select("*"),
  c().from("paperwork").select("id,kind,home_label,placement_id,event_date,status,approved_at").neq("status","cancelled"),
  c().from("drive_sync_runs").select("finished_at").not("finished_at","is",null).order("finished_at",{ascending:false}).limit(1)]);
 if(p.error)throw p.error;PLS=p.data||[];TOPS=t.error?[]:(t.data||[]);LINKS=l.error?[]:(l.data||[]);PW=w.error?[]:(w.data||[]);LAST=r.data&&r.data[0]?r.data[0].finished_at:null}
const CHILD_ROOTS=["active_clients","discharged_clients"],HOME_ROOTS=["homes_prospective","homes_active","homes_inactive","homes_closed"];
/* a name in either order ("Lee, Salem" or "Salem Lee") gives the same key */
const nkey=n=>String(n||"").toLowerCase().replace(/&/g," ").split(/[^a-z0-9']+/).map(w=>w.replace(/'/g,"")).filter(Boolean).sort().join(" ");
/* one entry per child, built from placements; a child placed twice keeps one record, even if one entry lacks a birth date */
function children(){const m=new Map();
 PLS.forEach(p=>{const nk=nkey(p.child_name);const same=[...m.values()].filter(c=>c.nk===nk);let ch=same.find(c=>!c.dob||!p.child_dob||c.dob===p.child_dob);
  if(!ch){ch={key:nk+"|"+(p.child_dob||""),nk,name:p.child_name,dob:p.child_dob,sex:p.sex,pls:[]};m.set(ch.key,ch)}if(!ch.dob&&p.child_dob)ch.dob=p.child_dob;ch.pls.push(p)});
 const list=[...m.values()];const dup=new Set(list.map(c=>c.nk).filter((k,i,a)=>a.indexOf(k)!==i));
 list.forEach(ch=>{ch.twin=dup.has(ch.nk);ch.pls.sort((a,b)=>String(b.placement_date||"").localeCompare(String(a.placement_date||"")));ch.open=ch.pls.find(p=>!p.discharge_date)||null;ch.cur=ch.open||ch.pls[0];ch.inCare=!!ch.open;ch.folder=childFolder(ch)});
 /* folders with no placement in the portal (mostly records from before the portal); a folder that belongs to a placed child is never listed twice */
 const used=new Set(list.map(ch=>ch.folder&&ch.folder.id).filter(Boolean)),placed=new Set(list.map(c=>c.nk));
 TOPS.filter(t=>CHILD_ROOTS.includes(t.root)&&!used.has(t.id)&&!placed.has(nkey(t.top_title))&&!/^template/i.test(t.top_title)).forEach(t=>{const nm=String(t.top_title).trim();list.push({key:"drive:"+t.id,nk:nkey(nm),name:nm,dob:null,pls:[],open:null,cur:null,inCare:false,folder:t,driveOnly:true,activeFolder:t.root==="active_clients"})});
 return list}
function childFolder(ch){const ln=LINKS.find(x=>x.kind==="child"&&x.subject===ch.key)||(!ch.twin&&LINKS.find(x=>x.kind==="child"&&x.subject===ch.name));if(ln){return TOPS.find(t=>t.id===ln.top_id)||{id:ln.top_id,top_title:ch.name,root:"active_clients"}}
 if(ch.twin)return null;const hits=TOPS.filter(t=>CHILD_ROOTS.includes(t.root)&&nkey(t.top_title)===ch.nk);
 if(!hits.length)return null;return hits.find(t=>t.root===(ch.open?"active_clients":"discharged_clients"))||hits[0]}
/* a family's surname must match whole words of the home label or a caregiver's last name ("Park" never matches "Parker Home") */
const words=s=>String(s||"").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const hasRun=(ws,target)=>{for(let i=0;i<ws.length;i++){let acc="";for(let k=i;k<ws.length;k++){acc+=ws[k];if(acc===target)return true;if(acc.length>=target.length)break}}return false};
function homeFolder(x){const ln=LINKS.find(l=>l.kind==="home"&&l.subject===x.home);if(ln)return Object.assign({},TOPS.find(t=>t.id===ln.top_id)||{id:ln.top_id,top_title:x.home,root:"homes_active"},{confirmed:true});
 const lw=words(x.home);const people=(x.people||[]).map(a=>words(a.full_name));const lasts=people.map(w=>w[w.length-1]).filter(Boolean),firsts=people.map(w=>w[0]).filter(Boolean);
 const want=x.standing==="Applicant"?"homes_prospective":x.standing==="Inactive"?"homes_inactive":(x.standing==="Closed"||x.standing==="Withdrawn")?"homes_closed":"homes_active";
 const scored=TOPS.filter(t=>HOME_ROOTS.includes(t.root)).map(t=>{const sur=norm(String(t.top_title).split(",")[0]);let s=0;
  if(sur&&(hasRun(lw,sur)||lasts.includes(sur)))s+=10;else return null;
  const tw=words(t.top_title);firsts.forEach(f=>{if(f&&tw.includes(f))s+=3});if(t.root===want)s+=2;return{t,s}}).filter(Boolean).sort((a,b)=>b.s-a.s);
 if(!scored.length)return null;if(scored.length>1&&scored[0].s===scored[1].s)return{ambiguous:scored.filter(z=>z.s===scored[0].s).map(z=>z.t)};return scored[0].t}

/* ---------- the shared document list ---------- */
const CHILD_ORDER=["Placement Paperwork","Service Plans & Admissions Assessment","7-day Visit Documentation","Post-Placement Visits","Foster Parent Progress Notes","Medical Dental Documentation","Psychological ECI CANS","Therapy Notes","Education Documentation","Legal Documentation","LOC Authorizations","Serious Incident Reports","Discharge Summary","Adoption Placement Paperwork"];
const HOME_ORDER=["Home Assessment, Addendums, and Guide","Verification, agreements and reports","Background checks","Identification","Training and CPR","Inspections and home safety","Health and income","Quarterly Evaluations","Other family documents"];
const FIX={"service plans & admissions asessment":"Service Plans & Admissions Assessment","loc authorization":"LOC Authorizations","psychological cans eci":"Psychological ECI CANS"};
/* files saved loose in a family's folder are sorted by what their names say, so the list reads like a home file checklist */
const HOME_SORT=[["Background checks",/background|police|\bbgc\b|fingerprint|fbi|criminal|abuse.?neglect|central registry|\bcanr?\b/i],["Identification",/\bdl\b|driver|ssn|social security|birth cert|passport|\bid card|marriage|divorce/i],["Training and CPR",/training|\bcpr\b|first aid|quiz|certificate of (completion|attendance)/i],["Inspections and home safety",/inspection|fire|health|floor ?plan|pet|vaccin|water|septic|well test|safety/i],["Verification, agreements and reports",/verification|agreement|agency home report|direct deposit|w-?9|application|reference|consent|policy|acknowledg/i],["Health and income",/physical|medical|tb test|income|pay ?stub|insurance|budget|financial/i]];
function groupName(path,kind,title){let g=String(path||"").split(" / ")[0].trim();if(!g){if(kind!=="home")return"Other documents";const hit=HOME_SORT.find(([,re])=>re.test(title||""));return hit?hit[0]:"Other family documents"}g=FIX[g.toLowerCase()]||g;return g}
function orderOf(g,kind){const L=kind==="home"?HOME_ORDER:CHILD_ORDER;const n=norm(g);let i=L.findIndex(x=>n.includes(norm(x))||norm(x).includes(n));if(/postplacementvisits/.test(n)){const y=(g.match(/\d{4}/)||[])[0];return L.indexOf("Post-Placement Visits")+(y?(3000-+y)/10000:0)}
 if(g==="Other documents")return 900;return i<0?500:i}
const typeOf=it=>{const m=it.mime||"",t=String(it.title||"").toLowerCase();if(/pdf$/.test(m)||t.endsWith(".pdf"))return"PDF";if(/wordprocessing|msword/.test(m)||/\.docx?$/.test(t))return"Word";if(/google-apps\.document/.test(m))return"Google Doc";if(/sheet|excel/.test(m))return"Sheet";if(/^image\//.test(m))return"Picture";return""};
const bare=t=>String(t||"").replace(/\.(pdf|docx?|xlsx?|jpe?g|png|txt)$/i,"");
function openUrl(it){const m=it.mime||"";if(it.is_folder)return"https://drive.google.com/drive/folders/"+it.id;if(/google-apps\.document/.test(m))return"https://docs.google.com/document/d/"+it.id+"/edit";if(/google-apps\.spreadsheet/.test(m))return"https://docs.google.com/spreadsheets/d/"+it.id+"/edit";return"https://drive.google.com/file/d/"+it.id+"/view"}
const rx=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
/* "Last, First" or "Last_First" at the start of a file name repeats the child's name on every line; it is shown without it */
const childStrip=name=>{const[l,f]=String(name||"").split(",").map(x=>x.trim());if(!l||!f)return null;return new RegExp("^(?:"+rx(l)+"[\\s,_-]+"+rx(f.split(" ")[0])+"|"+rx(f.split(" ")[0])+"[\\s_-]+"+rx(l)+")(?=[\\s_,.-]|$)","i")};
const homeStrip=t=>{const l=String(t||"").split(",")[0].trim();return l?new RegExp("^"+rx(l)+"(?=[\\s,_-])","i"):null};
const folderUrl=id=>"https://drive.google.com/drive/folders/"+id;
async function itemsFor(topId){const out=[];let from=0;for(;;){const{data,error}=await c().from("drive_items").select("id,title,mime,folder_path,is_folder,modified_at,created_at").eq("top_id",topId).order("modified_at",{ascending:false}).range(from,from+999);if(error)throw error;out.push(...(data||[]));if(!data||data.length<1000)break;from+=1000}return out}
function fileHtml(kind,files,folder,uid,strip){
 const show=t=>{let x=bare(t);if(strip)x=x.replace(strip,"").replace(/^[\s_,.-]+/,"");return x||bare(t)};
 if(!files.length)return`<p class="muted" style="margin:0">The Drive folder has no documents yet.</p>`;
 const g={};files.forEach(f=>{const k=groupName(f.folder_path,kind,f.title);(g[k]=g[k]||[]).push(f)});
 const names=Object.keys(g).sort((a,b)=>orderOf(a,kind)-orderOf(b,kind)||a.localeCompare(b));
 /* a Word file and its PDF with the same name show as one line, with a link to each */
 const pair=L=>{const m=new Map();L.forEach(f=>{const k=f.folder_path+"|"+bare(f.title).trim().toLowerCase();(m.get(k)||m.set(k,[]).get(k)).push(f)});return[...m.values()].map(v=>v.sort((a,b)=>(typeOf(a)==="PDF"?0:1)-(typeOf(b)==="PDF"?0:1)))};
 const row=v=>{const f=v[0];const when=v.map(x=>x.modified_at).filter(Boolean).sort().pop();return`<li class="ff-row" data-ffname="${esc(norm(f.title))}"><a href="${esc(openUrl(f))}" target="_blank" rel="noopener" title="${esc(bare(f.title))}">${esc(show(f.title))}</a><span class="ff-meta">${v.map(x=>typeOf(x)?`<a class="ff-type" href="${esc(openUrl(x))}" target="_blank" rel="noopener" title="Open the ${esc(typeOf(x))} copy">${esc(typeOf(x))}</a>`:"").join("")}${when?"Changed "+esc(dWhen(when)):""}</span></li>`};
 const recent=pair(files).sort((a,b)=>String(b[0].created_at||b[0].modified_at).localeCompare(String(a[0].created_at||a[0].modified_at))).slice(0,3);
 const miss=(kind==="child"?CHILD_ORDER.filter(x=>x!=="Adoption Placement Paperwork"):[]).filter(x=>!names.some(n=>norm(n).includes(norm(x))));
 return`<div class="ff-tools noprint"><input type="search" id="ffq${uid}" placeholder="Find a document by name" aria-label="Find a document by name"><span class="small muted" id="ffn${uid}">${pair(files).length} ${pair(files).length===1?"document":"documents"}</span></div>
 <div class="ff-recent"><h3>Recently added or changed</h3><ul class="ff-list">${recent.map(row).join("")}</ul></div>
 <div id="ffg${uid}">${names.map(n=>{const L=g[n];const newest=L.map(f=>f.modified_at).filter(Boolean).sort().pop();
  return`<details class="ff-grp" data-ffgrp><summary><span class="ff-gname">${esc(n)}</span><span class="ff-count">${pair(L).length}</span>${newest?`<span class="ff-new small muted">Last changed ${esc(dWhen(newest))}</span>`:""}</summary><ul class="ff-list">${pair(L).map(row).join("")}</ul></details>`}).join("")}</div>
 ${miss.length?`<p class="small muted" style="margin:10px 0 0">Nothing filed yet in: ${miss.map(esc).join(", ")}.</p>`:""}<p class="small muted ff-none" id="ffz${uid}" hidden>No document names match.</p>`}
function wireFiles(uid){const q=$("#ffq"+uid);if(!q)return;q.oninput=()=>{const v=norm(q.value);let shown=0;
 document.querySelectorAll("#ffg"+uid+" [data-ffgrp]").forEach(d=>{let n=0;d.querySelectorAll(".ff-row").forEach(li=>{const ok=!v||li.dataset.ffname.includes(v);li.hidden=!ok;if(ok)n++});d.hidden=v&&!n;if(v)d.open=!!n;shown+=n});
 const r=q.closest(".ff").querySelector(".ff-recent");if(r)r.hidden=!!v;$("#ffz"+uid).hidden=!v||shown>0;$("#ffn"+uid).textContent=v?shown+" found":""}}
const synced=()=>LAST?`Updated from Google Drive ${esc(new Date(LAST).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))} · `:"";
const howto=`Documents open in Google Drive, where you edit them as always. Something saved today shows here after the next update; use Open the Drive folder to see it now.`;
const DRIVETIP="Opens in Google Drive. If Drive asks, sign in to the Benevolent House Drive account.";
function pickerHtml(kind,subject,roots,cands,uid){const opts=(cands&&cands.length?cands:TOPS.filter(t=>roots.includes(t.root))).slice().sort((a,b)=>String(a.top_title).localeCompare(String(b.top_title)));
 const lab={active_clients:"Active Clients",discharged_clients:"Discharged Clients",homes_prospective:"Prospective homes",homes_active:"Active homes",homes_inactive:"Inactive homes",homes_closed:"Closed homes"};
 return`<div class="ff-pick noprint"><label for="ffp${uid}">${cands&&cands.length?"More than one Drive folder could be this "+(kind==="home"?"family's":"child's")+". Choose the right one.":"Choose this "+(kind==="home"?"family's":"child's")+" Drive folder"}</label><div style="display:flex;gap:8px;flex-wrap:wrap"><select id="ffp${uid}" style="flex:1 1 260px;max-width:460px"><option value="">Choose a folder</option>${opts.map(t=>`<option value="${esc(t.id)}">${esc(t.top_title)} (${esc(lab[t.root]||"")})</option>`).join("")}</select><button class="btn sm" id="ffs${uid}">Use this folder</button></div></div>`}
function wirePicker(kind,subject,uid,after){const b=$("#ffs"+uid);if(!b)return;b.onclick=async()=>{const v=$("#ffp"+uid).value;if(!v){toast("Choose a folder first");return}b.disabled=true;
 const{error}=await c().from("drive_links").upsert({kind,subject,top_id:v,set_at:new Date().toISOString()},{onConflict:"kind,subject"});b.disabled=false;if(error){toast(error.message);return}
 const l=await c().from("drive_links").select("*");LINKS=l.data||LINKS;toast("Saved. This folder is used from now on.");after()}}
const css=`<style>.ff h2{margin-top:0}.ff-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start}.ff-tools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0}.ff-tools input{flex:1 1 260px;max-width:460px;padding:.6rem .8rem;border:1px solid #8A7B70;border-radius:8px;min-height:44px}
.ff-recent{background:var(--cream);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin:0 0 10px}.ff-recent h3{margin:0 0 2px;font-size:.82rem;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.ff-list{list-style:none;margin:0;padding:0}.ff-row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--line);align-items:baseline}.ff-row:first-child{border-top:0}.ff-row>a{font-weight:500;color:var(--ink);text-decoration:none;overflow-wrap:anywhere}.ff-row>a:hover,.ff-row>a:focus-visible{text-decoration:underline;color:var(--green-dk)}.ff-meta{flex:0 0 auto;font-size:.84rem;color:var(--muted);white-space:nowrap;display:flex;gap:8px;align-items:center}.ff-type{background:#fff;border:1px solid var(--line);color:var(--muted);border-radius:6px;padding:.05rem .45rem;font-size:.75rem;font-weight:600;text-decoration:none}a.ff-type:hover{border-color:var(--green);color:var(--green-dk)}
.ff-grp{border:1px solid #EDE4D8;border-radius:10px;margin:6px 0;background:#fff}.ff-grp summary{display:flex;gap:10px;align-items:center;padding:14px 16px;list-style:none}.ff-grp summary::-webkit-details-marker{display:none}.ff-grp summary:before{content:"";width:8px;height:8px;border-right:2px solid var(--brown);border-bottom:2px solid var(--brown);transform:rotate(-45deg);flex:0 0 8px}.ff-grp[open] summary:before{transform:rotate(45deg) translate(-2px,-2px)}
.ff-gname{font-weight:700;color:var(--brown-dk)}.ff-count{background:var(--sand);color:var(--brown-dk);border-radius:999px;padding:0 .5rem;font-size:.8rem;font-weight:700}.ff-new{margin-left:auto}.ff-grp .ff-list{padding:0 14px 8px}
@media(max-width:640px){.ff-row{flex-direction:column;gap:2px}.ff-new{display:none}}
.cl-card{background:#fff;border:1px solid var(--line);border-left:4px solid var(--green);cursor:pointer;border-radius:12px;padding:14px 16px;display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1.2fr) auto;gap:14px;align-items:center}.cl-card.out{border-left-color:#9A8F87}.cl-card h3{margin:0 0 2px;font-size:1.08rem}.cl-card h3 a{color:var(--ink);text-decoration:none}.cl-card h3 a:hover{text-decoration:underline}.cl-card:hover{box-shadow:0 2px 10px rgba(0,0,0,.06)}.cl-card .btn{background:#fff;color:var(--green-dk);border:1.5px solid var(--green)}.cl-card .btn:hover{background:var(--green-bg)}.ff .note{font-size:.85rem;color:var(--muted);margin:2px 0 0}.grid2.top{align-items:start}
@media(max-width:760px){.cl-card{grid-template-columns:1fr}}
.ff-pick{background:var(--amber-bg);border-radius:10px;padding:10px 14px;margin:8px 0}.ff-pick label{margin-top:0}</style>`;

/* ---------- Children ---------- */
window.renderChildren=async function(){if(!area("children")){$("#view").innerHTML=nav("children")+`<div class="card">You do not have access to the Children tab.</div>`;wireNav();return}$("#view").innerHTML=nav("children")+`<div class="card">Loading…</div>`;wireNav();
 try{await loadBase(true)}catch(e){$("#view").innerHTML=nav("children")+`<div class="card">Could not load: ${esc(e.message||e)}</div>`;wireNav();return}draw()};
window.openChildKey=async function(k){try{await loadBase()}catch(e){}if(children().some(x=>x.key===k))return openChild(k);return window.renderChildren()};
function draw(){DN.at("children",null,"Children");const all=children();const inC=all.filter(x=>x.inCare),gap=all.filter(x=>x.driveOnly&&x.activeFolder),out=all.filter(x=>!x.inCare&&!(x.driveOnly&&x.activeFolder));const q=norm(cQ);
 let rows=q?all.filter(x=>norm(x.name+" "+first(x.name)+" "+(x.cur?x.cur.home_label:"")).includes(q)):(cTab==="in"?inC:out);
 rows=rows.slice().sort(cSort==="home"?(a,b)=>String(a.cur&&a.cur.home_label||"~").localeCompare(String(b.cur&&b.cur.home_label||"~"))||String(a.name).localeCompare(String(b.name)):cSort==="recent"?(a,b)=>String(b.cur&&(b.cur.discharge_date||b.cur.placement_date)||"").localeCompare(String(a.cur&&(a.cur.discharge_date||a.cur.placement_date)||"")):(a,b)=>String(a.name).localeCompare(String(b.name)));
 const card=x=>{const p=x.cur;const nm=esc(first(x.name));
  const mid=x.driveOnly?(x.activeFolder?`<div class="small"><span class="pill due">No placement entered</span></div><div class="small muted">Has a folder in Active Clients in Google Drive.</div>`:`<div class="small muted">Records in Google Drive only, from before the portal.</div>`)
   :x.inCare?`<div class="small">With <a href="#" data-fam="${esc(p.home_label)}">${esc(p.home_label)}</a></div><div class="small muted">Placed ${esc(dShort(p.placement_date))}, ${esc(span(p.placement_date))} ago</div>`
   :`<div class="small">Left care ${esc(dShort(p.discharge_date))}</div><div class="small muted">Last with <a href="#" data-fam="${esc(p.home_label)}">${esc(p.home_label)}</a></div>`;
  return`<article class="cl-card ${x.inCare?"":"out"}"><div><h3><a href="#" data-child="${esc(x.key)}">${nm}</a></h3><div class="small muted">${x.dob?esc(age(x.dob))+" old":""}${x.dob&&p&&p.sscc?" · ":""}${p&&p.sscc?esc(p.sscc):""}${p&&p.service_level?" · "+esc(p.service_level):""}</div></div><div>${mid}</div><div class="noprint"><button class="btn sm" data-child="${esc(x.key)}">Open Child File</button></div></article>`};
 $("#view").innerHTML=nav("children")+css+`<h1>Children</h1><p class="lead">Every child placed with Benevolent House. Open a child to see their placements and their Child File, the documents in their Google Drive folder.</p><p class="noprint"><button class="btn ghost sm" onclick="renderChildRecs()">Medical, dental and therapy paperwork from families</button></p>
 <div class="toolbar noprint"><input id="cq" type="search" placeholder="Search children or families" value="${esc(cQ)}" aria-label="Search children or families"><select id="csort" aria-label="Sort" style="padding:.55rem .7rem;border:1px solid #8A7B70;border-radius:8px;min-height:44px"><option value="name" ${cSort==="name"?"selected":""}>Sort by name</option><option value="home" ${cSort==="home"?"selected":""}>Sort by family</option><option value="recent" ${cSort==="recent"?"selected":""}>Most recent first</option></select></div>
 ${q?`<p class="small" style="margin:0 0 8px"><b>${rows.length} ${rows.length===1?"child matches":"children match"}</b> "${esc(cQ)}". <a href="#" id="cqclear">Clear search</a></p>`:`<div class="tabs" role="tablist"><button role="tab" aria-selected="${cTab==="in"}" data-ctab="in">In care (${inC.length})</button><button role="tab" aria-selected="${cTab==="out"}" data-ctab="out">Left care (${out.length})</button></div>`}
 <div class="hlist">${rows.map(card).join("")||`<div class="card muted">${q?"No children match that search.":"No children here."}</div>`}</div>
 ${!q&&cTab==="in"&&gap.length?`<h2>Folders in Active Clients with no placement entered (${gap.length})</h2><p class="small muted" style="margin-top:0">These children have a folder in the Active Clients folder in Google Drive but no placement in the portal, so they are not counted above. Enter the placement, or move the folder to Discharged Clients if the child has left care.</p><div class="hlist">${gap.map(card).join("")}</div>`:""}`;
 wireNav();document.querySelectorAll("[data-ctab]").forEach(b=>b.onclick=()=>{cTab=b.dataset.ctab;draw()});
 $("#cq").oninput=e=>{cQ=e.target.value;const pos=e.target.selectionStart;draw();const i=$("#cq");i.focus();i.setSelectionRange(pos,pos)};$("#cqclear")&&($("#cqclear").onclick=e=>{e.preventDefault();cQ="";draw()});
 $("#csort").onchange=e=>{cSort=e.target.value;draw()};
 document.querySelectorAll("[data-child]").forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();openChild(b.dataset.child)});document.querySelectorAll(".cl-card").forEach(cd=>cd.onclick=e=>{if(e.target.closest("a,button"))return;const t=cd.querySelector("[data-child]");if(t)openChild(t.dataset.child)});wireFam()}
function wireFam(){document.querySelectorAll("[data-fam]").forEach(a=>a.onclick=e=>{e.preventDefault();const h=(typeof homesList==="function"?homesList():[]).find(x=>x.home===a.dataset.fam);if(h)homeHistory(h);else toast("That family is not on the Families list")})}
window.openChildFile=async function(name,dob){try{await loadBase()}catch(e){toast("Could not load");return}const k=nkey(name)+"|"+(dob||"");const L=children();const ch=L.find(x=>x.key===k)||L.find(x=>x.nk===nkey(name)&&(!dob||!x.dob||x.dob===dob));if(ch)openChild(ch.key);else toast("No Child File found")};
async function openChild(key){const ch=children().find(x=>x.key===key);if(!ch)return;const nm=first(ch.name);DN.at("child",key,nm);const p=ch.cur;
 $("#view").innerHTML=nav("children")+css+`<h1>${esc(nm)}</h1><div class="card">Loading…</div>`;wireNav();window.scrollTo(0,0);
 const ids=ch.pls.map(x=>x.id);const docs=PW.filter(w=>ids.includes(w.placement_id)).sort((a,b)=>String(b.event_date).localeCompare(String(a.event_date)));
 let files=[],ferr="";if(ch.folder&&!ch.folder.ambiguous){try{files=(await itemsFor(ch.folder.id)).filter(f=>!f.is_folder)}catch(e){ferr=e.message||String(e)}}
 const kv=[["Date of birth",ch.dob?dShort(ch.dob)+" ("+age(ch.dob)+")":""],[ch.inCare?"Placed with":"Last placed with",p?`<a href="#" data-fam="${esc(p.home_label)}">${esc(p.home_label)}</a>`:""],["Placed on",p?dShort(p.placement_date)+(ch.inCare?" ("+span(p.placement_date)+")":""):""],["Left care",p&&p.discharge_date?dShort(p.discharge_date)+(p.discharge_reason?", "+esc(p.discharge_reason):""):""],["SSCC",p&&p.sscc],["Service level",p&&p.service_level],["County",p&&p.county],["CPS caseworker",p&&p.cw_name?esc(p.cw_name)+(p.cw_email?` <a href="mailto:${esc(p.cw_email)}">${esc(p.cw_email)}</a>`:""):""],["Case manager",p&&p.case_manager]].filter(r=>r[1]);
 const uid="c"+Date.now();
 const fileCard=`<div class="card ff"><div class="ff-head"><div><h2>Child File</h2><p class="note">${synced()}${howto}</p></div>${ch.folder&&!ch.folder.ambiguous?`<a class="btn ghost sm noprint" href="${folderUrl(ch.folder.id)}" target="_blank" rel="noopener" title="${DRIVETIP}" style="text-decoration:none">Open the Drive folder</a>`:""}</div>
  ${ferr?`<p class="small" style="color:var(--red)">The document list could not load (${esc(ferr)}).</p>`:ch.folder&&!ch.folder.ambiguous?fileHtml("child",files,ch.folder,uid,childStrip(ch.folder.top_title||ch.name)):`<p style="margin:10px 0 0">${ch.twin?"Two children share this name, so choose this child's Drive folder below. You only do this once.":"We could not find this child's Drive folder. Choose it below. You only do this once."}</p>${ch.driveOnly?"":pickerHtml("child",ch.twin?ch.key:ch.name,CHILD_ROOTS,null,uid)}`}</div>`;
 $("#view").innerHTML=nav("children")+css+`<p class="noprint small" style="margin:0 0 4px"><a href="#" id="cback">Back to Children</a></p><h1>${esc(nm)}</h1>
 <p class="lead">${ch.driveOnly?"Records in Google Drive only. This child was not entered as a placement in the portal.":ch.inCare?`<span class="st st-Active">In care</span> ${p.home_label?"with "+esc(p.home_label):""}`:`<span class="st st-Closed">Left care</span>${p&&p.discharge_date?" "+esc(dShort(p.discharge_date)):""}`}</p>
 ${ch.driveOnly?"":`<div class="grid2 top"><div class="card"><h2 style="margin-top:0">About</h2><table class="kv"><tbody>${kv.map(r=>`<tr><td>${esc(r[0])}</td><td>${r[1]}</td></tr>`).join("")}</tbody></table></div>
 <div class="card"><h2 style="margin-top:0">Placements</h2><p class="small muted" style="margin-top:0">Each home this child has lived in with Benevolent House.</p>
 <ul class="ff-list">${ch.pls.map(x=>`<li class="ff-row"><span><a href="#" data-fam="${esc(x.home_label)}"><b>${esc(x.home_label)}</b></a><br><span class="small muted">${esc(dShort(x.placement_date))} to ${x.discharge_date?esc(dShort(x.discharge_date)):"now"}${x.discharge_reason?", "+esc(x.discharge_reason):""}</span></span><button class="btn ghost sm noprint" data-opl="${x.id}">Open placement</button></li>`).join("")}</ul></div></div>
 ${docs.length?`<div class="card"><h2 style="margin-top:0">Paperwork in the portal</h2><p class="small muted" style="margin-top:0">Documents the portal opened for this child. Approved ones are also filed in the Child File below.</p><ul class="ff-list">${docs.map(w=>{const s=PWST[w.status]||[w.status,"none"];return`<li class="ff-row"><span><a href="#" data-pw="${w.id}"><b>${esc(KIND[w.kind]||w.kind)}</b></a><br><span class="small muted">${esc(dShort(w.event_date))}, ${esc(w.home_label)}</span></span><span class="pill ${s[1]}">${esc(s[0])}</span></li>`}).join("")}</ul></div>`:""}`}
 ${p?'<div id="cpaper"></div>':""}${fileCard}`;
 wireNav();$("#cback").onclick=e=>{e.preventDefault();draw()};wireFam();wireFiles(uid);wirePicker("child",ch.twin?ch.key:ch.name,uid,()=>{ch.folder=childFolder(ch);openChild(key)});
 if(p&&window.childPaper)window.childPaper($("#cpaper"),p.id,ids);
 document.querySelectorAll("[data-opl]").forEach(b=>b.onclick=()=>window.openPlacement(+b.dataset.opl));
 document.querySelectorAll("[data-pw]").forEach(a=>a.onclick=e=>{e.preventDefault();window.renderPaperwork(+a.dataset.pw)})}

/* ---------- Family File, shown on each family's page ---------- */
window.familyFile=async function(x,box){if(!box||!area("families"))return;box.innerHTML=css+`<div class="card ff"><h2>Family File</h2><p class="muted">Loading…</p></div>`;
 try{await loadBase()}catch(e){box.innerHTML=`<div class="card ff"><h2 style="margin-top:0">Family File</h2><p class="small" style="color:var(--red)">Could not load (${esc(e.message||e)}).</p></div>`;return}
 const f=homeFolder(x);const uid="h"+Date.now();const docs=PW.filter(w=>w.home_label===x.home&&["closing","transfer","addendum"].includes(w.kind)).sort((a,b)=>String(b.event_date).localeCompare(String(a.event_date)));
 let files=[],ferr="";if(f&&!f.ambiguous){try{files=(await itemsFor(f.id)).filter(z=>!z.is_folder)}catch(e){ferr=e.message||String(e)}}
 box.innerHTML=css+`<div class="card ff"><div class="ff-head"><div><h2>Family File</h2><p class="note">${synced()}${howto}</p></div>${f&&!f.ambiguous?`<a class="btn ghost sm noprint" href="${folderUrl(f.id)}" target="_blank" rel="noopener" title="${DRIVETIP}" style="text-decoration:none">Open the Drive folder</a>`:""}</div>
 ${docs.length?`<h3 style="margin:14px 0 4px;font-size:1rem">Paperwork in the portal</h3><ul class="ff-list">${docs.map(w=>{const s=PWST[w.status]||[w.status,"none"];return`<li class="ff-row"><span><a href="#" data-pw="${w.id}"><b>${esc(KIND[w.kind]||w.kind)}</b></a> <span class="small muted">${esc(dShort(w.event_date))}</span></span><span class="pill ${s[1]}">${esc(s[0])}</span></li>`}).join("")}</ul>`:""}
 ${ferr?`<p class="small" style="color:var(--red)">The document list could not load (${esc(ferr)}).</p>`:f&&!f.ambiguous?`${f.top_title?`<p style="margin:10px 0 0">Drive folder: <b>${esc(f.top_title)}</b>${f.confirmed?"":` <span class="noprint"><button class="btn ghost sm" id="ffok${uid}">Yes, this is the right folder</button> <a href="#" id="ffchg${uid}">Choose a different folder</a></span>`}</p>`:""}<div id="ffpw${uid}" hidden>${pickerHtml("home",x.home,HOME_ROOTS,null,uid+"b")}</div>${fileHtml("home",files,f,uid,homeStrip(f.top_title))}`
  :f&&f.ambiguous?pickerHtml("home",x.home,HOME_ROOTS,f.ambiguous,uid):`<p style="margin:10px 0 0">We could not find this family's Drive folder. Choose it below. You only do this once.</p>${pickerHtml("home",x.home,HOME_ROOTS,null,uid)}`}</div>`;
 wireFiles(uid);const again=()=>window.familyFile(x,box);wirePicker("home",x.home,uid,again);wirePicker("home",x.home,uid+"b",again);
 const ok=$("#ffok"+uid);if(ok)ok.onclick=async()=>{ok.disabled=true;const{error}=await c().from("drive_links").upsert({kind:"home",subject:x.home,top_id:f.id,set_at:new Date().toISOString()},{onConflict:"kind,subject"});if(error){ok.disabled=false;toast(error.message);return}const l=await c().from("drive_links").select("*");LINKS=l.data||LINKS;toast("Saved");again()};
 const chg=$("#ffchg"+uid);if(chg)chg.onclick=e=>{e.preventDefault();$("#ffpw"+uid).hidden=false;chg.remove()};
 box.querySelectorAll("[data-pw]").forEach(a=>a.onclick=e=>{e.preventDefault();window.renderPaperwork(+a.dataset.pw)})};
})();
