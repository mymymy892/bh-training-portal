/* Staff Dashboard: Placements (preview). Live snapshot of homes and children with the math done (time licensed,
   time in placement, age, region), the New placement form, each child's first-30-days status, the referral log
   (sent date, entered date and who, completed date), and the two placement emails. */
(function(){
let FILT={q:"",cm:"",sscc:"",region:"",age:"",flag:"",sort:"home"};let PTILE="";let IINV=[],PLS=[],ITEMS=[],REFS=[],INVS=[],RECS=[],RECLOG=[],openPl=null,mode="list",editing=null;
const MAILFN="https://vlnkonohruekslfoazzx.supabase.co/functions/v1/placement-mail";
/* everyone on staff can be a case manager, so a new hire shows up here once added to the portal */
const CMS0=["Haddie Mashburn","Tanya Orr","Christopher Orr"];const cmList=cur=>[...new Set(CMS0.concat((typeof APPROVED==="undefined"?[]:APPROVED).filter(a=>a.active&&!a.alias_of&&a.access==="staff"&&a.full_name&&(a.permissions||[]).includes("manage_families")&&!/mashburn/i.test(a.full_name)).map(a=>a.full_name),cur?[cur]:[]))];
const SSCCS=["TFCN","OCOK","EMPOWER","DFPS","Texans Together","Other"];
const REFK={cans:"CANS assessment",psych_eval:"Psychological evaluation",psychiatric:"Psychiatric evaluation",therapy:"Therapy",eci:"ECI",thsteps_medical:"Texas Health Steps medical appointment",thsteps_dental:"Texas Health Steps dental appointment",other:"Other"};
/* DFPS regions by county (Region 3 split by SSCC catchment: 3W west, 3E east) */
const R3W=["tarrant","parker","johnson","erath","hood","palo pinto","somervell"],R3E=["collin","cooke","dallas","denton","ellis","fannin","grayson","hunt","kaufman","navarro","rockwall","wise"];
const R={harris:"6A",fort_bend:"6B",montgomery:"6B",galveston:"6B",brazoria:"6B",mclennan:"7",bell:"7",travis:"7",williamson:"7",bexar:"8",el_paso:"10",lubbock:"1",smith:"4",tom_green:"9",taylor:"2",nueces:"11"};
const region=c=>{const k=String(c||"").trim().toLowerCase();if(!k)return"";if(R3W.includes(k))return"3W";if(R3E.includes(k))return"3E";return R[k.replace(/ /g,"_")]||""};
const D=s=>s?new Date(String(s).slice(0,10)+"T12:00"):null;
const dshort=d=>d?D(d).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const dtime=d=>d?new Date(d).toLocaleString("en-US",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}):"";
const daysBetween=(a,b)=>Math.round((D(b)-D(a))/864e5);
function span(from,to){const a=D(from),b=to?D(to):new Date();if(!a)return"";let m=(b.getFullYear()-a.getFullYear())*12+b.getMonth()-a.getMonth();let d=b.getDate()-a.getDate();if(d<0){m--;const pm=new Date(b.getFullYear(),b.getMonth(),0).getDate();d+=pm}
 const y=Math.floor(m/12);m%=12;const parts=[];if(y)parts.push(y+" yr");if(m)parts.push(m+" mo");if(!y)parts.push(d+" d");return parts.join(" ")||"0 d"}
function ageTxt(dob){if(!dob)return"";const b=D(dob),n=new Date();let m=(n.getFullYear()-b.getFullYear())*12+n.getMonth()-b.getMonth();if(n.getDate()<b.getDate())m--;return m<24?m+" mo":Math.floor(m/12)+" yr"}
const APP=()=>typeof APPROVED!=="undefined"?APPROVED:[];
/* Dec 25, 2026: the database returns at most 1,000 rows at a time, so children's records are read page by page */
async function allRecs(c){const out=[];for(let i=0;;i+=1000){const r=await c.from("placement_records").select("*").order("placement_id").order("rec_key").range(i,i+999);if(r.error)return r;out.push(...r.data);if(r.data.length<1000)return{data:out,error:null}}}
/* Dec 21, 2026 (Ms. Orr): contracted providers (for example a therapist who takes trainings here) are not homes */
const homesActive=()=>[...new Set(APP().filter(a=>a.access==="caregiver"&&a.active&&a.home_label&&!a.alias_of&&a.caregiver_type!=="Contracted Provider"&&(a.standing||"Active")==="Active").map(a=>a.home_label))];
/* homes a child can be placed in: verified homes in Active standing (a home being edited stays in the list) */
const allHomes=()=>[...new Set(APP().filter(a=>a.access==="caregiver"&&a.active&&a.home_label&&!a.alias_of&&(a.standing||"Active")==="Active"&&a.caregiver_type!=="Contracted Provider").map(a=>a.home_label).concat(editing&&editing.home_label?[editing.home_label]:[]))].sort();
/* staff-only "No new placements" marker, loaded by the dashboard */
const holdFor=h=>window.placementHold?window.placementHold(h):null;
const homeInfo=h=>{const r=APP().filter(a=>a.home_label===h);const iv=r.map(a=>a.initial_verified).filter(Boolean).sort()[0];return{verified:iv,standing:(r[0]||{}).standing}};
const itemsOf=id=>{const m={};ITEMS.filter(i=>i.placement_id===id).forEach(i=>m[i.item]=i);return m};
const nameOf=id=>{const p=(typeof PEOPLE!=="undefined"?PEOPLE:[]).find(x=>x.id===id);return p?p.full_name:"staff"};

/* Home profile: every child ever placed in this home, newest first, with the math done. */
window.placementsAt=id=>{openPl=id;mode="list";editing=null;return window.renderPlacements()};
window.openPlacement=function(id){openPl=id;mode="list";renderPlacements()};
window.homePlacements=async function(label,box){
 if(!box)return;box.innerHTML=`<div class="card"><h2 style="margin-top:0">Placement history</h2><p class="muted">Loading…</p></div>`;
 const{data,error}=await BHC.client().from("placements").select("id,child_name,child_dob,placement_date,discharge_date,discharge_reason,sscc,service_level,source").eq("home_label",label).order("placement_date",{ascending:false}).range(0,999);
 if(error){box.innerHTML=`<div class="card"><h2 style="margin-top:0">Placement history</h2><p>Could not load: ${esc(error.message)}</p></div>`;return}
 const L=data||[];const cur=L.filter(p=>!p.discharge_date),past=L.filter(p=>p.discharge_date);
 const stay=p=>daysBetween(p.placement_date,p.discharge_date||new Date().toISOString());
 const avg=past.length?Math.round(past.reduce((a,p)=>a+stay(p),0)/past.length):null;
 const short=past.filter(p=>stay(p)<30).length;
 const ageAt=(dob,on)=>{if(!dob)return"";const b=D(dob),o=D(on);let m=(o.getFullYear()-b.getFullYear())*12+o.getMonth()-b.getMonth();if(o.getDate()<b.getDate())m--;return m<24?m+" mo":Math.floor(m/12)+" yr"};
 box.innerHTML=`<div class="card"><h2 style="margin-top:0">Placement history</h2>
 <p style="margin:0 0 8px"><b>${L.length}</b> ${L.length===1?"child":"children"} placed here in all · <b>${cur.length}</b> here now${avg!==null?` · average stay for children who have left: <b>${avg} days</b> (about ${(avg/30.4).toFixed(1)} months)`:""}${past.length?` · ${short} left within 30 days`:""}</p>
 ${L.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Child</th><th>Age when placed</th><th>Placed</th><th>Left</th><th>Length of stay</th><th>SSCC and level</th></tr></thead><tbody>${L.map(p=>`<tr><td data-l="Child">${p.discharge_date?esc(p.child_name):`<button class="kid" data-hpl="${p.id}" style="background:none;border:0;padding:0;font:inherit;cursor:pointer;color:var(--green-dk,#226040);text-decoration:underline">${esc(p.child_name)}</button>`}${p.discharge_date?"":` <span class="pill ok">Here now</span>`}${window.openChildFile?`<br><a href="#" class="small noprint" data-cfile="${esc(p.child_name)}" data-cdob="${esc(p.child_dob||"")}">Child File</a>`:""}</td>
  <td data-l="Age when placed">${esc(ageAt(p.child_dob,p.placement_date))}</td><td data-l="Placed">${esc(dshort(p.placement_date))}</td><td data-l="Left">${p.discharge_date?esc(dshort(p.discharge_date)):""}${p.discharge_reason?`<br><span class="small muted">${esc(p.discharge_reason)}</span>`:""}</td>
  <td data-l="Length of stay">${stay(p)} days <span class="small muted">(${esc(span(p.placement_date,p.discharge_date))})</span></td><td data-l="SSCC and level" class="small">${esc([p.sscc,p.service_level].filter(Boolean).join(" · "))}</td></tr>`).join("")}</tbody></table></div>`:`<p class="muted" style="margin:0">No placements on file for this home.</p>`}
 <p class="small muted" style="margin:8px 0 0">History before December 2026 comes from the Foster Child Census and Foster Child Discharges tabs of the Benevolent House Trackers. Select a child who is here now to open their placement page.</p></div>`;
 box.querySelectorAll("[data-hpl]").forEach(b=>b.onclick=()=>window.openPlacement(+b.dataset.hpl));
 box.querySelectorAll("[data-cfile]").forEach(a=>a.onclick=e=>{e.preventDefault();window.openChildFile(a.dataset.cfile,a.dataset.cdob)});
};
window.renderPlacements=async function(){
 $("#view").innerHTML=nav("placements")+`<div class="card">Loading…</div>`;wireNav();
 const c=BHC.client();
 if(!APP().length){try{await loadApproved()}catch(e){}}
 const[a,b,r,iv,rc]=await Promise.all([c.from("placements").select("*").order("placement_date",{ascending:false}).range(0,4999),c.from("placement_items").select("*"),c.from("placement_referrals").select("*").order("sent_on"),c.from("placement_inventories").select("*"),allRecs(c)]);
 try{const q=await c.from("isp_invites").select("id,placement_id,cycle,meeting_at,zoom,recipients,subject,html,sent_to,sent_at,sent_by_name").order("sent_at",{ascending:false}).range(0,4999);IINV=q.error?[]:(q.data||[])}catch(e){IINV=[]}
 if(a.error){$("#view").innerHTML=nav("placements")+`<div class="card">Could not load: ${esc(a.error.message)}</div>`;wireNav();return}
 PLS=a.data||[];ITEMS=b.data||[];REFS=r.data||[];INVS=iv.data||[];RECS=(rc&&rc.data)||[];draw()};
const invsOf=id=>INVS.filter(i=>i.placement_id===id);
const admDone=p=>(itemsOf(p.id).inventory||{}).done_at||null;
const invSch=p=>window.INV_SCHEDULE?window.INV_SCHEDULE(p,invsOf(p.id),null,{admissionDone:admDone(p)}):[];
const invLate=p=>invSch(p).filter(x=>x.state==="late").length;
const invToReview=p=>invsOf(p.id).filter(i=>i.source!=="paper"&&!i.reviewed_at).length;
const eod=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate(),23,59,59);
const dlocal=t=>t?new Date(t).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";

function status30(p){
 const it=window.PL_ITEMS(p),done=itemsOf(p.id),now=new Date();
 const age=(now-D(p.placement_date))/864e5;const old=age>75||(p.source==="tracker"&&age>30);
 const fam=it.filter(i=>!i.noDue&&!i.optional&&!i.later);
 const late=fam.filter(i=>!done[i.key]?.done_at&&i.due&&eod(i.due)<now).length,left=fam.filter(i=>!done[i.key]?.done_at).length;
 return{late,left,total:fam.length,old}}
const needsAction=p=>{if(p.discharge_date)return false;const s=status30(p);return invLate(p)>0||invToReview(p)>0||recLate(p)>0||recMissing(p)>0||spLate(p)>0||(s.late>0&&!s.old)||(!s.old&&(!p.welcome_sent_at||!p.records_sent_at)&&p.source==="portal")};

/* Dec 21, 2026 (Ms. Orr): every tile at the top opens the list behind its number, and Need action says what each child needs */
const whyAction=p=>{const s=status30(p),w=[],n=(k,one,many)=>k===1?one:k+" "+many;
 if(invLate(p))w.push(n(invLate(p),"Inventory past due","inventories past due"));if(invToReview(p))w.push(n(invToReview(p),"Inventory to review","inventories to review"));
 if(recLate(p))w.push(n(recLate(p),"Checkup past due","checkups past due"));if(recMissing(p))w.push(n(recMissing(p),"CPS document missing","CPS documents missing"));
 if(spLate(p))w.push("Service plan meeting past due");if(s.late>0&&!s.old)w.push(n(s.late,"First 30 days item past due","first 30 days items past due"));
 if(!s.old&&p.source==="portal"){if(!p.welcome_sent_at)w.push("Family welcome email not sent");if(!p.records_sent_at)w.push("Caseworker records email not sent")}return w};
function census(){
 const open=PLS.filter(p=>!p.discharge_date),now=new Date(),m0=new Date(now.getFullYear(),now.getMonth(),1);
 const homesWith=new Set(open.map(p=>p.home_label)),act=homesActive();
 const tile=(k,n,l,sub,warn)=>`<button type="button" class="pt${warn?" warn":""}" data-ptile="${k}" aria-pressed="${PTILE===k}" style="${PTILE===k?"border-color:var(--brown);box-shadow:0 0 0 2px var(--brown) inset":""}"><div class="pn">${n}</div><div class="pl">${l}</div>${sub?`<div class="ps">${sub}</div>`:""}<div class="ps" style="margin-top:6px;color:var(--green-dk,#226040)">${PTILE===k?"Hide the list":"See the list"}</div></button>`;
 const na=open.filter(needsAction),placedM=PLS.filter(p=>D(p.placement_date)>=m0),disM=PLS.filter(p=>p.discharge_date&&D(p.discharge_date)>=m0);
 const kid=p=>`<button class="kid" data-pl="${p.id}"><b>${esc(p.child_name)}</b></button>`;
 const L=(title,rows,empty)=>`<div class="card" style="margin:-4px 0 16px"><h2 style="margin:0 0 8px;font-size:1.1rem">${title}</h2>${rows.length?`<div class="tscroll"><table class="hometable"><tbody>${rows.join("")}</tbody></table></div>`:`<p class="small muted" style="margin:0">${empty}</p>`}</div>`;
 const byDate=(f,dir)=>(a,b)=>(f(a)<f(b)?1:-1)*dir;
 let list="";
 if(PTILE==="homes")list=L("Active homes",act.slice().sort().map(h=>{const k=open.filter(p=>p.home_label===h);return `<tr><td><button class="kid" data-phome="${esc(h)}"><b>${esc(h)}</b></button></td><td class="small">${k.length?k.length+(k.length===1?" child":" children")+": "+k.map(p=>esc(p.child_name)).join(", "):'<span class="muted">Open, no children placed</span>'}</td></tr>`}),"No active homes.");
 else if(PTILE==="kids")list=L("Children placed",open.slice().sort(byDate(p=>p.placement_date,1)).map(p=>`<tr><td>${kid(p)}</td><td class="small">${esc(p.home_label)}</td><td class="small">Placed ${esc(dshort(p.placement_date))}${p.t3c?" · T3C":""}</td></tr>`),"No children are placed.");
 else if(PTILE==="placed")list=L("Placed this month",placedM.slice().sort(byDate(p=>p.placement_date,1)).map(p=>`<tr><td>${kid(p)}</td><td class="small">${esc(p.home_label)}</td><td class="small">Placed ${esc(dshort(p.placement_date))}${p.discharge_date?" · discharged "+esc(dshort(p.discharge_date)):""}</td></tr>`),"No children placed so far this month.");
 else if(PTILE==="dis")list=L("Discharged this month",disM.slice().sort(byDate(p=>p.discharge_date,1)).map(p=>`<tr><td>${kid(p)}</td><td class="small">${esc(p.home_label)}</td><td class="small">Discharged ${esc(dshort(p.discharge_date))} · ${daysBetween(p.placement_date,p.discharge_date)} days in placement</td></tr>`),"No discharges so far this month.");
 else if(PTILE==="action")list=L("Need action",na.slice().sort((a,b)=>String(a.home_label).localeCompare(String(b.home_label))).map(p=>`<tr><td>${kid(p)}<div class="small muted">${esc(p.home_label)}${p.case_manager?" · "+esc(p.case_manager):""}</div></td><td class="small">${whyAction(p).map(x=>`<div>${esc(x)}</div>`).join("")}</td></tr>`),"Nothing is slipping.");
 return `<div class="ptiles">${tile("homes",act.length,"Active homes",`${act.filter(h=>homesWith.has(h)).length} with children, ${act.filter(h=>!homesWith.has(h)).length} open`)}${tile("kids",open.length,"Children placed",`${open.filter(p=>p.t3c).length} served under T3C`)}${tile("placed",placedM.length,"Placed this month","")}${tile("dis",disM.length,"Discharged this month","")}${tile("action",na.length,"Need action",na.length?"past-due items, missing documents, inventories to review, or unsent emails":"nothing slipping",na.length>0)}</div>${list}`}

const CSS=`<style>.ptiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:10px 0 16px}.pt{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px;font:inherit;color:inherit;text-align:left;cursor:pointer}.pt:hover{border-color:var(--brown)}.pt.warn{border-left:4px solid var(--red)}.pn{font-size:2rem;font-weight:700;color:var(--brown-dk);line-height:1}.pl{font-weight:600;margin-top:4px}.ps{font-size:.85rem;color:var(--muted)}.kid{background:none;border:0;padding:0;font:inherit;cursor:pointer;color:inherit;text-align:left}.kid:hover b,.kid:focus-visible b{text-decoration:underline}.pgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px 16px}.pgrid label{font-weight:600;font-size:.9rem;display:block;margin:0 0 3px}.pgrid label.chk2,label.chk2{display:flex;gap:8px;align-items:center;font-weight:400}.pgrid input,.pgrid select{width:100%}.chk2 input{width:auto!important}.req{color:var(--red);font-weight:400}.homeh{background:var(--sand);font-weight:700}.homeh td{padding-top:10px!important}</style>`;

function draw(){
 if(mode==="form")return drawForm();
 if(!openPl)DN.at("placements",null,"Placements");
 const allOpen=PLS.filter(p=>!p.discharge_date);
 const ageY=p=>{if(!p.child_dob)return null;const b=D(p.child_dob),n=new Date();let a=n.getFullYear()-b.getFullYear();if(n.getMonth()<b.getMonth()||(n.getMonth()===b.getMonth()&&n.getDate()<b.getDate()))a--;return a};
 const FLAGS={action:["Needs action",p=>needsAction(p)],docs:["CPS documents missing",p=>recMissing(p)>0],checkups:["Checkups past due",p=>recLate(p)>0],sp:["Service plan past due",p=>spLate(p)>0],inv:["Inventory past due or to review",p=>invLate(p)>0||invToReview(p)>0],email:["Placement emails not sent",p=>p.source==="portal"&&(!p.welcome_sent_at||!p.records_sent_at)],new30:["Placed in the last 30 days",p=>(new Date()-D(p.placement_date))/864e5<=30]};
 const AGES={"0-2":[0,2],"3-5":[3,5],"6-12":[6,12],"13-17":[13,17],"18+":[18,99]};
 const q=FILT.q.trim().toLowerCase();
 const open=allOpen.filter(p=>(!q||(p.child_name+" "+p.home_label).toLowerCase().includes(q))&&(!FILT.cm||(p.case_manager||"Not set")===FILT.cm)&&(!FILT.sscc||(p.sscc||"Not set")===FILT.sscc)&&(!FILT.region||(region(p.county)||"?")===FILT.region)&&(!FILT.age||(()=>{const a=ageY(p),r=AGES[FILT.age];return a!==null&&a>=r[0]&&a<=r[1]})())&&(!FILT.flag||FLAGS[FILT.flag][1](p)));
 const uniq=f=>[...new Set(allOpen.map(f))].sort();
 const sel=(id,label,cur,opts)=>`<div><label for="${id}" class="small" style="display:block;font-weight:600">${label}</label><select id="${id}"><option value="">All</option>${opts.map(o=>Array.isArray(o)?`<option value="${esc(o[0])}" ${cur===o[0]?"selected":""}>${esc(o[1])}</option>`:`<option ${cur===o?"selected":""}>${esc(o)}</option>`).join("")}</select></div>`;
 const filtBar=`<div class="card noprint" style="display:flex;flex-wrap:wrap;gap:10px 14px;align-items:flex-end;padding:12px 16px">
  <div style="flex:1;min-width:180px"><label for="fq" class="small" style="display:block;font-weight:600">Search child or home</label><input id="fq" value="${esc(FILT.q)}" placeholder="Type a name" style="width:100%"></div>
  ${sel("fflag","Show only",FILT.flag,Object.entries(FLAGS).map(([k,v])=>[k,v[0]]))}
  ${sel("fcm","Case manager",FILT.cm,uniq(p=>p.case_manager||"Not set"))}
  ${sel("fsscc","SSCC",FILT.sscc,uniq(p=>p.sscc||"Not set"))}
  ${sel("freg","Region",FILT.region,uniq(p=>region(p.county)||"?"))}
  ${sel("fage","Age",FILT.age,Object.keys(AGES).map(k=>[k,k+" years"]))}
  <div><label for="fsort" class="small" style="display:block;font-weight:600">Order</label><select id="fsort">${[["home","By home"],["newest","Newest placement first"],["longest","Longest in placement first"],["age","Youngest first"]].map(([k,l])=>`<option value="${k}" ${FILT.sort===k?"selected":""}>${l}</option>`).join("")}</select></div>
  ${Object.entries(FILT).some(([k,v])=>k!=="sort"&&v)?`<button class="btn ghost sm" id="fclear">Clear filters</button>`:""}
  <p class="small muted" style="margin:0;width:100%">Showing ${open.length} of ${allOpen.length} children.</p></div>`;
 const byHome={};open.forEach(p=>(byHome[p.home_label]=byHome[p.home_label]||[]).push(p));
 const withKids=Object.keys(byHome).sort((x,y)=>byHome[y].length-byHome[x].length||x.localeCompare(y));
 const openHomes=homesActive().filter(h=>!byHome[h]).sort();
 const row=p=>{const s=status30(p);const st=s.old?`<span class="muted">${p.source==="tracker"?"Before portal tracking":"Past 30 days"}</span>`:(s.late?`<span class="pill over">${s.late} past due</span> `:"")+(s.left?`<span class="pill due">${s.left} of ${s.total} open</span>`:`<span class="pill ok">Complete</span>`);
  const em=p.source==="portal"?(!p.welcome_sent_at?` <span class="pill over">Welcome not sent</span>`:"")+(!p.records_sent_at?` <span class="pill over">Records request not sent</span>`:""):"";
  const rm=recMissing(p),rl=recLate(p),sl=spLate(p);const il=invLate(p),ir=invToReview(p);const invp=(rm?` <span class="pill over">${rm} CPS document${rm>1?"s":""} missing</span>`:"")+(rl?` <span class="pill over">${rl} checkup${rl>1?"s":""} past due</span>`:"")+(sl?` <span class="pill over">Service plan past due</span>`:"")+(il?` <span class="pill over">${il} inventor${il>1?"ies":"y"} past due</span>`:"")+(ir?` <span class="pill due">${ir} inventor${ir>1?"ies":"y"} to review</span>`:"");
  return `<tr><td data-l="Child"><button class="kid" data-pl="${p.id}"><b>${esc(p.child_name)}</b></button><br><span class="small muted">${esc(ageTxt(p.child_dob))}${p.child_dob?" · born "+esc(dshort(p.child_dob)):""}</span></td>
  <td data-l="Placed">${esc(dshort(p.placement_date))}<br><span class="small muted">${daysBetween(p.placement_date,new Date().toISOString())} days (${esc(span(p.placement_date))})</span></td>
  <td data-l="Region">${esc(region(p.county)||"?")}<br><span class="small muted">${esc(p.county||"")}</span></td>
  <td data-l="SSCC and level">${esc(p.sscc||"")}<br><span class="small muted">${esc(p.service_level||"")}${p.t3c?" · T3C":""}</span></td>
  <td data-l="Case manager" class="small">${esc(p.case_manager||"")}</td>
  <td data-l="First 30 days" class="small">${st}${em}${invp}</td></tr>`};
 $("#view").innerHTML=nav("placements")+CSS+`<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap"><div><h1 style="margin-bottom:0">Placements <span class="pill due" style="vertical-align:middle">Preview</span></h1><p class="lead" style="margin-top:4px">Always current. The math is done for you, as of today.</p></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="plTest" title="Sends a sample family email and a sample caseworker email to your own inbox">Send me test emails</button><button class="btn" id="plNew">New placement</button></div></div>
 ${census()}
 ${filtBar}
 <div class="tscroll"><table class="hometable"><thead><tr><th>Child</th><th>Placed</th><th>Region</th><th>SSCC and level</th><th>Case manager</th><th>First 30 days</th></tr></thead><tbody>
 ${FILT.sort==="home"?withKids.map(h=>{const hi=homeInfo(h);return `<tr class="homeh"><td colspan="6">${esc(h)} <span class="small muted" style="font-weight:400">· ${byHome[h].length} ${byHome[h].length===1?"child":"children"}${hi.verified?" · licensed "+esc(dshort(hi.verified))+" ("+esc(span(hi.verified))+")":" · licensed date not on file"}</span></td></tr>`+byHome[h].sort((a,b)=>a.placement_date<b.placement_date?1:-1).map(row).join("")}).join(""):open.slice().sort(FILT.sort==="newest"?(a,b)=>a.placement_date<b.placement_date?1:-1:FILT.sort==="longest"?(a,b)=>a.placement_date>b.placement_date?1:-1:(a,b)=>(b.child_dob||"")<(a.child_dob||"")?-1:1).map(p=>row(p).replace('<br><span class="small muted">',`<br><span class="small muted">${esc(p.home_label)} · `)).join("")}${open.length?"":`<tr><td colspan="6" class="muted">No children match these filters.</td></tr>`}
 </tbody></table></div>
 <h2>Open homes (no children placed)</h2>
 <div class="card small">${openHomes.length?openHomes.map(h=>{const hi=homeInfo(h);return `<div style="padding:4px 0"><b>${esc(h)}</b> ${window.holdPill?window.holdPill(h):""}<span class="muted">${hi.verified?"licensed "+esc(dshort(hi.verified))+" ("+esc(span(hi.verified))+")":"licensed date not on file"}</span></div>`}).join(""):"Every active home has a child placed."}</div>
 <p class="small muted">Recently discharged: ${PLS.filter(p=>p.discharge_date).sort((a,b)=>a.discharge_date<b.discharge_date?1:-1).slice(0,5).map(p=>esc(p.child_name)+" ("+esc(dshort(p.discharge_date))+", "+daysBetween(p.placement_date,p.discharge_date)+" days in placement)").join("; ")||"none yet"}</p>
 <div id="plDetail"></div>`;
 wireNav();
 $("#plTest").onclick=async()=>{const b=$("#plTest");b.disabled=true;const out=[];try{const ses=await BHC.session();for(const kind of ["welcome","records"]){const r=await fetch(MAILFN,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({test:true,kind})});const j=await r.json();out.push((kind==="welcome"?"Family email":"Caseworker email")+(j.sent?" sent to "+j.to:" not sent: "+(j.error||"unknown")))}}catch(e){out.push("Not sent")}b.disabled=false;toast(out.join(". "))};
 $("#plNew").onclick=()=>{editing=null;mode="form";draw()};
 document.querySelectorAll("[data-pl]").forEach(b=>b.onclick=()=>{openPl=+b.dataset.pl;detail()});
 document.querySelectorAll("[data-ptile]").forEach(b=>b.onclick=()=>{PTILE=PTILE===b.dataset.ptile?"":b.dataset.ptile;openPl=null;draw()});
 document.querySelectorAll("[data-phome]").forEach(b=>b.onclick=()=>{PTILE="";FILT.q=b.dataset.phome;openPl=null;draw();const el=document.getElementById("plDetail");el&&el.scrollIntoView&&document.getElementById("fq")&&document.getElementById("fq").scrollIntoView({block:"center"})});
 const setF=(k,v)=>{FILT[k]=v;openPl=null;draw();const el=document.getElementById({q:"fq",cm:"fcm",sscc:"fsscc",region:"freg",age:"fage",flag:"fflag",sort:"fsort"}[k]);if(el){el.focus();if(k==="q")el.setSelectionRange(el.value.length,el.value.length)}};
 let qT;$("#fq").oninput=e=>{clearTimeout(qT);const v=e.target.value;qT=setTimeout(()=>setF("q",v),250)};
 [["fflag","flag"],["fcm","cm"],["fsscc","sscc"],["freg","region"],["fage","age"],["fsort","sort"]].forEach(([id,k])=>$("#"+id).onchange=e=>setF(k,e.target.value));
 $("#fclear")&&($("#fclear").onclick=()=>{FILT={q:"",cm:"",sscc:"",region:"",age:"",flag:"",sort:FILT.sort};draw()});
 if(openPl)detail()}

function refRows(p){
 const refs=REFS.filter(r=>r.placement_id===p.id);
 if(!refs.length)return `<p class="small muted">No referrals logged yet.</p>`;
 return `<table class="hometable"><thead><tr><th>Referral</th><th>Sent</th><th>Entered in the portal</th><th>Completed</th></tr></thead><tbody>${refs.map(r=>{
  const dayN=daysBetween(p.placement_date,r.sent_on),lag=Math.round((new Date(r.entered_at)-D(r.sent_on))/864e5);
  return `<tr><td>${esc(r.kind==="other"?(r.other_label||"Other"):REFK[r.kind])}${r.sent_to?`<br><span class="small muted">to ${esc(r.sent_to)}</span>`:""}${r.note?`<br><span class="small">${esc(r.note)}</span>`:""}</td>
  <td>${esc(dshort(r.sent_on))}<br><span class="small muted">day ${dayN} of placement</span></td>
  <td class="small">${esc(dtime(r.entered_at))} by ${esc(nameOf(r.entered_by))}${lag>2?`<br><span class="pill due">entered ${lag} days after the sent date</span>`:""}</td>
  <td>${r.completed_on?`${esc(dshort(r.completed_on))}<br><span class="small muted">${daysBetween(r.sent_on,r.completed_on)} days after referral</span>`:`<span class="pill due">Waiting</span> <button class="btn ghost sm" data-refdone="${r.id}">Mark completed</button>`}</td></tr>`}).join("")}</tbody></table>`}

function detail(){
 const p=PLS.find(x=>x.id===openPl);if(!p)return;DN.at("placement",p.id,p.child_name);
 const it=window.PL_ITEMS(p),done=itemsOf(p.id),now=new Date();
 const box=$("#plDetail");const hi=homeInfo(p.home_label);
 box.innerHTML=`<div class="card" id="plCard"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 style="margin:0">${esc(p.child_name)}</h2><span><button class="btn ghost sm" id="plEdit">Edit</button> ${p.discharge_date?"":`<button class="btn ghost sm" id="plDis">Discharge</button>`} <button class="btn ghost sm" id="plClose">Close</button></span></div>
 <table class="hometable"><tbody>
 <tr><td>Home</td><td>${esc(p.home_label)}${hi.verified?` · licensed ${esc(dshort(hi.verified))} (${esc(span(hi.verified))})`:""}</td></tr>
 <tr><td>Child</td><td>${esc(ageTxt(p.child_dob))} old · born ${esc(dshort(p.child_dob))}${p.dfps_id?" · Person ID "+esc(p.dfps_id):""}</td></tr>
 <tr><td>Placement</td><td>${esc(dshort(p.placement_date))} · ${daysBetween(p.placement_date,p.discharge_date||new Date().toISOString())} days (${esc(span(p.placement_date,p.discharge_date))})${p.discharge_date?" · discharged "+esc(dshort(p.discharge_date)):""}${p.new_to_care?"<br>Emergency removal, came into care "+esc(dshort(p.removal_date)):"<br>Subsequent placement"}</td></tr>
 <tr><td>Region, SSCC, level</td><td>${esc(region(p.county)||"?")} (${esc(p.county||"county not set")}) · ${esc(p.sscc||"")} ${esc(p.service_level||"")}${p.t3c?" · T3C":""}</td></tr>
 <tr><td>Case manager</td><td>${esc(p.case_manager||"not set")}</td></tr>
 <tr><td>Caseworker</td><td>${esc(p.cw_name||"not set")}${p.cw_phone?" · "+esc(p.cw_phone):""}${p.cw_email?" · "+esc(p.cw_email):""}${p.cw_sup_name?"<br>Supervisor: "+esc(p.cw_sup_name)+(p.cw_sup_email?" · "+esc(p.cw_sup_email):""):""}</td></tr>
 </tbody></table>
 <h3>Emails</h3>
 <table class="hometable"><tbody>
 <tr><td>Welcome to the family</td><td>${p.welcome_sent_at?`Sent ${esc(dtime(p.welcome_sent_at))} to ${esc(p.welcome_sent_to)}`:p.welcome_error?`<span class="pill over">Not sent</span> ${esc(p.welcome_error)}`:`<span class="pill due">Not sent</span>`} ${p.discharge_date?"":`<button class="btn ghost sm" data-mail="welcome">${p.welcome_sent_at?"Send again":"Send now"}</button>`}</td></tr>
 <tr><td>Records request to the caseworker<br><span class="small muted">Not the meeting invitation. That one is under Service plans, below.</span></td><td>${p.records_sent_at?`Sent ${esc(dtime(p.records_sent_at))} to ${esc(p.records_sent_to)}`:p.records_error?`<span class="pill over">Not sent</span> ${esc(p.records_error)}`:`<span class="pill due">Not sent</span>`} ${p.discharge_date?"":`<button class="btn ghost sm" data-mail="records">${p.records_sent_at?"Send again":"Send now"}</button>`}</td></tr>
 </tbody></table>
 <h3>Service plans</h3>${window.renderPlans&&area("paperwork")?`<p style="margin:0 0 10px"><button class="btn ghost sm" id="plToSp">Open Service Plans to write or send a plan</button></p>`:""}
 ${spSection(p)}
 <h3>CPS and Benevolent House placement documents</h3>
 ${recSection(p,"docs")}
 <h3>Health records</h3>
 ${recSection(p,"health")}
 <h3>Referrals</h3>
 ${refRows(p)}
 ${p.discharge_date?"":`<details style="margin-top:8px"><summary class="btn ghost sm" style="display:inline-flex">Log a referral</summary><div class="pgrid" style="margin-top:10px">
  <div><label for="r_k">Type</label><select id="r_k">${Object.entries(REFK).map(([k,t])=>`<option value="${k}">${esc(t)}</option>`).join("")}</select></div>
  <div><label for="r_o">If other, what</label><input id="r_o"></div>
  <div><label for="r_s">Date sent <span class="req">(required)</span></label><input id="r_s" type="date" value="${new Date().toLocaleDateString("en-CA")}"></div>
  <div><label for="r_t">Sent to (provider or person)</label><input id="r_t"></div>
  <div><label for="r_n">Note</label><input id="r_n"></div></div>
  <p class="small muted">The portal records the date and time you enter this and your name, next to the date sent.</p>
  <button class="btn sm" id="r_save">Save referral</button></details>`}
 <h3>Belongings inventory</h3>
 ${invSection(p)}
 <h3>First 30 days</h3>
 <table class="hometable"><thead><tr><th>Item</th><th>Due</th><th>Status</th></tr></thead><tbody>
 ${it.map(i=>{const d=done[i.key];const isDone=!!(d&&d.done_at);const pre=p.source==="tracker"&&(now-D(p.placement_date))/864e5>30;const late=!isDone&&!pre&&i.due&&eod(i.due)<now&&!i.noDue&&!i.optional;
  return `<tr><td>${esc(i.staffLabel||i.label)}${i.optional?' <span class="small muted">(if needed)</span>':""}${window.NT?NT.slot("child",p.id,"item:"+i.key,(i.staffLabel||i.label)+", "+p.child_name,p.home_label):""}</td><td>${i.noDue?"":i.timed?esc(dtime(i.due)):esc(window.PL_FMT(i.due))}${i.later?'<br><span class="small muted">coming up later</span>':""}</td><td>${isDone?`<span class="pill ok">Done ${esc(dshort(d.done_at))}</span>`:late?`<span class="pill over">Past due</span>`:pre?`<span class="pill ok">Before portal tracking</span>`:`<span class="pill due">Open</span>`}${d&&d.note?`<br><span class="small" style="white-space:pre-line">${esc(d.note)}</span>`:""}${d&&d.file_path?` <button class="btn ghost sm" data-file="${esc(d.file_path)}">Open file</button>`:""} <button class="btn ghost sm" data-tog="${i.key}|${isDone?0:1}">${isDone?"Undo":"Mark done"}</button></td></tr>`}).join("")}
 </tbody></table></div>`;
 if(window.NT)NT.fill(box);$("#plCard").scrollIntoView({block:"start"});
 $("#plClose").onclick=()=>{openPl=null;box.innerHTML="";DN.at("placements",null,"Placements")};
 $("#plEdit").onclick=()=>{editing=p;mode="form";draw()};
 $("#plDis")&&($("#plDis").onclick=async()=>{if(!invsOf(p.id).some(i=>i.kind==="discharge")&&!confirm("There is no discharge inventory yet. The contract requires one to go with the CPS caseworker at discharge. If you record the discharge now, the family can still complete it in the portal for 7 days. Record the discharge?"))return;const d=prompt("Discharge date (MM/DD/YYYY):",new Date().toLocaleDateString("en-US"));if(!d)return;const m=d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(!m){toast("Use MM/DD/YYYY");return}const r=prompt("Reason (optional):","")||"";
  const{error}=await BHC.client().rpc("pl_discharge",{p_id:p.id,p_date:`${m[3]}-${m[1].padStart(2,"0")}-${m[2].padStart(2,"0")}`,p_reason:r});if(error){toast(error.message);return}toast("Discharge saved. Next: the discharge summary.");openPl=null;if(window.paperworkFor&&await window.paperworkFor({kind:"discharge",placement:p.id}))return;renderPlacements()});
 wireInv(p);
 document.querySelectorAll("[data-rec]").forEach(b=>b.onclick=()=>recForm(p,b.dataset.rec));
 document.querySelectorAll("[data-sp]").forEach(b=>b.onclick=()=>spForm(p,+b.dataset.sp));
 $("#plToSp")&&($("#plToSp").onclick=()=>window.renderPlans());
 document.querySelectorAll("[data-ispinv]").forEach(b=>b.onclick=()=>ispInvForm(p,+b.dataset.ispinv));
 document.querySelectorAll("[data-ispprint]").forEach(b=>b.onclick=()=>ispPrint(p,+b.dataset.ispprint));
 document.querySelectorAll("[data-mail]").forEach(b=>b.onclick=()=>sendMail(p,b.dataset.mail));
 document.querySelectorAll("[data-tog]").forEach(b=>b.onclick=async()=>{const[k,on]=b.dataset.tog.split("|");const{error}=await BHC.client().rpc("pl_item",{p_id:p.id,p_item:k,p_file:null,p_note:null,p_done:on==="1"});if(error){toast(error.message);return}renderPlacements()});
 document.querySelectorAll("[data-file]").forEach(b=>b.onclick=async()=>{const w=window.open("","_blank");const{data,error}=await BHC.client().storage.from("certificates").createSignedUrl(b.dataset.file,300);if(error||!data){if(w)w.close();toast("Could not open the file");return}w.location=data.signedUrl});
 document.querySelectorAll("[data-refdone]").forEach(b=>b.onclick=async()=>{const d=prompt("Date completed (MM/DD/YYYY):",new Date().toLocaleDateString("en-US"));if(!d)return;const m=d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(!m){toast("Use MM/DD/YYYY");return}
  const{error}=await BHC.client().rpc("pl_ref_done",{p_id:+b.dataset.refdone,p_done:`${m[3]}-${m[1].padStart(2,"0")}-${m[2].padStart(2,"0")}`});if(error){toast(error.message);return}toast("Saved");renderPlacements()});
 $("#r_save")&&($("#r_save").onclick=async()=>{const{error}=await BHC.client().rpc("pl_ref_add",{p_placement:p.id,p_kind:$("#r_k").value,p_other:$("#r_o").value,p_sent:$("#r_s").value||null,p_to:$("#r_t").value,p_note:$("#r_n").value});if(error){toast(error.message);return}toast("Referral saved");renderPlacements()});
}

/* CPS placement documents and health records (replaces the Medical Audit Tracker tab). kind: date = a date it happened or arrived;
   due = a due date (flag when past); text = a short answer such as Yes or Requested. */
const RECDEF=[
 {g:"docs",k:"cps_summary",l:"CPS Placement Summary (Form 2279)",kind:"date"},
 {g:"docs",k:"cps_auth",l:"CPS Placement Authorization (Form 2085)",kind:"date"},
 {g:"docs",k:"medical_consent",l:"Medical consent (Form 2085-B)",kind:"date"},
 {g:"docs",k:"cps_edm",l:"Education Decision-Maker form",kind:"date"},
 {g:"docs",k:"cps_attach_a",l:"Attachment A",kind:"date"},
 {g:"docs",k:"cps_rights",l:"CPS Rights of Children and Youth in Foster Care",kind:"date"},
 {g:"docs",k:"cps_discipline",l:"CPS discipline policy",kind:"date"},
 {g:"docs",k:"bh_auth",l:"Benevolent House placement authorization",kind:"date"},
 {g:"docs",k:"bh_handbook",l:"Benevolent House Child Handbook given",kind:"date"},
 {g:"docs",k:"bh_rights_renew",l:"Children's Rights flyer, next renewal",kind:"due"},
 {g:"health",k:"med_3day",l:"3-Day Medical Exam",kind:"date",pair:"med_3day_avs"},
 {g:"health",k:"med_30day",l:"Texas Health Steps checkup (30 days)",kind:"date",pair:"med_30day_avs"},
 {g:"health",k:"immunizations",l:"Immunization records verified",kind:"text"},
 {g:"health",k:"med_annual",l:"Last annual medical checkup",kind:"date",pair:"med_annual_avs"},
 {g:"health",k:"med_annual_due",l:"Next annual medical checkup due",kind:"due"},
 {g:"health",k:"dental_initial",l:"First dental checkup",kind:"date",pair:"dental_initial_ledger"},
 {g:"health",k:"dental_6mo",l:"Last 6-month dental checkup",kind:"date",pair:"dental_6mo_ledger"},
 {g:"health",k:"dental_due",l:"Next dental checkup due",kind:"due"},
 {g:"health",k:"tb_test",l:"TB test (age 1 and older)",kind:"date",pair:"tb_results"},
 {g:"health",k:"cans_eci",l:"CANS (age 3+) or ECI (under 3)",kind:"date"},
 {g:"health",k:"psych_eval",l:"Psychological evaluation (age 3+)",kind:"date"},
 {g:"health",k:"specialist",l:"Specialist referral",kind:"text"},
 {g:"health",k:"audit",l:"Last medical audit",kind:"date"}];
const recOf=(id,k)=>RECS.find(r=>r.placement_id===id&&r.rec_key===k);
const today0=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
function recStatus(p,def){const r=recOf(p.id,def.k);
 if(def.kind==="due"){if(!r||!r.rec_date)return{st:"none"};const d=D(r.rec_date),t=today0();const days=Math.round((d-t)/864e5);return{st:days<0?"late":days<=30?"soon":"ok",days}}
 if(r&&(r.rec_date||r.rec_text))return{st:"ok"};
 if(def.g==="docs"&&(new Date()-D(p.placement_date))/864e5>7)return{st:"missing"};
 return{st:"none"}}
const recMissing=p=>RECDEF.filter(d=>d.g==="docs"&&d.kind==="date").filter(d=>recStatus(p,d).st==="missing").length;
const recLate=p=>RECDEF.filter(d=>d.kind==="due").filter(d=>recStatus(p,d).st==="late").length;
const spLate=p=>{if(p.discharge_date)return 0;const t=today0();let c=0;for(const n of spCycles(p)){const due=recOf(p.id,`isp${n}_due`),mt=recOf(p.id,`isp${n}_meeting`);if(due&&due.rec_date&&!(mt&&mt.rec_date)&&D(due.rec_date)<t)c++}return c};
function recSection(p,g){
 const defs=RECDEF.filter(d=>d.g===g);
 return `<table class="hometable"><thead><tr><th>${g==="docs"?"Document":"Record"}</th><th>${g==="docs"?"Received":"Date or status"}</th><th>Entered</th><th></th></tr></thead><tbody>${defs.map(d=>{const r=recOf(p.id,d.k),pr=d.pair?recOf(p.id,d.pair):null,s=recStatus(p,d);
  const val=r?((r.rec_date?esc(dshort(r.rec_date)):"")+(r.rec_text?(r.rec_date?" · ":"")+esc(r.rec_text):"")):"";
  const pill=s.st==="late"?` <span class="pill over">Past due ${-s.days} days</span>`:s.st==="soon"?` <span class="pill due">Due in ${s.days} days</span>`:s.st==="missing"?`<span class="pill over">Not received</span>`:"";
  return `<tr><td>${esc(d.l)}${pr&&(pr.rec_text||pr.rec_date)?`<br><span class="small muted">${d.pair==="tb_results"?"Results":"Visit summary"}: ${esc(pr.rec_text||dshort(pr.rec_date))}</span>`:""}${r&&r.note?`<br><span class="small">${esc(r.note)}</span>`:""}${window.NT?NT.slot("child",p.id,"rec:"+d.k,d.l+", "+p.child_name,p.home_label):""}</td>
  <td>${val||(s.st==="missing"?"":`<span class="muted">not on file</span>`)}${pill}</td>
  <td class="small muted">${r?(r.source==="tracker"?"from the tracker":esc(dtime(r.entered_at))+" by "+esc(nameOf(r.entered_by))):""}</td>
  <td><button class="btn ghost sm" data-rec="${d.k}">${r?"Update":"Add"}</button></td></tr>`}).join("")}</tbody></table>`}
function recForm(p,k){const def=RECDEF.find(d=>d.k===k);const r=recOf(p.id,k)||{};const box=document.querySelector(`[data-rec="${k}"]`).closest("td");
 box.innerHTML=`<div style="min-width:220px"><label class="small" for="rd_${k}">Date</label><input type="date" id="rd_${k}" value="${esc(r.rec_date||"")}" style="width:100%">
 <label class="small" for="rt_${k}">Or a short answer (Yes, Requested, Not needed)</label><input id="rt_${k}" value="${esc(r.rec_text||"")}" maxlength="120" style="width:100%">
 <label class="small" for="rn_${k}">Note</label><input id="rn_${k}" maxlength="300" style="width:100%">
 <p style="margin:6px 0 0"><button class="btn sm" id="rs_${k}">Save</button></p></div>`;
 $("#rd_"+k).focus();
 $("#rs_"+k).onclick=async()=>{const d=$("#rd_"+k).value||null,t=$("#rt_"+k).value,n=$("#rn_"+k).value;if(!d&&!t.trim()){toast("Add a date or a short answer.");return}
  const{error}=await BHC.client().rpc("pl_rec_set",{p_placement:p.id,p_key:k,p_date:d,p_text:t,p_note:n});if(error){toast(error.message);return}toast("Saved");renderPlacements()}}

/* Service plans (replaces the Service Plan Tracker tab). Plan 0 is the initial service plan; 1 and up are reviews. */
const SPF=[["due","Due","date"],["notice","Meeting notice sent","date"],["meeting","Meeting held","date"],["copy","Copy sent to required parties","date"],["sigs","Required signatures","text"],["fu","Follow-up needed","text"],["fu_done","Follow-up completed","date"]];
function spCycles(p){const out=[];for(let n=0;n<20;n++){if(n>0&&!recOf(p.id,`isp${n}_due`))break;out.push(n)}return out}
/* Dec 24, 2026 (Ms. Orr): the initial meeting invitation is due by day 12 and the meeting by day 26, so everyone gets 14 days' notice
   and the plan can still be finished by day 30. Counted from removal for a new removal, otherwise from placement.
   A due date on a weekend, December 25 or January 1 moves to the working day before. Same rule as ops/paperwork-writer. */
const ivAdd=(s,n)=>{const d=new Date(String(s).slice(0,10)+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const ivBase=p=>String(p.new_to_care&&p.removal_date?p.removal_date:p.placement_date).slice(0,10);
const ivDue=p=>{let d=ivAdd(ivBase(p),12);const pl=String(p.placement_date).slice(0,10);while([0,6].includes(new Date(d+"T12:00:00Z").getUTCDay())||["12-25","01-01"].includes(d.slice(5)))d=ivAdd(d,-1);return d<pl?pl:d};
/* Jan 1, 2027 (Ms. Mashburn, through Ms. Orr): day 30 is the deadline and day 26 is only Benevolent House's own target, so a meeting between them is on time and never reads as late */
const ivDeadline=p=>p.isp_due?String(p.isp_due).slice(0,10):ivAdd(ivBase(p),30);
const ivMeetBy=p=>{const a=ivAdd(ivBase(p),26),b=ivDeadline(p);return a<b?a:b};
const ivToday=()=>new Date().toLocaleDateString("en-CA",{timeZone:"America/Chicago"});
function spSection(p){
 const r=k=>recOf(p.id,k),dv=k=>{const x=r(k);return x?(x.rec_date?dshort(x.rec_date):"")+(x.rec_text?(x.rec_date?" · ":"")+x.rec_text:""):""};
 const t=today0();
 const head=`<table class="hometable"><tbody>
  <tr><td>72-hour service plan completed and sent${window.NT?NT.slot("child",p.id,"rec:sp_72hr","72-hour service plan, "+p.child_name,p.home_label):""}</td><td>${esc(dv("sp_72hr"))||'<span class="muted">not on file</span>'}${r("sp_72hr")&&r("sp_72hr").rec_date?` <span class="small muted">(${daysBetween(p.placement_date,r("sp_72hr").rec_date)} days after placement)</span>`:""}</td><td><button class="btn ghost sm" data-rec="sp_72hr">${r("sp_72hr")?"Update":"Add"}</button></td></tr>
  <tr><td>Admission assessment${window.NT?NT.slot("child",p.id,"rec:sp_adm","Admission assessment, "+p.child_name,p.home_label):""}</td><td>${r("sp_adm_due")?"Due "+esc(dshort(r("sp_adm_due").rec_date)):""}${r("sp_adm_done")?" · Completed: "+esc(dv("sp_adm_done")):""}${!r("sp_adm_due")&&!r("sp_adm_done")?'<span class="muted">not on file</span>':""}</td><td><button class="btn ghost sm" data-rec="sp_adm_done">Update</button></td></tr>
 </tbody></table>`;
 const cyc=spCycles(p);
 const rows=cyc.map(n=>{const g=f=>r(`isp${n}_${f}`);const due=g("due"),mt=g("meeting");
  let pill="";
  if(due&&due.rec_date){const dd=D(due.rec_date);
   if(mt&&mt.rec_date){const late=daysBetween(due.rec_date,mt.rec_date);pill=late>0?`<span class="pill over">Held ${late} days after the due date</span>`:`<span class="pill ok">On time</span>`}
   else if(dd<t)pill=`<span class="pill over">Past due ${Math.round((t-dd)/864e5)} days</span>`;
   else{const dl=Math.round((dd-t)/864e5);pill=dl<=14?`<span class="pill due">Due in ${dl} days</span>`:""}
   /* the invitation should go out at least 2 weeks before the meeting; flag it 3 weeks out so there is time */
   if(n>0&&!(mt&&mt.rec_date)&&!g("notice")&&!p.discharge_date&&Math.round((dd-t)/864e5)<=21)pill+=` <span class="pill due">Invitation not sent yet</span>`}
  if(n===0&&!g("notice")&&!(g("meeting")&&g("meeting").rec_date)&&!p.discharge_date&&p.placement_date){const dd=ivDue(p),lt=dd<ivToday();pill+=` <span class="pill ${lt?"over":"due"}">Invitation ${lt?"late, was due":"due by"} ${esc(dshort(dd))}</span>`}
  const sig=g("sigs");if(sig&&/pending/i.test(sig.rec_text||""))pill+=` <span class="pill due">Signatures pending</span>`;
  const fu=g("fu");if(fu&&/yes/i.test(fu.rec_text||"")&&!g("fu_done"))pill+=` <span class="pill due">Follow-up open</span>`;
  const iv=IINV.find(x=>x.placement_id===p.id&&x.cycle===n);
  if(n===0&&iv&&!(mt&&mt.rec_date)&&!p.discharge_date&&p.placement_date){const md=new Date(iv.meeting_at).toLocaleDateString("en-CA",{timeZone:"America/Chicago"}),sd=new Date(iv.sent_at).toLocaleDateString("en-CA",{timeZone:"America/Chicago"});
   if(md<ivAdd(sd,14))pill+=` <span class="pill due">Less than 14 days' notice</span>`;if(md>ivDeadline(p))pill+=` <span class="pill due">Meeting is after the ${esc(dshort(ivDeadline(p)))} deadline</span>`}
  const ivTxt=iv?`<br><span class="small">Invitation emailed ${esc(dlocal(iv.sent_at))} for ${esc(ivWhen(iv.meeting_at))} to ${(iv.recipients||[]).length} ${(iv.recipients||[]).length===1?"person":"people"}</span> <button class="btn ghost sm" data-ispprint="${iv.id}">Print proof</button>`:"";
  const ivBtn=p.discharge_date||mt&&mt.rec_date?"":`<br><button class="btn ghost sm" data-ispinv="${n}" style="margin-top:4px">${iv?"Send a new invitation":"Send meeting invitation"}</button>`;
  return `<tr><td><b>${n===0?"Initial service plan":"Service plan review "+n}</b>${pill?"<br>"+pill:""}${ivTxt}${ivBtn}${window.NT?NT.slot("child",p.id,"isp"+n,(n===0?"Initial service plan":"Service plan review "+n)+", "+p.child_name,p.home_label):""}</td>${SPF.map(([f])=>{const x=g(f);return `<td class="small">${x?esc((x.rec_date?dshort(x.rec_date):"")+(x.rec_text?(x.rec_date?" · ":"")+x.rec_text:"")):'<span class="muted">-</span>'}${x&&x.note&&f==="fu"?"<br>"+esc(x.note):""}</td>`}).join("")}
  <td><button class="btn ghost sm" data-sp="${n}">Update</button></td></tr>`}).join("");
 const next=cyc.length;
 return head+`<div class="tscroll"><table class="hometable"><thead><tr><th>Plan</th>${SPF.map(f=>`<th>${f[1]}</th>`).join("")}<th></th></tr></thead><tbody>${rows||`<tr><td colspan="9" class="muted">No service plans on file yet.</td></tr>`}</tbody></table></div>
 ${p.discharge_date?"":`<p><button class="btn ghost sm" data-sp="${next}">Add ${next===0?"the initial service plan":"the next service plan review"}</button></p>`}<div id="spForm"></div>`}
