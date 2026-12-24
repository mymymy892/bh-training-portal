/* Staff Dashboard: Help requests sent from the "Need help?" button on family pages, reference links and questionnaires. */
(function(){
let LIST=[],SHOWALL=false;
const c=()=>BHC.client();
const fmtT=t=>t?new Date(t).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"";
async function load(){const r=await c().from("help_requests").select("*").order("created_at",{ascending:false}).limit(300);if(r.error)throw r.error;LIST=r.data||[];window.HELP_COUNT=LIST.filter(x=>x.status==="open").length}
window.helpNeeds=link=>LIST.filter(x=>x.status==="open").map(x=>({k:"help",since:x.created_at,html:`${link("help:",esc(x.name||x.email||"Someone"))}${x.home_label?` (${esc(x.home_label)})`:""}: "${esc(String(x.message).length>110?String(x.message).slice(0,110)+"…":x.message)}"`}));
window.loadHelpCount=async function(){try{await load()}catch(e){window.CNT_BAD=(window.CNT_BAD||0)+1}};
window.renderHelp=async function(){DN.at("help",null,"Help Requests");$("#view").innerHTML=nav("help")+`<div class="card">Loading…</div>`;wireNav();try{await load()}catch(e){$("#view").innerHTML=nav("help")+`<div class="card">Help requests are not set up yet: ${esc(e.message)}</div>`;wireNav();return}draw()};
const device=u=>/iPhone|iPad/.test(u||"")?"iPhone or iPad":/Android/.test(u||"")?"Android phone":/Mac/.test(u||"")?"Mac":/Windows/.test(u||"")?"Windows computer":"";
function draw(){const L=SHOWALL?LIST:LIST.filter(x=>x.status==="open");
 let h=nav("help")+`<h1>Help Requests</h1><p class="muted">Families, applicants and references send these from the "Need help?" button on any family page. Reply here: the person gets an email from Benevolent House, and replies come back to you and Ms. Mashburn.</p>
 <p><label class="chk" style="display:inline-flex;gap:6px"><input type="checkbox" id="hAll" ${SHOWALL?"checked":""}> Show answered requests too</label></p>`;
 h+=L.length?L.map(x=>`<div class="card"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:baseline"><b>${esc(x.name||x.email||"Someone")}</b><span class="small muted">${esc(x.home_label||"")}${x.email&&x.name?" · "+esc(x.email):""}</span><span style="flex:1"></span><span class="small muted">${fmtT(x.created_at)}</span></div>
  <blockquote style="margin:8px 0;padding:10px 14px;border-left:4px solid var(--brown);background:var(--cream);white-space:pre-wrap;overflow-wrap:anywhere">${esc(x.message)}</blockquote>
  <p class="small muted" style="margin:0">Page: ${esc(x.page||"")}${device(x.browser)?" · "+device(x.browser):""}</p>
  ${x.status==="answered"?`<p class="small"><b>Answered ${fmtT(x.answered_at)}${x.answered_by?" by "+esc(x.answered_by):""}:</b> ${esc(x.answer||"(marked handled)")}</p>`:`<textarea id="ha_${x.id}" rows="3" style="width:100%;margin-top:8px" placeholder="Your reply (the person gets this by email)"></textarea><p style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-hr="${x.id}">Send reply</button><button class="btn ghost sm" data-hd="${x.id}">Mark handled without a reply</button></p>`}</div>`).join(""):`<div class="card"><p class="muted">No open help requests.</p></div>`;
 $("#view").innerHTML=h;wireNav();window.scrollTo(0,0);
 $("#hAll").onchange=e=>{SHOWALL=e.target.checked;draw()};
 document.querySelectorAll("[data-hd]").forEach(b=>b.onclick=async()=>{const{error}=await c().from("help_requests").update({status:"answered",answered_at:new Date().toISOString(),answered_by:(await BHC.session()).user.email}).eq("id",+b.dataset.hd);if(error)return toast(error.message);await window.renderHelp()});
 document.querySelectorAll("[data-hr]").forEach(b=>b.onclick=async()=>{const id=+b.dataset.hr;const a=$("#ha_"+id).value.trim();if(a.length<2)return toast("Write your reply first.");b.disabled=true;
  const ses=await BHC.session();const res=await fetch("https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+ses.access_token,apikey:"sb_publishable_Q2sWd7f1pxDzDhpjPBgrZQ_MJolelnk"},body:JSON.stringify({mode:"help_reply",id,answer:a})});
  const j=await res.json().catch(()=>({}));if(!res.ok||!j.sent){b.disabled=false;return toast("Not sent: "+(j.error||res.status))}toast("Reply sent");await window.renderHelp()})}
})();
