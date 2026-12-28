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
const K={bgc:["Background checks",2],house:["Household changes",4],docs:["Documents to review",4],items:["Applicant items",4],walk:["Walk-throughs",4],agency:["Prior agency records",0],kin:["Kinship children",4],care:["Child care",4],help:["Help requests",4],cls:["CLASS updates",4],ad:["Adoptions",4],kids:["Children's medical paperwork",4],rf:["Referrals",1],opn:["Openings",2]};
const waited=t=>window.BIZ&&t?window.BIZ(t):0,late=x=>K[x.k][1]!=null&&!x.info&&waited(x.since)>=K[x.k][1];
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
const groups=L=>Object.keys(K).map(k=>[k,L.filter(x=>x.k===k).sort((a,b)=>late(b)-late(a)||!!a.info-!!b.info||String(a.since||"").localeCompare(String(b.since||"")))]).filter(g=>g[1].length);
/* the same line keeps the same key every day, so its notes stay with it */
const anTd=x=>x.info&&x.k!=="ad"?"":AN("todo|"+x.k+"|"+((/data-td="([^"]+)"/.exec(x.html)||[])[1]||"")+"|"+(x.id||""),K[x.k][0]+": "+(x.home||x.html.replace(/<[^>]*>/g,"").split(":")[0]),x.since);
const row=(x,btn)=>`<div style="margin-top:6px">${x.html}${late(x)?` <span class="pill over">${x.k==="agency"?"past due":"past due, waiting "+waited(x.since)+" business days"}</span>`:""}${btn&&x.btn?" "+x.btn:""}${anTd(x)}</div>`;
/* one entry per kind for the Needs attention list */
window.todoToday=async function(){await load();const out=[];
 if(!LEAD())groups(ITEMS).forEach(([k,L])=>out.push({tag:K[k][0],red:L.some(late),html:L.slice(0,MAX).map(x=>row(x,true)).join("")+(L.length>MAX?`<details style="margin-top:6px"><summary class="small">and ${L.length-MAX} more</summary>${L.slice(MAX).map(x=>row(x,true)).join("")}</details>`:"")}));
 else{groups(ITEMS.filter(late)).forEach(([k,L])=>out.push({tag:K[k][0],red:true,html:`<b style="color:var(--red)">Past due with Haddie:</b>`+L.slice(0,MAX).map(x=>row(x)).join("")+(L.length>MAX?`<div class="small muted" style="margin-top:6px">and ${L.length-MAX} more</div>`:"")}));
  [["Staff time off","to"],["Stalled applications","stall"]].forEach(([t,k])=>{const L=MINE.filter(x=>x.k===k);if(L.length)out.push({tag:t,red:!!L.find(x=>x.red),html:L.slice(0,MAX).map(x=>`<div style="margin-top:6px">${x.html}</div>`).join("")+(L.length>MAX?`<div class="small muted" style="margin-top:6px">and ${L.length-MAX} more</div>`:"")})})}
 if(LEAD()&&window.adLead)try{const L=await window.adLead(link);if(L.length)out.push({tag:"Adoption billing",red:L.some(x=>x.red),html:L.slice(0,MAX).map(x=>`<div style="margin-top:6px">${x.html}</div>`).join("")+(L.length>MAX?`<div class="small muted" style="margin-top:6px">and ${L.length-MAX} more</div>`:"")})}catch(e){bad.push(e)}
 if(LEAD()&&window.goneLead)try{const L=await window.goneLead(link);if(L.length)out.push({tag:"Google Drive",red:true,html:L.map(x=>`<div style="margin-top:6px">${x.html}</div>`).join("")})}catch(e){bad.push(e)}
 if(own("applicants")&&window.apNew){const N=window.apNew(link);if(N.length)out.unshift({tag:N.length===1?"New applicant":"New applicants",red:false,html:N.map(x=>`<div data-newrow style="margin-top:6px">${x}</div>`).join("")})}
 if(!LEAD()&&window.taskNeeds)try{const k=await window.taskNeeds();if(k)out.unshift(k)}catch(e){bad.push(e)}
 return{out,bad:bad.length}};
/* each case manager's dropdown on leadership's Today page. An item goes to the case manager of its home, and to Haddie when no one is assigned. */
window.todoWith=n=>groups(ITEMS.filter(x=>!window.cmOfHome||window.cmOfHome(x.home).toLowerCase()===String(n).toLowerCase())).map(([k,L])=>[K[k][0],{n:L.length,late:L.filter(late).length,lines:L.map(x=>x.html+(late(x)?` <span class="pill over">${x.k==="agency"?"past due":"past due, "+waited(x.since)+" business days"}</span>`:"")+anTd(x))}]);
const GO={rf:()=>window.renderReferrals("new"),opn:()=>window.renderOpenings(),gone:()=>window.renderGone(),ad:id=>window.adoptionsAt(+id),ap:id=>window.applicantsAt(id),kin:async id=>{await window.applicantsAt(id);const s=document.getElementById("apKids");if(s){s.scrollIntoView({block:"center"});s.focus()}},home:h=>{const x=homesList().find(z=>z.home===h);x?homeHistory(x):toast("That home is not on the list")},care:()=>window.renderChildcare(),help:()=>window.renderHelp(),doc:id=>window.openRenewal(id),rn:()=>window.renderRenewals("attn"),paper:()=>window.renderPaperwork(),to:()=>window.renderTimeoff(),cr:id=>window.renderChildRecs(id)};
document.addEventListener("click",async e=>{const g=e.target.closest("[data-tmgo]");if(g){e.preventDefault();const[k,i]=g.dataset.tmgo.split(":");k==="pw"?window.renderPaperwork(+i):window.renderPlans(+i);return}
 const a=e.target.closest("[data-td]");if(a){e.preventDefault();const s=a.dataset.td,i=s.indexOf(":");GO[s.slice(0,i)](s.slice(i+1));return}
 const n=e.target.closest("[data-noadd]");if(!n)return;const w=prompt("Why is an addendum not needed? (kept in the history)");if(w===null)return;n.disabled=true;const{error}=await c().rpc("hp_no_addendum",{p_id:n.dataset.noadd,p_note:w});if(error){n.disabled=false;toast(error.message);return}toast("Saved");renderToday()});
})();
