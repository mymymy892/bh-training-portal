/* Staff Dashboard: Back (Dec 23, 2026, Ms. Orr). The dashboard is one web page that redraws itself, so the browser's Back button
   used to leave it. Each screen now tells DN where it is; DN keeps the trail, so the browser's Back and Forward buttons and the
   Back button at the top of the page both move one screen at a time. Coming back from another portal page, or refreshing,
   returns to the same screen. The trail can hold a family's or child's name, so it is kept only in this browser tab (never in the
   web address or the browser's history) and is erased at sign-out. */
(function(){
const SK="bh_dash_trail";let E={};
let cur=null,ignore=false,typed=false,ys={},mine="",settle=0;
const key=s=>s.k+"|"+(s.id==null?"":s.id);
const R={
 today:()=>renderToday(),homes:()=>renderHomes(),records:()=>renderList(),people:()=>renderPeople(),forms:()=>renderForms(),sites:()=>renderSites(),questions:()=>showQuestions(),group:()=>renderGroup(),sign2759:()=>cosign2759(),
 person:id=>PEOPLE.some(p=>p.id===id)?renderPerson(id):renderList(),
 home:id=>{const x=homesList().find(h=>h.home===id);return x?homeHistory(x):renderHomes()},
 homelogs:id=>renderHomeLogs(id),
 children:()=>window.renderChildren(),child:id=>window.openChildKey(id),
 checkin:id=>window.renderCheckin(id||undefined),adoptions:()=>window.renderAdoptions(),adoption:id=>window.adoptionsAt(id),
 placements:()=>window.placementsAt(null),placement:id=>window.placementsAt(id),
 applicants:()=>window.applicantsAt(null),applicant:id=>window.applicantsAt(id),
 onboarding:()=>window.onboardingAt(null),hire:id=>window.onboardingAt(id),
 paperwork:()=>window.renderPaperwork(),paper:id=>window.renderPaperwork(id),
 visits:()=>window.renderVisits(),cpr:()=>window.renderCpr(),plans:()=>window.renderPlans(),plan:id=>window.renderPlans(id),
 renewals:()=>window.renderRenewals(),send:id=>window.renderSend(id),vcerts:()=>window.renderVCerts(),childcare:()=>window.renderChildcare(),help:()=>window.renderHelp(),away:()=>window.renderAway(),
 timeoff:()=>window.renderTimeoff(),news:()=>window.renderNews(),mail:()=>window.renderMail(),library:()=>window.renderLibrary(),activity:()=>window.showActivity(),settings:()=>window.renderSettings(),runs:()=>window.renderRuns()};
const here=()=>location.pathname+location.search;
const save=()=>{try{sessionStorage.setItem(SK,JSON.stringify(E))}catch(e){}};
const put=(n,push)=>{E[n.i]=n;if(push)Object.keys(E).forEach(z=>{if(+z>n.i)delete E[z]});save();history[push?"pushState":"replaceState"]({bh:1,i:n.i,u:mine},"",here())};
const entry=st=>st&&st.bh?E[st.i]||{i:st.i,k:"today",id:null,label:"Today",trail:[]}:null;
const settleForm=s=>s.t?Object.assign({},s,{t:0,k:s.up.k,id:s.up.id}):s;
function btn(){const b=document.getElementById("dashBack");if(!b)return;const t=((cur&&cur.trail)||[]).filter(x=>x[0]!==key(cur));const p=t[t.length-1];
 b.parentNode.hidden=!p||!cur.i;if(p)b.textContent="\u2190 Back to "+p[1]}
/* a screen calls this as it opens. transient: an edit form or a print view, which is not kept once you leave it. */
function at(k,id,label,transient){try{
 const n={k,id:id==null?null:id,label:String(label||"the last page").slice(0,60)};
 if(cur&&key(cur)===key(n)&&!transient){if(cur.label!==n.label){cur.label=n.label;put(cur)}return}
 typed=false;
 if(transient)n.up=cur?(cur.up||{k:cur.k,id:cur.id}):{k:"today",id:null},n.t=1;
 if(!cur){n.i=0;n.trail=[];put(n)}
 else if(cur.t){n.i=cur.i;n.trail=cur.trail;put(n)}
 else{n.i=cur.i+1;n.trail=cur.trail.concat([[key(cur),cur.label]]).slice(-20);Object.keys(ys).forEach(z=>{if(+z>=n.i)delete ys[z]});put(n,true)}
 cur=n;btn()}catch(e){console.warn("back",e)}}
function open(s){const t=s;const f=R[t.k]||R.today;try{pageLandscape(false)}catch(e){}
 const y=ys[s.i]||0,run=++settle;Promise.resolve().then(()=>f(t.id)).catch(e=>console.warn("back",e));
 /* put the page back where it was scrolled, once it has loaded, unless the person has started scrolling */
 if(y){let n=0;const stop=()=>{settle++};["wheel","touchstart","keydown","mousedown"].forEach(ev=>addEventListener(ev,stop,{once:true,passive:true}));
  const tick=()=>{if(run!==settle)return;if(document.documentElement.scrollHeight>=y+innerHeight*.7){window.scrollTo(0,y)}if(++n<25)setTimeout(tick,120)};setTimeout(tick,60)}}
addEventListener("scroll",()=>{if(cur&&!ignore)ys[cur.i]=window.scrollY},{passive:true});
document.addEventListener("input",e=>{if(cur&&cur.t&&e.target.closest&&e.target.closest("#view"))typed=true},true);
addEventListener("popstate",e=>{const s=entry(e.state);if(ignore){ignore=false;return}if(!cur)return;
 if(!s){put(cur);return}
 const paper=window.paperworkDirty&&window.paperworkDirty();
 if((paper||(cur.t&&typed))&&!confirm("You have changes that are not saved. Leave without saving?")){ignore=true;history.go(cur.i-s.i);return}
 if(paper)window.paperworkDrop();typed=false;const from=cur,dir=s.i<from.i?-1:1;
 if(key(s)===key(from)&&!s.t&&!from.t){cur=s;if(s.i>0||dir>0)history.go(dir);else btn();return}
 cur=settleForm(s);if(s.t)put(cur);btn();open(cur)});
function restore(){mine=(typeof ME!=="undefined"&&ME&&ME.id)||"";const st=history.state;try{E=JSON.parse(sessionStorage.getItem(SK)||"{}")}catch(e){E={}}const n=(performance.getEntriesByType("navigation")[0]||{}).type;
 if(!st||!st.bh||st.u!==mine||!mine||!E[st.i]||!(n==="back_forward"||n==="reload")){E={};return false}const s=E[st.i];
 cur=settleForm(s);put(cur);btn();open(cur);return true}
try{history.scrollRestoration="manual"}catch(e){}
document.addEventListener("click",e=>{if(e.target.closest("#dashBack")){e.preventDefault();history.back()}
 const h=e.target.closest("#dashHome");if(h){const t=document.getElementById("navToday");if(t){e.preventDefault();t.click()}}});
if(window.BHC&&BHC.signOut){const so=BHC.signOut;BHC.signOut=function(){E={};try{sessionStorage.removeItem(SK)}catch(e){}return so.apply(BHC,arguments)}}
window.DN={at,restore,who:()=>{mine=(typeof ME!=="undefined"&&ME&&ME.id)||""}};
})();