function spForm(p,n){const g=f=>recOf(p.id,`isp${n}_${f}`)||{};
 const box=$("#spForm");box.innerHTML=`<div class="card"><h3 style="margin-top:0">${n===0?"Initial service plan":"Service plan review "+n}</h3><div class="pgrid">${SPF.map(([f,l,k])=>k==="date"?`<div><label for="sp_${f}">${l}</label><input type="date" id="sp_${f}" value="${esc(g(f).rec_date||"")}"></div>`:`<div><label for="sp_${f}">${l}</label><select id="sp_${f}">${(f==="sigs"?["","Yes","Pending","No"]:["","Yes","No"]).map(o=>`<option ${g(f).rec_text===o?"selected":""}>${o}</option>`).join("")}</select></div>`).join("")}
  <div><label for="sp_fu_why">Follow-up reason</label><input id="sp_fu_why" value="${esc(g("fu").note||"")}"></div></div>
  <p class="small muted">The portal records who saved each date and when. Earlier dates are kept in the history.</p>
  <p><button class="btn sm" id="sp_save">Save</button> <button class="btn ghost sm" id="sp_x">Cancel</button></p></div>`;
 box.scrollIntoView({block:"nearest"});$("#sp_x").onclick=()=>{box.innerHTML=""};
 $("#sp_save").onclick=async()=>{if(!$("#sp_due").value){toast("Add the due date.");return}
  for(const [f,,k] of SPF){const cur=g(f);const v=$("#sp_"+f).value;const note=f==="fu"?$("#sp_fu_why").value:"";
   const same=k==="date"?(cur.rec_date||"")===v:(cur.rec_text||"")===v;if(same&&!(f==="fu"&&(cur.note||"")!==note))continue;if(!v&&!cur.placement_id)continue;
   const{error}=await BHC.client().rpc("pl_rec_set",{p_placement:p.id,p_key:`isp${n}_${f}`,p_date:k==="date"?(v||null):null,p_text:k==="text"?v:(v?"":"Cleared"),p_note:note});if(error){toast(error.message);return}}
  toast("Saved");renderPlacements()}}

