/* Staff Dashboard: the search box at the top of the menu (Dec 23, 2026, Ms. Orr). It used to find pages only. It now also finds people:
   staff, caregivers, families, children, applicants, new hires, babysitters and frequent visitors, and a child's caseworker.
   It only looks at records the signed-in person can already open (each list follows the same access as its page), and nothing typed here is saved. */
(function(){
const c=()=>BHC.client();let X=null,at=0,busy=null,sel=-1;
const flip=n=>{n=String(n||"").trim();const i=n.indexOf(",");return i<0||/&/.test(n)?n:(n.slice(i+1).trim()+" "+n.slice(0,i).trim()).trim()};
const plain=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/['’]/g,"");
const words=s=>plain(s).split(/[^a-z0-9]+/).filter(Boolean);
/* every word typed must start a word in the record, so "ma" finds Mashburn and "pat w" finds Patricia White */
const hit=(q,hay)=>{const H=words(hay);return q.length>0&&q.every(w=>H.some(h=>h.startsWith(w)))};
const PAGES={navPw:"72-hour plan admission assessment closing summary discharge summary transfer summary addendum documents case notes",navVn:"case notes monthly visit 7-day seven day report post-placement",navSp:"isp individual service plan review transcript meeting",navHb:"holidays office closed calendar dress code pto",navRn:"expiration dates expiring license insurance",navVc:"verification certificate",navAway:"respite travel vacation",navTo:"pto vacation days off",navMail:"email emails sent",navRec:"trainings cpr first aid certificates log",navQs:"caregiver questions",navSet:"permissions access",navApps:"new families homestudy home study",navOb:"new hire",navPl:"placed discharge",navLib:"handouts files",navRuns:"scheduled tasks automatic"};
const get=async(ok,f)=>{if(!ok)return[];try{const r=await f();return r&&r.error?[]:(r&&r.data)||r||[]}catch(e){return[]}};
async function load(){if(X&&Date.now()-at<120000)return X;if(busy)return busy;
 busy=(async()=>{const[pl,ap,hp,hi]=await Promise.all([
  get(area("children"),()=>c().from("placements").select("id,child_name,child_dob,home_label,placement_date,discharge_date,cw_name,cw_sup_name").order("placement_date",{ascending:false}).range(0,4999)),
  get(area("applicants"),()=>c().from("applicants").select("*").range(0,1999)),
  get(area("families"),()=>c().from("home_people").select("id,home_label,name,role").is("ended_at",null).range(0,1999)),
  get(LEAD()||can("onboarding"),()=>c().from("onboarding_hires").select("email,full_name,title,status").range(0,999))]);
  X={pl,ap,hp,hi};at=Date.now();busy=null;return X})();return busy}
const home=h=>homesList().find(x=>x.home===h);
function find(raw){const q=words(raw),out=[],seen=new Set();if(!q.length||raw.trim().length<2)return out;
 const add=(rank,name,sub,go,key)=>{if(seen.has(key))return;seen.add(key);out.push({rank,name,sub,go})};
 const D=X||{pl:[],ap:[],hp:[],hi:[]};
 APPROVED.filter(a=>a.active&&!a.alias_of&&(LEAD()||a.access!=="leadership")).forEach(a=>{const n=a.full_name||a.email;if(!hit(q,n+" "+String(a.email||"").split("@")[0]))return;
  const staff=a.access!=="caregiver",sub=staff?(a.access==="leadership"?"Leadership":a.access==="staff"?"Staff":"New hire"):a.caregiver_type==="Contracted Provider"?"Contractor":"Caregiver"+(a.home_label?", "+a.home_label:"");
  add(staff?0:2,n,sub,()=>{if(can("view_training")&&openPersonBy(a.email,a.full_name||""))return;if(isHomeRow(a)&&area("families")&&home(a.home_label))return homeHistory(home(a.home_label));pFilter=String(a.email||"").toLowerCase();renderPeople()},"p|"+a.email)});
 if(area("families"))homesList().forEach(h=>{if(hit(q,h.home+" "+h.people.map(p=>p.full_name||"").join(" ")))add(1,h.home,"Family, "+h.standing.toLowerCase(),()=>homeHistory(h),"h|"+h.home)});
 const kids=new Map();D.pl.forEach(p=>{const k=words(p.child_name).sort().join(" ")+"|"+(p.child_dob||"");if(!kids.has(k)||(!p.discharge_date&&kids.get(k).discharge_date))kids.set(k,p)});
 kids.forEach((p,k)=>{if(hit(q,p.child_name))add(p.discharge_date?4:1,flip(p.child_name),p.discharge_date?"Child, left care":"Child, in the "+String(p.home_label||"").split(",")[0]+" home",()=>window.openChildFile(p.child_name,p.child_dob||""),"c|"+k)});
 D.ap.forEach(a=>{const w=["withdrawn","closed","declined"].includes(String(a.stage||"").toLowerCase());if(hit(q,[a.home_label,a.name1,a.name2].join(" ")))add(w?4:1,a.home_label,"Applicant file",()=>window.applicantsAt(a.id),"a|"+a.id)});
 D.hi.forEach(h=>{if(h.status==="onboarding"&&hit(q,h.full_name))add(1,h.full_name,"New hire, onboarding",()=>window.onboardingAt(h.email),"o|"+h.email)});
 D.hp.forEach(p=>{if(hit(q,p.name)&&home(p.home_label))add(3,p.name,(p.role||"Helper")+", "+p.home_label,()=>homeHistory(home(p.home_label)),"b|"+plain(p.name)+"|"+p.home_label)});
 const cw=new Map();D.pl.filter(p=>!p.discharge_date).forEach(p=>[[p.cw_name,"Caseworker"],[p.cw_sup_name,"Caseworker's supervisor"]].forEach(([n,r])=>{if(n&&hit(q,n)){const k=plain(n)+"|"+r,o=cw.get(k)||{n,r,L:[]};o.L.push(p);cw.set(k,o)}}));
 cw.forEach((o,k)=>o.L.slice(0,5).forEach(p=>add(3,flip(o.n),o.r+" for "+flip(p.child_name),()=>window.openChildFile(p.child_name,p.child_dob||""),"w|"+k+"|"+p.id)));
 return out.sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name))}
let L=[];
function draw(waiting){const i=document.getElementById("navFind");if(!i)return;const raw=i.value,q=words(raw);let box=document.getElementById("navRes");
 let pages=0;document.querySelectorAll("#sideNav .ng").forEach(g=>{let n=0;g.querySelectorAll("button[id]").forEach(b=>{const m=!raw.trim()||plain(b.dataset.label).includes(plain(raw.trim()))||hit(q,(b.dataset.label||"")+" "+(PAGES[b.id]||""));b.hidden=!m;if(m)n++});g.hidden=!n;pages+=n});
 if(!box){box=document.createElement("div");box.id="navRes";box.setAttribute("role","status");i.after(box)}
 if(raw.trim().length<2){box.innerHTML="";L=[];sel=-1;return}
 const all=find(raw);L=all.slice(0,12);sel=-1;
 box.innerHTML=(L.length?`<div class="ngt">Names</div>`+L.map((r,n)=>`<button type="button" class="nr" data-nr="${n}"><span class="nl">${esc(r.name)}<small>${esc(r.sub)}</small></span></button>`).join("")+(all.length>12?`<p>${all.length-12} more. Keep typing to narrow it down.</p>`:""):waiting?`<p>Looking…</p>`:pages?"":`<p>Nothing found for "${esc(raw.trim())}". Try a first or last name.</p>`)}
const go=n=>{const r=L[n];if(!r)return;document.body.classList.remove("navopen");window.scrollTo(0,0);Promise.resolve().then(r.go).catch(e=>toast("Could not open that. Please try again."))};
document.addEventListener("input",async e=>{if(e.target.id!=="navFind")return;draw(true);if(e.target.value.trim().length<2)return;await load();if(document.getElementById("navFind"))draw(false)});
document.addEventListener("click",e=>{const b=e.target.closest("[data-nr]");if(b)go(+b.dataset.nr)});
document.addEventListener("keydown",e=>{const box=e.target.closest&&e.target.closest("#sideNav");if(!box)return;const all=()=>[...document.querySelectorAll("#navRes [data-nr],#sideNav .ng button[id]")].filter(b=>!b.hidden&&!b.closest("[hidden]"));
 const inBox=e.target.id==="navFind";if(!inBox&&!e.target.matches("[data-nr],.ng button"))return;if(inBox&&!e.target.value.trim())return;
 if(e.key==="Enter"&&inBox){const b=all()[0];if(b){e.preventDefault();b.click()}return}
 if(e.key==="Escape"&&inBox){e.target.value="";draw(false);return}
 if(e.key==="ArrowDown"||e.key==="ArrowUp"){const A=all(),k=A.indexOf(document.activeElement);e.preventDefault();const t=e.key==="ArrowDown"?A[k+1]:k>0?A[k-1]:document.getElementById("navFind");t&&t.focus()}});
})();
