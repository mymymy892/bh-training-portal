/* Staff Dashboard: Renewals. Every tracked expiration date (CPR, auto insurance, pet vaccinations, TB tests) for applicants and verified homes.
   Staff can correct a date or label, or remove a row added by mistake. Families get a reminder 30 days ahead. */
(function(){
let LIST=[],APPS={},Q="",SHOWALL=false;
const c=()=>BHC.client();
const fmt=d=>d?new Date(d+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
async function load(){const[r,a]=await Promise.all([c().from("home_expirations").select("*").is("renewed_by",null).order("expires_on"),c().from("applicants").select("id,home_label,stage")]);if(r.error)throw r.error;LIST=r.data||[];APPS={};(a.data||[]).forEach(x=>APPS[x.id]=x);
 const soon=new Date(Date.now()+30*864e5).toISOString().slice(0,10);window.RN_COUNT=LIST.filter(x=>x.expires_on<=soon).length}
window.loadRnCount=async function(){try{await load()}catch(e){}};
window.renderRenewals=async function(){$("#view").innerHTML=nav("renewals")+`<div class="card">Loading…</div>`;wireNav();try{await load()}catch(e){$("#view").innerHTML=nav("renewals")+`<div class="card">Renewals are not set up yet: ${esc(e.message)}</div>`;wireNav();return}draw()};
function draw(){const today=new Date().toISOString().slice(0,10),soon=new Date(Date.now()+30*864e5).toISOString().slice(0,10);const q=Q.toLowerCase();
 const who=x=>x.home_label||(APPS[x.applicant_id]?APPS[x.applicant_id].home_label+" (applicant)":"");
 const L=LIST.filter(x=>(SHOWALL||x.expires_on<=new Date(Date.now()+90*864e5).toISOString().slice(0,10))&&(!q||(who(x)+" "+x.label).toLowerCase().includes(q)));
 const st=x=>x.expires_on<today?'<span class="pill" style="background:#FBE0E0;color:var(--red)">Expired</span>':x.expires_on<=soon?'<span class="pill" style="background:#FFF1C9;color:#6B4E00">Within 30 days</span>':'<span class="pill ok">Current</span>';
 let h=nav("renewals")+`<h1>Renewals</h1><p class="muted">CPR cards, auto insurance, pet vaccinations and TB tests for every applicant and verified home. Families get a reminder email 30 days before a date and upload the renewal from the portal. Fix a typo with Edit.</p>
 <p style="display:flex;gap:12px;flex-wrap:wrap;align-items:center"><input id="rnQ" placeholder="Search a family or item" value="${esc(Q)}" style="min-width:240px"><label class="chk" style="display:inline-flex;gap:6px"><input type="checkbox" id="rnAll" ${SHOWALL?"checked":""}> Show everything, not just the next 90 days</label></p>`;
 h+=L.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Family</th><th>Item</th><th>Date</th><th>Status</th><th></th></tr></thead><tbody>${L.map(x=>`<tr><td>${esc(who(x))}</td><td>${esc(x.label)}${x.file_path?` <a href="#" data-rf="${esc(x.file_path)}">file</a>`:""}</td><td>${fmt(x.expires_on)}${x.reminded_at?'<div class="small muted">reminded</div>':""}</td><td>${st(x)}</td><td style="white-space:nowrap"><button class="btn ghost sm" data-re="${x.id}">Edit</button> <button class="btn ghost sm" data-rx="${x.id}">Remove</button></td></tr>`).join("")}</tbody></table></div>`:`<div class="card"><p class="muted">Nothing due in the next 90 days.</p></div>`;
 h+=`<div id="rnPanel"></div>`;$("#view").innerHTML=h;wireNav();
 $("#rnQ").oninput=e=>{Q=e.target.value;const p=e.target.selectionStart;draw();const n=$("#rnQ");n.focus();n.setSelectionRange(p,p)};$("#rnAll").onchange=e=>{SHOWALL=e.target.checked;draw()};
 document.querySelectorAll("[data-rf]").forEach(a=>a.onclick=async e=>{e.preventDefault();const{data,error}=await c().storage.from("family-docs").createSignedUrl(a.dataset.rf,600);if(error)return toast("Could not open the file");window.open(data.signedUrl,"_blank","noopener")});
 document.querySelectorAll("[data-rx]").forEach(b=>b.onclick=async()=>{if(!confirm("Remove this item? Use this only for a row added by mistake, such as a pet the family no longer has."))return;const{error}=await c().rpc("exp_remove",{p_id:+b.dataset.rx});if(error)return toast(error.message);toast("Removed");await window.renderRenewals()});
 document.querySelectorAll("[data-re]").forEach(b=>b.onclick=()=>window.editExpiration(+b.dataset.re,LIST.find(x=>x.id===+b.dataset.re),"#rnPanel",()=>window.renderRenewals()))}
/* shared editor: also used from an applicant's file */
window.editExpiration=function(id,x,where,after){if(!x)return;$(where).innerHTML=`<div class="card" id="rnEdit"><h2 style="margin-top:0">Edit: ${esc(x.label)}</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px"><div><label for="rnL"><b>What it is</b></label><input id="rnL" style="width:100%" value="${esc(x.label)}"></div><div><label for="rnD"><b>Date</b></label><input id="rnD" type="date" style="width:100%" value="${esc(x.expires_on)}"></div></div><p class="small" id="rnErr" style="color:var(--red)"></p><p><button class="btn" id="rnSave">Save</button> <button class="btn ghost" id="rnX">Cancel</button></p></div>`;
 $("#rnEdit").scrollIntoView({behavior:"smooth"});$("#rnX").onclick=()=>$(where).innerHTML="";
 $("#rnSave").onclick=async()=>{const{error}=await c().rpc("exp_edit",{p_id:id,p_label:$("#rnL").value.trim(),p_expires:$("#rnD").value||null});if(error)return $("#rnErr").textContent=error.message;BHC.log("expiration_edit",x.label);toast("Saved");after&&after()}};
})();