/* ---------- Service plan meeting invitation (Dec 11, 2026) ----------
   Haddie enters the meeting date, time and Zoom link and picks who to invite. The email goes from Benevolent House to her,
   with everyone else as a hidden copy so families never see each other's addresses. The portal keeps the full list,
   and "Print proof" gives licensing and SSCC auditors a page showing who was invited and when. */
const ivWhen=t=>{if(!t)return"";const d=new Date(t);const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit"}).formatToParts(d).map(x=>[x.type,x.value]));const n=+p.day,o=n%100>=11&&n%100<=13?"th":["th","st","nd","rd"][n%10]||"th";return `${p.weekday}, ${p.month} ${n}${o} at ${p.hour}:${p.minute} ${p.dayPeriod}`};
const IV_WHO=["Parent","Caseworker","Caseworker's supervisor","Foster parent","Attorney ad litem","CASA","Guardian ad litem","Therapist","SSCC staff","Other"];
function ispInvForm(p,n){const box=$("#spForm");
 const fam=APP().filter(a=>a.active&&a.access==="caregiver"&&a.home_label===p.home_label&&!a.alias_of);
 const prev=IINV.find(x=>x.placement_id===p.id);const fixed=new Set([p.cw_email,p.cw_sup_email,...fam.map(a=>a.email)].filter(Boolean).map(e=>e.toLowerCase()));
 const extra=prev?(prev.recipients||[]).filter(r=>!fixed.has(r.email)):[];
 const ck=(e,who,label,on)=>`<label class="chk2" style="display:flex;gap:8px;align-items:center;margin:4px 0"><input type="checkbox" data-ivr="${esc(e)}" data-ivw="${esc(who)}" ${on?"checked":""}> ${esc(label)} <span class="small muted">${esc(e)}</span></label>`;
 const row=(e,w)=>`<div class="ivrow" style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><input type="email" class="ive" placeholder="name@example.com" value="${esc(e||"")}" style="flex:2;min-width:200px"><select class="ivw" style="flex:1;min-width:150px">${IV_WHO.map(o=>`<option ${o===(w||"Parent")?"selected":""}>${o}</option>`).join("")}</select><button type="button" class="btn ghost sm ivx">Remove</button></div>`;
 box.innerHTML=`<div class="card"><h3 style="margin-top:0">Meeting invitation: ${n===0?"initial service plan":"service plan review "+n}</h3>
 <p class="small muted" style="margin-top:0">Everyone is sent a hidden copy (BCC), so no one sees another person's email address. The portal keeps the full list, and Print proof shows who was invited and when.</p>
 <div class="pgrid"><div><label for="iv_d">Meeting date</label><input type="date" id="iv_d"></div><div><label for="iv_t">Time (Central)</label><input type="time" id="iv_t" step="300"></div></div>
 ${n===0&&p.placement_date?`<p class="small muted" style="margin:6px 0">Choose a date at least 14 days away. The deadline is ${esc(dshort(ivDeadline(p)))}.${ivMeetBy(p)<ivDeadline(p)?` Meeting by ${esc(dshort(ivMeetBy(p)))} gives you extra days to finish the plan.`:""}</p>`:""}
 <label for="iv_z">Zoom link</label><input id="iv_z" type="url" placeholder="https://us02web.zoom.us/j/..." style="width:100%">
 <label for="iv_l">Location <span class="small muted">(only if it is in person or by phone)</span></label><input id="iv_l" maxlength="200" style="width:100%">
 <h4 style="margin-bottom:4px">Who to invite</h4>
 ${p.cw_email?ck(p.cw_email,"Caseworker","Caseworker: "+(p.cw_name||""),true):`<p class="small" style="color:var(--brown-dk)">No caseworker email on this placement. Add it below, or with Edit on the placement.</p>`}
 ${p.cw_sup_email?ck(p.cw_sup_email,"Caseworker's supervisor","Caseworker's supervisor: "+(p.cw_sup_name||""),false):""}
 ${fam.map(a=>ck(a.email,"Foster parent","Foster parent: "+(a.full_name||""),true)).join("")}
 <p class="small" style="margin:10px 0 2px"><b>Parents and others</b> (attorney, CASA, therapist, SSCC)${extra.length?`. Filled in from the last invitation, so check they still apply.`:""}</p>
 <div id="ivRows">${(extra.length?extra:[{email:"",who:"Parent"}]).map(r=>row(r.email,r.who)).join("")}</div>
 <p><button type="button" class="btn ghost sm" id="ivAdd">Add another person</button></p>
 <label for="iv_m">Message <span class="small muted">(optional)</span></label><textarea id="iv_m" maxlength="1200" rows="3" style="width:100%"></textarea>
 <p style="margin-top:12px"><button class="btn sm" id="ivGo">Send invitation</button> <button class="btn ghost sm" id="ivX">Cancel</button></p><p class="small" id="ivMsg" role="status"></p></div>`;
 box.scrollIntoView({block:"nearest"});
 const wireRows=()=>box.querySelectorAll(".ivx").forEach(b=>b.onclick=()=>{b.closest(".ivrow").remove()});wireRows();
 $("#ivAdd").onclick=()=>{$("#ivRows").insertAdjacentHTML("beforeend",row("",""));wireRows()};
 $("#ivX").onclick=()=>{box.innerHTML=""};
 $("#ivGo").onclick=async()=>{const d=$("#iv_d").value,t=$("#iv_t").value,z=$("#iv_z").value.trim(),l=$("#iv_l").value.trim();
  if(!d||!t){toast("Add the meeting date and time.");return}if(!z&&!l){toast("Add the Zoom link or where the meeting is held.");return}
  const rec=[...box.querySelectorAll("[data-ivr]")].filter(c=>c.checked).map(c=>({email:c.dataset.ivr,who:c.dataset.ivw}));
  for(const r of box.querySelectorAll(".ivrow")){const e=r.querySelector(".ive").value.trim();if(!e)continue;if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(e)){toast("Check this email address: "+e);return}rec.push({email:e.toLowerCase(),who:r.querySelector(".ivw").value})}
  if(!rec.length){toast("Choose at least one person to invite.");return}
  if(n===0&&p.placement_date&&d>ivMeetBy(p)&&!confirm(d>ivDeadline(p)?`This meeting is after ${dshort(ivDeadline(p))}, the deadline for the initial service plan meeting. Send it anyway?`:`This meeting is on time. The deadline is ${dshort(ivDeadline(p))}. Meeting by ${dshort(ivMeetBy(p))} gives you extra days to finish the plan. Keep this date?`))return;
  {const days=Math.round((new Date(d+"T12:00:00Z")-new Date(ivToday()+"T12:00:00Z"))/864e5);if(days<14&&!confirm(`The meeting is ${days<1?"less than a day":days+(days===1?" day":" days")} away. Invitations should go out at least 2 weeks ahead. Send it anyway?`))return}
  if(!confirm(`Send the meeting invitation for ${ivWhenLocal(d,t)} to ${rec.length} ${rec.length===1?"person":"people"} as hidden copies?`))return;
  const b=$("#ivGo");b.disabled=true;$("#ivMsg").textContent="Sending…";
  try{const ses=await BHC.session();const r=await fetch(MAILFN,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({placement_id:p.id,kind:"isp_invite",cycle:n,meeting_at:d+"T"+t,zoom:z,location:l,message:$("#iv_m").value,recipients:rec})});
   const j=await r.json().catch(()=>({}));if(!j.sent){b.disabled=false;$("#ivMsg").textContent="";toast("Not sent: "+(j.error||"please try again"));return}
   toast(`Invitation sent to ${j.count} ${j.count===1?"person":"people"}.`);renderPlacements()}catch(e){b.disabled=false;$("#ivMsg").textContent="";toast("Not sent. Please check your connection and try again.")}}}
