/* Staff Dashboard: everything that used to reach staff by email only, on Needs attention (Ms. Orr, December 23, 2026).
   Haddie: background checks, new household members, uploaded documents, applicant items, walk-through times, prior agency records,
   child care requests, help requests and CLASS updates. Leadership sees these under "With Haddie right now"; one that waits too long also
   shows on leadership's own list as past due. Ms. Orr only: staff time off requests and stalled applications.
   Each page supplies its own items (apNeeds, hpNeeds, rnNeeds, ccNeeds, helpNeeds, toNeeds), so this list always matches the page. */
(function(){
let ITEMS=[],MINE=[],at=0,bad=[];const born=Date.now();
const c=()=>BHC.client(),MAX=6,OWNER="torr@benevolenthouse.org";
const owner=()=>LEAD()&&String((ME&&(ME.email||ME._email))||"").toLowerCase()===OWNER;
const own=a=>LEAD()||area(a,"edit");
/* kind: [label, business days before it is late (null = never)] */
const K={bgc:["Background checks",2],call:["Families to call",4],house:["Household changes",4],docs:["Documents to review",4],items:["Applicant items",4],walk:["Walk-throughs",4],agency:["Prior agency records",0],kin:["Kinship children",4],care:["Child care",4],help:["Help requests",4],cls:["CLASS updates",4],ad:["Adoptions",4],kids:["Children's medical paperwork",4],rf:["Referrals",1],bc:["Adoption broadcasts",1],opn:["Openings",2]};
const waited=t=>window.BIZ&&t?window.BIZ(t):0,late=x=>K[x.k][1]!=null&&!x.info&&waited(x.since)>=K[x.k][1];
/* Dec 28, 2026 (Ms. Orr): the last day before an item is late, shown from the start, so everyone knows what is due when */
const VERB={bgc:"Submit",items:"Review",docs:"Review",kids:"Review",walk:"Answer",help:"Answer",care:"Answer",call:"Call"};
const byDay=k=>{const d=new Date(k+"T12:00:00"),n=d.getDate();return d.toLocaleDateString("en-US",{weekday:"long"})+", "+d.toLocaleDateString("en-US",{month:"long"})+" "+n+(n%100>10&&n%100<14?"th":["th","st","nd","rd"][n%10]||"th")};
const dueBy=x=>{const n=K[x.k][1];if(n==null||n<2||x.info||!x.since||!window.BIZBY||late(x))return"";const k=window.BIZBY(x.since,n-1),t=new Date().toLocaleDateString("en-CA",{timeZone:"America/Chicago"});if(k<t)return"";return `<div class="small"${k===t?' style="color:var(--red)"':""}><b>${VERB[x.k]||"Finish"} by ${k===t?"today":byDay(k)}</b></div>`};
const link=(go,t)=>`<a href="#" data-td="${esc(go)}">${t}</a>`;
async function classNeeds(){const{data,error}=await c().rpc("class_todo");if(error)throw error;
 return(data||[]).filter(t=>t.need_report||!t.paperwork_id).map(t=>({k:"cls",id:t.home+"|"+(t.since||""),home:t.home,since:t.since,html:`${link("paper:",esc(t.home))}: still needs the ${[t.need_date?"date it was updated in CLASS":"",t.need_report?"home verification report":""].filter(Boolean).join(" and the ")}.`}))}
async function load(){bad=[];const fresh=Date.now()-(at||born)<90000;if(!fresh)window.CNT_BAD=0;
 const J=[["applicants",()=>window.apNeeds,window.loadApCount],["renewals",()=>window.rnNeeds,window.loadRnCount],["requests",()=>window.ccNeeds,window.loadCcCount],["requests",()=>window.helpNeeds,window.loadHelpCount],["families",()=>window.hpNeeds],["paperwork",()=>classNeeds],["children",()=>window.adNeeds],["children",()=>window.crNeeds,()=>window.loadCrCount()],["children",()=>window.rfNeeds,()=>window.loadRefCount()]].filter(([a,f])=>own(a)&&f());
 /* the page loads the first four lists as it opens; after that they are read again so a finished item leaves */
 const R=await Promise.allSettled(J.map(async([a,f,l])=>{if(l&&!fresh)await l();return f()(link)}));at=Date.now();
 ITEMS=[];R.forEach(r=>{if(r.status==="fulfilled")ITEMS.push(...(r.value||[]));else bad.push(r.reason)});
 if(window.CNT_BAD)bad.push(new Error("list"));
 MINE=[];if(owner()){MINE.push(...(window.apStalled?window.apStalled(link):[]));if(window.toNeeds)try{MINE.push(...await window.toNeeds(link))}catch(e){bad.push(e)}}}
/* whose job it is, from each home's case manager, so a new person's name shows here without any change to this page */
const whose=L=>[...new Set(L.map(x=>String(window.cmOfHome?window.cmOfHome(x.home):"the case manager").split(/\s+/)[0]))].join(" and ");
const groups=L=>Object.keys(K).map(k=>[k,L.filter(x=>x.k===k).sort((a,b)=>late(b)-late(a)||!!a.info-!!b.info||String(a.since||"").localeCompare(String(b.since||"")))]).filter(g=>g[1].length);
/* the same line keeps the same key every day, so its notes stay with it */
const anTd=x=>x.info&&x.k!=="ad"?"":AN("todo|"+x.k+"|"+((/data-td="([^"]+)"/.exec(x.html)||[])[1]||"")+"|"+(x.id||""),K[x.k][0]+": "+(x.home||x.html.replace(/<[^>]*>/g,"").split(":")[0]),x.since);
const row=(x,btn)=>`<div style="margin-top:6px">${x.html}${late(x)?` <span class="pill over">${x.k==="agency"?"past due":"past due, waiting "+waited(x.since)+" business day"+(waited(x.since)===1?"":"s")}</span>`:""}${btn&&x.btn?" "+x.btn:""}${dueBy(x)}${anTd(x)}</div>`;
/* one entry per kind for the Needs attention list */
window.todoToday=async function(){await load();const out=[];
 if(!LEAD())groups(ITEMS).forEach(([k,L])=>out.push({tag:K[k][0],red:L.some(late),html:L.slice(0,MAX).map(x=>row(x,true)).join("")+(L.length>MAX?`<details style="margin-top:6px"><summary class="small">and ${L.length-MAX} more</summary>${L.slice(MAX).map(x=>row(x,true)).join("")}</details>`:"")}));
 else{groups(ITEMS.filter(late)).forEach(([k,L])=>out.push({tag:K[k][0],red:true,html:`<b style="color:var(--red)">Past due with ${esc(whose(L))}:</b>`+L.slice(0,MAX).map(x=>row(x)).join("")+(L.length>MAX?`<div class="small muted" style="margin-top:6px">and ${L.length-MAX} more</div>`:"")}));
  [["Staff time off","to"],["Stalled applications","stall"]].forEach(([t,k])=>{const L=MINE.filter(x=>x.k===k);if(L.length)out.push({tag:t,red:!!L.find(x=>x.red),html:L.slice(0,MAX).map(x=>`<div style="margin-top:6px">${x.html}</div>`).join("")+(L.length>MAX?`<div class="small muted" style="margin-top:6px">and ${L.length-MAX} more</div>`:"")})})}
 if(LEAD()&&window.adLead)try{const L=await window.adLead(link);if(L.length)out.push({tag:"Adoption billing",red:L.some(x=>x.red),html:L.slice(0,MAX).map(x=>`<div style="margin-top:6px">${x.html}</div>`).join("")+(L.length>MAX?`<div class="small muted" style="margin-top:6px">and ${L.length-MAX} more</div>`:"")})}catch(e){bad.push(e)}
 if(LEAD()&&window.goneLead)try{const L=await window.goneLead(link);if(L.length)out.push({tag:"Google Drive",red:true,html:L.map(x=>`<div style="margin-top:6px">${x.html}</div>`).join("")})}catch(e){bad.push(e)}
 if(own("applicants")&&window.apNew){const N=window.apNew(link);if(N.length)out.unshift({tag:N.length===1?"New applicant":"New applicants",red:false,html:N.map(x=>`<div data-newrow style="margin-top:6px">${x}</div>`).join("")})}
 if(!LEAD()&&window.taskNeeds)try{const k=await window.taskNeeds();if(k)out.unshift(k)}catch(e){bad.push(e)}
 return{out,bad:bad.length}};
/* each case manager's dropdown on leadership's Today page. An item goes to the case manager of its home, and to Haddie when no one is assigned. */
window.todoWith=n=>groups(ITEMS.filter(x=>!window.cmOfHome||window.cmOfHome(x.home).toLowerCase()===String(n).toLowerCase())).map(([k,L])=>[K[k][0],{n:L.length,late:L.filter(late).length,lines:L.map(x=>x.html+(late(x)?` <span class="pill over">${x.k==="agency"?"past due":"past due, "+waited(x.since)+" business day"+(waited(x.since)===1?"":"s")}</span>`:"")+dueBy(x)+anTd(x))}]);
const GO={bgr:async v=>{const[id,k]=v.split("|");await window.applicantsAt(id);const b=document.querySelector(`[data-bgr="${k}"]`);if(b){b.click();b.scrollIntoView({block:"center"})}},rf:()=>window.renderReferrals("new"),bc:()=>window.renderReferrals("ado"),opn:()=>window.renderOpenings(),gone:()=>window.renderGone(),ad:id=>window.adoptionsAt(+id),ap:id=>window.applicantsAt(id),kin:async id=>{await window.applicantsAt(id);const s=document.getElementById("apKids");if(s){s.scrollIntoView({block:"center"});s.focus()}},home:h=>{const x=homesList().find(z=>z.home===h);x?homeHistory(x):toast("That home is not on the list")},care:()=>window.renderChildcare(),help:()=>window.renderHelp(),doc:id=>window.openRenewal(id),rn:()=>window.renderRenewals("attn"),paper:()=>window.renderPaperwork(),to:()=>window.renderTimeoff(),cr:id=>window.renderChildRecs(id)};
/* a call to a family that has gone quiet: what they said is saved on the family's page, then the line leaves the list. Rules: apNeeds in applicants.js */
let cid=0;
document.addEventListener("click",e=>{const b=e.target.closest("[data-call]");if(!b)return;e.preventDefault();const row=b.parentElement;let w=row.querySelector("[data-callf]");if(w){w.querySelector("textarea").focus();return}const i="cl"+(++cid);
 w=document.createElement("div");w.dataset.callf="1";w.className="an-w";w.innerHTML=`<label for="${i}h">How did you reach out?</label><select id="${i}h" style="width:auto;min-height:40px"><option value="">Choose one</option><option>We talked</option><option>Left a voicemail</option><option>Sent a text</option><option>Could not reach them</option></select><label for="${i}" style="margin-top:8px">What did the family say, and what happens next?</label><textarea id="${i}" maxlength="1200"></textarea><div class="small muted" style="margin-top:6px">This is saved on the family's page for all staff. If you talked, the family comes back to this list only if there is still no progress in 14 days. If you did not reach them, they come back in 2 business days.</div><div class="small late" role="alert" style="color:var(--red)"></div><p><button type="button" class="btn sm">Save the call</button> <button type="button" class="btn ghost sm">Cancel</button></p>`;
 row.appendChild(w);const h=w.querySelector("select"),t=w.querySelector("textarea"),er=w.querySelector("[role=alert]"),[sv,cx]=w.querySelectorAll("button");h.focus();cx.onclick=()=>{w.remove();b.focus()};
 sv.onclick=async()=>{er.textContent="";const v=t.value.trim();if(!h.value){er.textContent="Choose how you reached out.";h.focus();return}if(h.value==="We talked"&&v.length<4){er.textContent="Write what the family said.";t.focus();return}sv.disabled=cx.disabled=true;
  try{await window.apCallSave(b.dataset.call,h.value+"."+(v?" "+v:""));toast("Call saved");b.closest("#apCallCard")?window.applicantsAt(b.dataset.call):renderToday()}catch(x){sv.disabled=cx.disabled=false;er.textContent=!x.message||/fetch|network|load failed/i.test(x.message)?"It could not be saved. Check your connection and try again.":x.message}}});
document.addEventListener("click",async e=>{const g=e.target.closest("[data-tmgo]");if(g){e.preventDefault();const[k,i]=g.dataset.tmgo.split(":");k==="pw"?window.renderPaperwork(+i):window.renderPlans(+i);return}
 const a=e.target.closest("[data-td]");if(a){e.preventDefault();const s=a.dataset.td,i=s.indexOf(":");GO[s.slice(0,i)](s.slice(i+1));return}
 const n=e.target.closest("[data-noadd]");if(!n)return;const w=prompt("Why is an addendum not needed? (kept in the history)");if(w===null)return;n.disabled=true;const{error}=await c().rpc("hp_no_addendum",{p_id:n.dataset.noadd,p_note:w});if(error){n.disabled=false;toast(error.message);return}toast("Saved");renderToday()});
})();
