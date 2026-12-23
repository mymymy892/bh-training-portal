/* What runs on its own (Dec 23, 2026). Only Ms. Orr sees this page; the database refuses everyone else. */
(function(){
const JOBS={"training-reminders-am":["Training reminders, morning","Emails families and staff about trainings that are due."],"training-reminders-pm":["Training reminders, afternoon","A second pass for anything the morning did not send."],
"caregiver-question-alerts":["Caregiver question alerts","Emails leadership when a caregiver asks a question in a training."],"paperwork-notices-am":["Paperwork notices, morning","Tells Haddie and you what is waiting in Paperwork."],
"paperwork-notices-pm":["Paperwork notices, afternoon","The same check later in the day."],"applicant stalled check":["Applicant check","Points out applicant families that have stopped moving."],"service plan daily countdown":["Service plan countdown","Reminds Haddie when a plan is close to its 5 days."]};
const OWNER="torr@benevolenthouse.org";let ok=false;
window.RUNS_OK=()=>ok;
const t2=x=>x?new Date(x).toLocaleString("en-US",{timeZone:"America/Chicago",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"";
const H=36e5;
function cronTxt(c){const p=String(c).split(" ");if(/^\*\/\d+$/.test(p[0]))return"Every "+p[0].slice(2)+" minutes";if(/^\d+$/.test(p[0])&&/^\d+$/.test(p[1])){const d=new Date(Date.UTC(2026,11,23,+p[1],+p[0]));return(p[4]==="*"?"Every day":"Some days")+", "+d.toLocaleTimeString("en-US",{timeZone:"America/Chicago",hour:"numeric",minute:"2-digit"})}return c}
/* one plain reason, or "" */
function why(x,now){if(x.trouble)return x.trouble;if(!x.enabled)return"Turned off.";if(/FAIL|ERROR|CANCEL/i.test(x.last_status))return"The last run did not finish.";if(x.next_run_at&&now-new Date(x.next_run_at)>30*H)return"It missed its last run.";return""}
function whyJob(j,now){if(!j.active)return"Turned off.";if(j.last&&j.status==="failed")return"The last run did not finish.";const lim=/^\*\//.test(j.schedule)?2*H:30*H;if(j.last&&now-new Date(j.last)>lim)return"It has not run when it should.";return""}
async function load(){const{data,error}=await BHC.client().rpc("auto_view");if(error)throw error;const now=new Date(data.now);
 data.jobs=data.jobs.map(j=>({k:1,name:(JOBS[j.name]||[j.name])[0],what:(JOBS[j.name]||["",""])[1],schedule:cronTxt(j.schedule),last_run_at:j.last,bad:whyJob(j,now)}));
 data.tasks=data.tasks.filter(x=>x.enabled||x.trouble).map(x=>Object.assign(x,{bad:why(x,now)}));
 data.stale=!data.synced||now-new Date(data.synced.at)>30*H;data.n=data.jobs.concat(data.tasks).filter(x=>x.bad).length+(data.stale?1:0);window.RUN_COUNT=data.n;return data}
/* Today page: ask quietly once; only she gets an answer */
window.runsToday=async function(){try{const u=(await BHC.client().auth.getUser()).data.user;if(!u||String(u.email).toLowerCase()!==OWNER)return;const d=await load();ok=true;return d}catch(e){ok=false}};
const card=x=>`<div class="rn${x.bad?" bad":""}"><div><b>${esc(x.name)}</b>${x.bad?` <span class="pill over">Needs a look</span>`:""}${x.needs_computer?` <span class="pill due">Needs your computer on</span>`:""}</div>${x.what?`<p>${esc(x.what)}</p>`:""}${x.bad?`<p class="why"><b>${esc(x.bad)}</b></p>`:""}<p class="small muted">${esc(x.schedule)}${x.last_run_at?". Last ran "+esc(t2(x.last_run_at)):". Has not run yet"}${x.next_run_at&&!x.bad?". Next "+esc(t2(x.next_run_at)):""}.${x.needs?" Uses "+esc(x.needs)+".":""}</p></div>`;
window.renderRuns=async function(){DN.at("runs",null,"What runs on its own");$("#view").innerHTML=nav("runs")+`<div class="card">Loading…</div>`;wireNav();let d;
 try{d=await load();ok=true}catch(e){$("#view").innerHTML=nav("runs")+`<div class="card">This page could not be opened. ${esc(e.message||"")}</div>`;wireNav();return}
 const all=d.jobs.concat(d.tasks),bad=all.filter(x=>x.bad),cloud=d.tasks.filter(x=>!x.needs_computer&&!x.bad),pc=d.tasks.filter(x=>x.needs_computer&&!x.bad),J=d.jobs.filter(x=>!x.bad);
 const by=L=>{const G={};L.forEach(x=>(G[x.area||"Other"]=G[x.area||"Other"]||[]).push(x));return Object.keys(G).sort().map(a=>`<h3>${esc(a)}</h3>`+G[a].map(card).join("")).join("")};
 const sec=(t,p,L,g,o)=>L.length?`<details class="card rs" ${o?"open":""}><summary><b>${t}</b> <span class="muted">(${L.length})</span></summary><p class="muted" style="margin:8px 0">${p}</p>${g?by(L):L.map(card).join("")}</details>`:"";
 $("#view").innerHTML=nav("runs")+`<style>.rn{border-top:1px solid var(--line,#E6DED3);padding:10px 0}.rn p{margin:4px 0}.rn.bad{border-left:5px solid #A33A2A;padding-left:12px}.rn .why{color:#A33A2A}.rs summary{cursor:pointer;font-size:18px}.rs h3{margin:14px 0 4px}</style>
 <h1>What runs on its own</h1><p class="lead">Everything that works without anyone clicking. Only you can see this page.</p>
 <div class="card" style="border-left:5px solid ${d.n?"#A33A2A":"var(--green)"}">${d.n?`<b>${d.n} ${d.n===1?"thing needs":"things need"} a look.</b>`:"<b>Everything is running.</b>"} ${all.length} in all: ${d.jobs.length} inside the portal, ${d.tasks.length} scheduled tasks.
 <p class="small muted" style="margin:6px 0 0">${d.synced?`Scheduled tasks last checked ${esc(t2(d.synced.at))}. They are checked once each morning.`:"The first check of your scheduled tasks has not come in yet."} The portal's own jobs are checked the moment you open this page. This shows that a task ran, not that its work was right.</p>${d.stale&&d.synced?`<p style="color:#A33A2A;margin:6px 0 0"><b>The morning check itself is late, so the scheduled tasks below may be out of date.</b></p>`:""}</div>
 ${bad.length?`<div class="card"><h2 style="margin-top:0">Needs a look</h2>${bad.map(card).join("")}</div>`:""}
 ${sec("Inside the portal","These keep going even if your Claude plan stopped. They do not need your computer.",J,0)}
 ${sec("In the cloud","These run with your computer off. They do need your Claude plan to be active.",cloud,1)}
 ${sec("Needs your computer","These need your computer on, and your Claude plan active. If it is off, the task tells you or waits.",pc,1)}`;wireNav()};
})();