const ivWhenLocal=(d,t)=>{const[y,m,dd]=d.split("-").map(Number);const[h,mi]=t.split(":").map(Number);const x=new Date(y,m-1,dd,h,mi);const n=dd,o=n%100>=11&&n%100<=13?"th":["th","st","nd","rd"][n%10]||"th";return x.toLocaleDateString("en-US",{weekday:"long",month:"long"})+" "+n+o+" at "+x.toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"})};
function ispPrint(p,id){const iv=IINV.find(x=>x.id===id);if(!iv)return;const w=window.open("","_blank");if(!w){toast("Allow pop-ups to print");return}
 const sent=new Date(iv.sent_at).toLocaleString("en-US",{timeZone:"America/Chicago",month:"long",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});
 w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Service plan meeting invitation</title><style>body{font-family:Arial,Helvetica,sans-serif;color:#2B2320;max-width:760px;margin:30px auto;padding:0 20px;font-size:14px}h1{font-size:20px;margin:8px 0 4px}table{border-collapse:collapse;width:100%;margin:8px 0 16px}td,th{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}th{background:#F1ECE6}.email{border:1px solid #ccc;padding:12px 16px;border-radius:6px}@media print{button{display:none}}</style></head><body>
 <img src="${location.origin}/bh-logo.png" alt="Benevolent House" style="height:48px"><h1>Service plan meeting invitation</h1>
 <table><tr><th style="width:30%">Child</th><td>${esc(p.child_name)}</td></tr><tr><th>Plan</th><td>${iv.cycle===0?"Initial service plan":"Service plan review "+iv.cycle}</td></tr><tr><th>Meeting</th><td>${esc(ivWhen(iv.meeting_at))} (Central Time)</td></tr><tr><th>Sent</th><td>${esc(sent)} by ${esc(iv.sent_by_name||"")}</td></tr><tr><th>From</th><td>${esc(iv.sent_to)} (Benevolent House)</td></tr><tr><th>Subject</th><td>${esc(iv.subject)}</td></tr></table>
 <h2 style="font-size:16px">Invited (each received a hidden copy)</h2><table><tr><th>Email</th><th>Role</th></tr>${(iv.recipients||[]).map(r=>`<tr><td>${esc(r.email)}</td><td>${esc(r.who)}</td></tr>`).join("")}</table>
 <h2 style="font-size:16px">The email</h2><div class="email">${iv.html}</div><p><button onclick="print()">Print</button></p></body></html>`);w.document.close()}

function invSection(p){
 const sch=invSch(p);const dx=invsOf(p.id).find(i=>i.kind==="discharge");
 if(!p.discharge_date)sch.push({kind:"discharge",period:"",label:dx?"Discharge inventory":"Discharge inventory (when the child leaves)",due:null,done:dx||null,state:dx?"done":"open"});
 return `<p class="small muted">${p.kinship_home?"Kinship home: admission and discharge only.":"Foster home: admission, once each quarter (same quarters as TST-FC, due the last day of January, April, July and October, starting January 31, 2027), and discharge."} <label class="chk2" style="display:inline-flex;margin-left:8px"><input type="checkbox" id="kinTog" ${p.kinship_home?"checked":""}> Verified kinship home</label></p>
 <table class="hometable"><thead><tr><th>Inventory</th><th>Due</th><th>Status</th></tr></thead><tbody>${sch.map(s=>{const d=s.done;
  const st=d?(d.source==="paper"?`<span class="pill ok">Paper copy on file</span>`:`<span class="pill ok">Signed ${esc(dlocal(d.first_signed_at||d.signed_at))}</span>${d.first_signed_at&&d.signed_at&&dlocal(d.first_signed_at)!==dlocal(d.signed_at)?` <span class="small muted">changed ${esc(dlocal(d.signed_at))}</span>`:""}`+(d.reviewed_at?` <span class="small muted">reviewed by ${esc(nameOf(d.reviewed_by))}</span> <button class="btn ghost sm" data-invreopen="${d.id}">Open for changes</button>`:` <span class="pill due">To review</span>`))
   :s.state==="onfile"?`<span class="pill ok">${s.onfile==="before"?"Before portal tracking":"On file (checklist)"}</span>`
   :s.state==="late"?`<span class="pill over">Past due</span>`:`<span class="pill due">${s.due?"Open":"When needed"}</span>`;
  const sent=d&&d.kind==="discharge"?(d.sent_to_cw_on?`<br><span class="small">Given to the CPS caseworker ${esc(dshort(d.sent_to_cw_on))}</span>`:` <button class="btn ghost sm" data-invsent="${d.id}">Record date given to caseworker</button>`):"";
  return `<tr><td>${esc(s.label)}${d&&d.source!=="paper"?`<br><span class="small muted">${(d.items||[]).filter(i=>i&&i.s!=="gone").length} items · child: ${d.child_unable?"not able to sign ("+esc(d.child_unable_reason)+")":esc(d.child_signed)} · caregiver: ${esc(d.caregiver_signed)}</span>`:""}</td>
  <td>${s.due?esc(window.PL_FMT(s.due)):""}</td>
  <td>${st}${d&&d.source!=="paper"?` <button class="btn ghost sm" data-invview="${d.id}">${d.reviewed_at?"View":"Review"}</button>`:""}${d&&d.paper_file?` <button class="btn ghost sm" data-file="${esc(d.paper_file)}">Open paper copy</button>`:""}
   <label class="btn ghost sm upl" tabindex="0" role="button">Upload paper copy<input type="file" accept=".pdf,image/*" class="sr-only" tabindex="-1" data-invpaper="${s.kind}|${s.period}"></label>${sent}</td></tr>`}).join("")}</tbody></table>
 <div id="invPanel"></div>`}
function wireInv(p){
 const k=$("#kinTog");k&&(k.onchange=async()=>{if(!confirm(k.checked?"Mark this placement as a verified kinship home? Quarterly inventories will no longer be due.":"Mark this placement as a foster home? Quarterly inventories will be due."))return void(k.checked=!k.checked);const{error}=await BHC.client().rpc("pl_kinship",{p_id:p.id,p_on:k.checked});if(error){toast(error.message);return}toast("Saved");renderPlacements()});
 document.querySelectorAll("label.upl").forEach(l=>l.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();l.querySelector("input").click()}});
 document.querySelectorAll("[data-invreopen]").forEach(b=>b.onclick=async()=>{if(!confirm("Open this inventory so the family can make changes? It will need review again."))return;const{error}=await BHC.client().rpc("inv_reopen",{p_id:+b.dataset.invreopen});if(error){toast(error.message);return}toast("Opened for changes");renderPlacements()});
 document.querySelectorAll("[data-invsent]").forEach(b=>b.onclick=async()=>{const d=prompt("Date the discharge inventory was given to the CPS caseworker (MM/DD/YYYY):",new Date().toLocaleDateString("en-US"));if(!d)return;const m=d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(!m){toast("Use MM/DD/YYYY");return}
  const{error}=await BHC.client().rpc("inv_sent",{p_id:+b.dataset.invsent,p_date:`${m[3]}-${m[1].padStart(2,"0")}-${m[2].padStart(2,"0")}`});if(error){toast(error.message);return}toast("Saved");renderPlacements()});
 document.querySelectorAll("[data-invview]").forEach(b=>b.onclick=()=>{const inv=INVS.find(i=>i.id===+b.dataset.invview);if(!inv)return;const pan=$("#invPanel");
  pan.innerHTML=`<div class="card" style="margin-top:10px">${window.INV_DOC(p,inv)}<p style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${inv.reviewed_at?"":`<button class="btn sm" id="invRev">Mark reviewed</button>`}<button class="btn ghost sm" id="invPr">Print</button><button class="btn ghost sm" id="invX">Close</button></p></div>`;
  $("#invPr").onclick=()=>window.INV_PRINT(p,inv);$("#invX").onclick=()=>{pan.innerHTML=""};
  $("#invRev")&&($("#invRev").onclick=async()=>{const{error}=await BHC.client().rpc("inv_review",{p_id:inv.id});if(error){toast(error.message);return}toast("Marked reviewed");renderPlacements()});
  pan.scrollIntoView({block:"start"})});
 document.querySelectorAll("[data-invpaper]").forEach(inp=>inp.onchange=async()=>{const f=inp.files[0];if(!f)return;const[kind,per]=inp.dataset.invpaper.split("|");toast("Uploading…");
  try{const path=await BHC.uploadCert(f,"INV"+p.id+"-"+kind+(per?"-"+per:""));const{error}=await BHC.client().rpc("inv_paper",{p_placement:p.id,p_kind:kind,p_period:per,p_file:path});if(error)throw error;toast("Paper copy saved");renderPlacements()}catch(e){toast(e&&e.message?e.message:"Could not upload")}});
}

async function sendMail(p,kind){
 const who=kind==="welcome"?"the family's email addresses on file":(p.cw_email||"(no caseworker email)")+", with copies to "+[p.cw_sup_email,"Mr. Orr"].filter(Boolean).join(" and ");
 if(!confirm((kind==="welcome"?"Send the welcome email to ":"Send the records request to ")+who+"?"))return;
 try{const ses=await BHC.session();const r=await fetch(MAILFN,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({placement_id:p.id,kind})});const j=await r.json();toast(j.sent?"Sent to "+j.to:"Not sent: "+(j.error||"unknown"))}catch(e){toast("Not sent")}
 renderPlacements()}

function drawForm(){
 DN.at("plform",null,"Edit",1);
 const p=editing||{};const v=k=>esc(p[k]==null?"":p[k]);
 const sd=p.seven_day_at?new Date(new Date(p.seven_day_at).getTime()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,16):"";
 $("#view").innerHTML=nav("placements")+CSS+`<h1>${editing?"Edit placement":"New placement"}</h1>
 <p class="lead">${editing?"":"Saving this starts the family's first-30-days checklist, updates the snapshot, and opens the 72-hour plan and admission assessment in Paperwork. You choose below whether to send the two emails now."} Only the four items marked required are needed to save. Fill in the rest as you learn it; you can edit the placement any time. Anything you leave blank is simply left out of the family's welcome email, so it is fine to send it before you have every detail. If the 7-day visit is not set yet, the email tells the family you will reach out to schedule it.</p>
 <div class="card"><h3 style="margin-top:0">Child</h3><div class="pgrid">
  <div><label for="f_name">Child's name (Last, First) <span class="req">(required)</span></label><input id="f_name" value="${v("child_name")}"></div>
  <div><label for="f_dob">Date of birth <span class="req">(required)</span></label><input id="f_dob" type="date" value="${v("child_dob")}"></div>
  <div><label for="f_id">DFPS Person ID</label><input id="f_id" value="${v("dfps_id")}"></div>
  <div><label for="f_county">County (sets the region)</label><input id="f_county" value="${v("county")}"></div>
  <div><label for="f_sex">Sex</label><select id="f_sex"><option value=""></option>${["F","M"].map(s=>`<option ${p.sex===s?"selected":""}>${s}</option>`).join("")}</select></div></div>
 <h3>Placement</h3><div class="pgrid">
  <div><label for="f_home">Foster home <span class="req">(required)</span></label><select id="f_home"><option value="">Choose a home</option>${allHomes().map(h=>`<option value="${esc(h)}" ${p.home_label===h?"selected":""}>${esc(h)}${holdFor(h)?" (no new placements)":""}</option>`).join("")}</select><div id="f_hold" role="alert"></div></div>
  <div><label for="f_pd">Placement date <span class="req">(required)</span></label><input id="f_pd" type="date" value="${v("placement_date")}"></div>
  <div><label for="f_type">Placement type</label><select id="f_type"><option value=""></option>${["Foster","Kinship","Adoptive"].map(s=>`<option ${p.placement_type===s?"selected":""}>${s}</option>`).join("")}</select></div>
  <div><label for="f_sscc">SSCC</label><select id="f_sscc"><option value=""></option>${SSCCS.map(s=>`<option ${p.sscc===s?"selected":""}>${s}</option>`).join("")}</select></div>
  <div><label for="f_lvl">Service level or T3C Service Package</label><input id="f_lvl" value="${v("service_level")}"></div>
  <div><label class="chk2"><input type="checkbox" id="f_t3c" ${p.t3c?"checked":""}> Served under T3C</label></div>
  <div><label>Removal type</label><label class="chk2" style="font-weight:400"><input type="radio" name="f_rt" id="f_new" value="er" ${p.new_to_care?"checked":""}> Emergency removal (first placement after coming into care)</label><label class="chk2" style="font-weight:400"><input type="radio" name="f_rt" id="f_sub" value="sub" ${p.new_to_care?"":"checked"}> Subsequent placement</label></div>
  <div id="remBox"><label for="f_rem">Date the child came into care <span class="req">(required)</span></label><input id="f_rem" type="date" value="${v("removal_date")}"></div>
  <div><label class="chk2"><input type="checkbox" id="f_3d" ${p.three_day_needed?"checked":""}> Caseworker says a 3-Day Medical Exam is needed</label></div>
  <div><label class="chk2"><input type="checkbox" id="f_kin" ${p.kinship_home?"checked":""}> Verified kinship home (inventory at admission and discharge only)</label></div>
  <div><label>CANS due</label><label class="chk2" style="font-weight:400"><input type="radio" name="f_cans" value="21" ${p.cans_days!==30?"checked":""}> 21 days after placement</label><label class="chk2" style="font-weight:400"><input type="radio" name="f_cans" value="30" ${p.cans_days===30?"checked":""}> 30 days after placement</label><span class="small muted">Use what the SSCC or the child's service package requires. If unsure, 21 days.</span></div>
  <div><label for="f_isp">Initial service plan meeting by</label><input id="f_isp" type="date" value="${v("isp_due")}"><span class="small muted">Leave blank to use 30 days after placement, the Benevolent House timeline. Enter a different date if the SSCC or the child's package requires it.</span></div>
  <div><label class="chk2"><input type="checkbox" id="f_psy" ${p.psych_due?"checked":""}> Caseworker asked for a psychological evaluation</label><div id="psyBox"><label for="f_psyd">Psychological evaluation due by</label><input id="f_psyd" type="date" value="${v("psych_due")}"></div></div></div>
 <h3>People</h3><div class="pgrid">
  <div><label for="f_cm">Benevolent House case manager</label><select id="f_cm">${cmList(p.case_manager).map(s=>`<option ${p.case_manager===s?"selected":""}>${s}</option>`).join("")}</select></div>
  <div><label for="f_7">7-day visit (date and time, if already set)</label><input id="f_7" type="datetime-local" value="${sd}"></div>
  <div><label for="f_cw">Caseworker name</label><input id="f_cw" value="${v("cw_name")}"></div>
  <div><label for="f_cwp">Caseworker phone</label><input id="f_cwp" value="${v("cw_phone")}"></div>
  <div><label for="f_cwe">Caseworker email</label><input id="f_cwe" type="email" value="${v("cw_email")}"></div>
  <div><label for="f_sup">Caseworker's supervisor</label><input id="f_sup" value="${v("cw_sup_name")}"></div>
  <div><label for="f_supe">Supervisor email</label><input id="f_supe" type="email" value="${v("cw_sup_email")}"></div></div>
 ${editing?"":`<h3>Emails</h3><label class="chk2"><input type="checkbox" id="m_w" checked> Send the welcome email and checklist to the family now (copies to the case manager and Ms. Orr)</label><label class="chk2" style="margin-top:6px"><input type="checkbox" id="m_r" checked> Ask the caseworker for the child's records now (copies to the supervisor, the case manager, Ms. Orr and Mr. Orr)</label><p class="small muted" style="margin:4px 0 0 26px">This is not the service plan meeting invitation. When the meeting is set, open the child under Placements and click <b>Send meeting invitation</b> under Service plans. That is where the date, time and Zoom link go.</p>`}
 <p class="small" id="f_err" style="color:var(--red)"></p>
 <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="f_save">${editing?"Save changes":"Save placement"}</button><button class="btn ghost" id="f_cancel">Cancel</button></p></div>`;
 wireNav();
 const rem=()=>{$("#remBox").style.display=$("#f_new").checked?"":"none"};$("#f_new").onchange=rem;$("#f_sub").onchange=rem;rem();
 const psy=()=>{$("#psyBox").style.display=$("#f_psy").checked?"":"none"};$("#f_psy").onchange=psy;psy();
 const newHome=()=>{const h=$("#f_home").value;return h&&h!==(editing&&editing.home_label)?h:""};
 const showHold=()=>{const n=newHome(),h=n&&holdFor(n);$("#f_hold").innerHTML=h?`<div style="border-left:4px solid var(--red);background:#FBEFEF;padding:8px 10px;margin-top:6px"><b>No new placements in this home.</b> ${esc(h.reason)} <span class="small muted">Since ${esc(dshort(h.since))}, marked by ${esc(h.created_name||"leadership")}. Speak with Ms. Orr or Mr. Orr first.</span></div>`:n&&window.placementHoldsLoaded&&!window.placementHoldsLoaded()?`<p class="small" style="margin:6px 0 0">The "No new placements" list could not load. Reload the page to check this home.</p>`:""};
 $("#f_home").onchange=showHold;showHold();
 $("#f_type").onchange=()=>{if($("#f_type").value==="Kinship")$("#f_kin").checked=true};
 $("#f_cancel").onclick=()=>{mode="list";editing=null;draw()};
 $("#f_save").onclick=async()=>{const e=$("#f_err");e.textContent="";
  const q={id:editing?editing.id:"",child_name:$("#f_name").value.trim(),child_dob:$("#f_dob").value,sex:$("#f_sex").value,dfps_id:$("#f_id").value.trim(),county:$("#f_county").value.trim(),
   home_label:$("#f_home").value,placement_date:$("#f_pd").value,sscc:$("#f_sscc").value,service_level:$("#f_lvl").value.trim(),t3c:$("#f_t3c").checked,new_to_care:$("#f_new").checked,
   removal_date:$("#f_new").checked?$("#f_rem").value:"",three_day_needed:$("#f_3d").checked,case_manager:$("#f_cm").value,seven_day_at:$("#f_7").value?new Date($("#f_7").value).toISOString():"",
   cw_name:$("#f_cw").value.trim(),cw_phone:$("#f_cwp").value.trim(),cw_email:$("#f_cwe").value.trim(),cw_sup_name:$("#f_sup").value.trim(),cw_sup_email:$("#f_supe").value.trim()};
  if(!q.child_name||!q.home_label||!q.placement_date){e.textContent="Add the child's name, the home and the placement date.";return}
  if(!q.child_dob){e.textContent="Add the child's date of birth, so the due dates are right.";return}
  if(q.new_to_care&&!q.removal_date){e.textContent="Add the date the child came into care.";return}
  const ex={p_type:$("#f_type").value,p_isp:$("#f_isp").value||null,p_psych:$("#f_psy").checked?($("#f_psyd").value||null):null,p_cans:+((document.querySelector('input[name="f_cans"]:checked')||{}).value||21)};
  if($("#f_psy").checked&&!ex.p_psych){e.textContent="Add the date the psychological evaluation is due, or uncheck it.";return}
  const okE=s=>!s||/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(s);for(const[k,id,who]of [["cw_email","#f_cwe","Caseworker email"],["cw_sup_email","#f_supe","Supervisor email"]]){const b=$(id);b.style.borderColor="";b.removeAttribute("aria-invalid");if(!okE(q[k])){e.textContent=/^[\d\s().+-]+(x\d+)?$/i.test(q[k])?`The "${who}" box has a phone number in it. Put the email address there, or leave it blank.`:`Check the "${who}" box. It needs one full email address, or leave it blank.`;b.style.borderColor="var(--red)";b.setAttribute("aria-invalid","true");b.focus();return}}
  const sendW=!editing&&$("#m_w").checked,sendR=!editing&&$("#m_r").checked;
  if(sendR&&!q.cw_email){e.textContent="Add the caseworker's email, or uncheck the records request.";return}
  {const n=newHome();if(n&&holdFor(n)&&!confirm(`${n} is marked as no new placements. Ms. Orr or Mr. Orr should approve this first. Save this placement anyway?`))return}
  $("#f_save").disabled=true;const{data,error}=await BHC.client().rpc("pl_save",{p:q});$("#f_save").disabled=false;
  if(error){e.textContent="Could not save: "+error.message;return}
  {const x=await BHC.client().rpc("pl_extra",Object.assign({p_id:data},ex));if(x.error)toast("Saved, but the placement type and dates did not save: "+x.error.message)}
  if(editing||$("#f_kin").checked){const k=await BHC.client().rpc("pl_kinship",{p_id:data,p_on:$("#f_kin").checked});if(k.error)toast("Saved, but the kinship setting did not save: "+k.error.message)}
  const ses=await BHC.session();const msgs=[];
  for(const kind of [sendW?"welcome":null,sendR?"records":null].filter(Boolean)){try{const r=await fetch(MAILFN,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({placement_id:data,kind})});const j=await r.json();msgs.push((kind==="welcome"?"Welcome":"Records request")+(j.sent?" sent":" not sent: "+(j.error||"")))}catch(x){msgs.push(kind+" not sent")}}
  toast(["Saved"].concat(msgs).join(". "));mode="list";editing=null;openPl=data;renderPlacements()};
}
})();
