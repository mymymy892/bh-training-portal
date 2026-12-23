/* Staff Dashboard: News and Updates. Items come from /news/news.json (posted every Monday). Each staff member marks
   "I read this"; leadership sees who has and has not read each update. */
(function(){
let NEWS=[],MYREADS=new Set(),ALLREADS=[],MYID=null,showAll=false;
const CAT={dfps:"DFPS",licensing:"HHSC Licensing",t3c:"T3C",sscc:"SSCC",law:"Laws and rules",local:"North Texas",bh:"Benevolent House",training:"Training"};
const fmtD=s=>s?new Date(String(s).slice(0,10)+"T12:00").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"}):"";
const ord=n=>{const s=["th","st","nd","rd"],v=n%100;return n+(s[(v-20)%10]||s[v]||s[0])};
const dueTxt=s=>{const d=new Date(String(s).slice(0,10)+"T12:00");const wd=d.toLocaleDateString("en-US",{weekday:"long"})+", "+d.toLocaleDateString("en-US",{month:"long"});return d.getFullYear()!==new Date().getFullYear()?wd+" "+d.getDate()+", "+d.getFullYear():wd+" "+ord(d.getDate())};
const isLead=()=>typeof ME!=="undefined"&&ME&&ME.role==="leadership";
window.NEWS_UNREAD=0;
window.loadNews=async function(){
 try{const r=await fetch("../news/news.json?v="+Date.now(),{cache:"no-store"});const j=await r.json();NEWS=(j.items||[]).filter(n=>n&&n.title&&/^[a-z0-9-]{3,80}$/.test(n.id||""))}catch(e){NEWS=[];toast("Could not load the updates. Please refresh.")}
 if(!isLead())NEWS=NEWS.filter(n=>n.audience!=="leadership");
 try{const s=await BHC.session();MYID=s&&s.user&&s.user.id}catch(e){}
 const ids=NEWS.map(n=>n.id);let data=[],error=null;for(let i=0;i<ids.length&&!error;i+=100){const r=await BHC.client().from("news_reads").select("news_id,user_id,read_at").in("news_id",ids.slice(i,i+100)).range(0,9999);if(r.error)error=r.error;else data=data.concat(r.data||[])}if(error){toast("Could not load which updates you have read. Please refresh.")}ALLREADS=data||[];
 MYREADS=new Set(ALLREADS.filter(r=>r.user_id===MYID).map(r=>r.news_id));
 window.NEWS_UNREAD=NEWS.filter(n=>!MYREADS.has(n.id)).length};
function staffList(){const ap=typeof APPROVED!=="undefined"?APPROVED:[],pp=typeof PEOPLE!=="undefined"?PEOPLE:[];
 const lc=s=>(s||"").toLowerCase();
 return ap.filter(a=>a.active&&!a.alias_of&&(a.access==="staff"||a.access==="leadership")).map(a=>{const emails=[lc(a.email)].concat(ap.filter(x=>lc(x.alias_of)===lc(a.email)).map(x=>lc(x.email)));const ps=pp.filter(x=>emails.includes(lc(x.email)));return{name:a.full_name||(ps[0]&&ps[0].full_name)||a.email,ids:ps.map(x=>x.id),lead:a.access==="leadership"}})}

window.renderNews=async function(){DN.at("news",null,"News");
 $("#view").innerHTML=nav("news")+`<div class="card">Loading…</div>`;wireNav();
 await window.loadNews();draw()};
function draw(){
 const list=NEWS.slice().sort((a,b)=>(MYREADS.has(a.id)-MYREADS.has(b.id))||String(b.date).localeCompare(String(a.date)));
 const shown=showAll?list:list.filter((n,i)=>!MYREADS.has(n.id)||i<25);
 const staff=isLead()?staffList():[];
 $("#view").innerHTML=nav("news")+`<style>.nw{border-left:5px solid var(--line)}.nw.new{border-left-color:var(--gold,#C9A227)}.nw h2{margin:.2rem 0 .3rem;font-size:1.2rem}.nwm{font-size:.85rem;color:var(--muted)}.nwb{margin:.5rem 0}.nwa{background:#FFF4D6;border-radius:8px;padding:8px 12px;margin:.5rem 0}</style>
 <h1>News and Updates</h1><p class="lead">What changed this week for Texas foster care and for Benevolent House, in plain words. Read each one and select "I read this" so leadership knows the whole team is current. New items are posted every Monday.</p>
 ${window.NEWS_UNREAD?`<p><b>${window.NEWS_UNREAD} new for you.</b></p>`:`<p class="muted">You are all caught up.</p>`}
 ${shown.length?shown.map(n=>{const mine=MYREADS.has(n.id);const rd=ALLREADS.filter(r=>r.news_id===n.id);
  const who=isLead()?(()=>{const ids=new Set(rd.map(r=>r.user_id));const who2=n.audience==="leadership"?staff.filter(s=>s.lead):staff;const not=who2.filter(s=>!s.ids.some(i=>ids.has(i))).map(s=>s.name);return `<p class="nwm">Read by ${who2.length-not.length} of ${who2.length} ${n.audience==="leadership"?"leaders":"staff"}${not.length?`. Not yet: ${esc(not.join(", "))}`:". Everyone has read it."}</p>`})():"";
  return `<article class="card nw ${mine?"":"new"}"><div class="nwm">${esc(CAT[n.category]||n.category||"Update")} · ${esc(fmtD(n.date))}${n.audience==="leadership"?" · Leadership only":""}${mine?"":" · <b>New</b>"}</div>
  <h2>${esc(n.title)}</h2>${n.who?`<div class="nwm"><b>Who it affects:</b> ${esc(n.who)}</div>`:""}
  <div class="nwb"><b>What it's about:</b> ${esc(n.summary)}</div>
  ${n.means?`<div class="nwb"><b>What it means for us:</b> ${esc(n.means)}</div>`:""}
  ${n.action?`<div class="nwa"><b>What to do:</b> ${esc(n.action)}${n.action_by?` <b>By ${esc(dueTxt(n.action_by))}.</b>`:""}</div>`:""}
  <p style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${n.source_url&&/^https:\/\//.test(n.source_url)?`<a class="btn ghost sm" href="${esc(n.source_url)}" target="_blank" rel="noopener">${n.button?esc(n.button):"Read the original"+(n.source_label?": "+esc(n.source_label):"")}</a>`:""}
  ${mine?`<span class="pill ok">You read this</span>`:`<button class="btn sm" data-read="${esc(n.id)}">I read this</button>`}</p>${who}</article>`}).join(""):`<div class="card">No updates posted yet.</div>`}
 ${!showAll&&shown.length<list.length?`<p><button class="btn ghost" id="nwAll">Show older updates</button></p>`:""}`;
 wireNav();
 $("#nwAll")&&($("#nwAll").onclick=()=>{showAll=true;draw()});
 document.querySelectorAll("[data-read]").forEach(b=>b.onclick=async()=>{b.disabled=true;const{error}=await BHC.client().rpc("news_read",{p_id:b.dataset.read});if(error){b.disabled=false;toast("Could not save. Please try again.");return}
  MYREADS.add(b.dataset.read);if(!ALLREADS.some(r=>r.news_id===b.dataset.read&&r.user_id===MYID))ALLREADS.push({news_id:b.dataset.read,user_id:MYID,read_at:new Date().toISOString()});window.NEWS_UNREAD=NEWS.filter(n=>!MYREADS.has(n.id)).length;toast("Thank you");draw();const nx=document.querySelector("[data-read]");(nx||document.querySelector("h1")).focus&&(nx?nx.focus():null)});
}
})();
