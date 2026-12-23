/* Staff Dashboard: Verification Certificates (Dec 18, 2026, Ms. Orr).
   Each verified home's current certificate, in the Benevolent House layout. The family views and prints it from the portal.
   Any change that affects the verification gets a new certificate; the old one is kept as history. */
(function(){
let LIST=[],HOMES=[],Q="";
const c=()=>BHC.client();
const fmt=d=>d?new Date(String(d).slice(0,10)+"T12:00:00").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}):"";
const TYPES=["FOSTER FAMILY HOME","FOSTER AND ADOPTIVE FAMILY HOME","ADOPTIVE HOME","FOSTER FAMILY HOME (KINSHIP)"];
async function load(){const[r,h]=await Promise.all([c().from("home_certificates").select("*").order("id",{ascending:false}),c().from("approved_people").select("home_label,active").not("home_label","is",null)]);
 if(r.error)throw r.error;LIST=r.data||[];HOMES=[...new Set((h.data||[]).filter(x=>x.active).map(x=>x.home_label))].sort()}
window.renderVCerts=async function(pre){DN.at("vcerts",null,"Certificates");$("#view").innerHTML=nav("vcerts")+`<div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){$("#view").innerHTML=nav("vcerts")+`<div class="card">Certificates are not set up yet: ${esc(e.message)}</div>`;wireNav();return}
 draw();if(pre)form(pre)};
function draw(){const q=Q.toLowerCase();const cur=LIST.filter(x=>x.status==="current"&&(!q||(x.home_label+" "+x.family_name).toLowerCase().includes(q)));
 $("#view").innerHTML=nav("vcerts")+`<div class="card"><div class="row" style="align-items:center;gap:10px;flex-wrap:wrap"><h2 style="margin:0;flex:1">Verification Certificates</h2><input id="ctQ" placeholder="Search homes" value="${esc(Q)}" style="max-width:240px"><button class="btn sm" id="ctNew">New certificate</button></div>
 <p class="small muted">Each family sees its current certificate on its portal and can print it. Issue a new one any time something changes that affects the verification, such as capacity, ages, services, an address or a caregiver. The old one is kept below as history.</p>
 <div id="ctForm"></div>
 ${cur.length?`<div class="tscroll"><table class="hometable"><thead><tr><th>Home</th><th>Type</th><th>Capacity</th><th>Issued</th><th></th></tr></thead><tbody>${cur.map(x=>`<tr><td><b>${esc(x.family_name)}</b><div class="small muted">${esc(x.home_label)}</div></td><td class="small">${esc(x.home_type)}</td><td class="small">${esc(x.capacity)}</td><td class="small">${esc(fmt(x.issued_on))}</td>
  <td style="white-space:nowrap"><a class="btn ghost sm" href="/certificate/?id=${x.id}" target="_blank" rel="noopener">View and print</a> <button class="btn ghost sm" data-re="${x.id}">Issue a new one</button></td></tr>`).join("")}</tbody></table></div>`:`<p class="muted">No certificates in the portal yet.</p>`}</div>
 ${LIST.some(x=>x.status==="replaced")?`<div class="card"><h3 style="margin-top:0">History</h3>${LIST.filter(x=>x.status==="replaced").map(x=>`<div class="small" style="padding:6px 0;border-top:1px solid var(--line)"><a href="/certificate/?id=${x.id}" target="_blank" rel="noopener">${esc(x.family_name)}, issued ${esc(fmt(x.issued_on))}</a>${x.reason?` <span class="muted">(${esc(x.reason)})</span>`:""}</div>`).join("")}</div>`:""}`;
 wireNav();$("#ctQ").oninput=e=>{Q=e.target.value;const p=e.target.selectionStart;draw();const n=$("#ctQ");n.focus();n.setSelectionRange(p,p)};
 $("#ctNew").onclick=()=>form({});document.querySelectorAll("[data-re]").forEach(b=>b.onclick=()=>{const x=LIST.find(y=>y.id===+b.dataset.re);form(Object.assign({},x,{reissue:true}))})}
function form(p){const opt=(v,o)=>o.map(t=>`<option ${t===v?"selected":""}>${esc(t)}</option>`).join("");const today=new Date().toISOString().slice(0,10);
 const homes=p.home_label&&!HOMES.includes(p.home_label)?[p.home_label].concat(HOMES):HOMES;
 $("#ctForm").innerHTML=`<div class="card" style="background:#FCFAF6" id="ctF"><h3 style="margin-top:0">${p.reissue?"New certificate for "+esc(p.family_name):"New certificate"}</h3>
 <div class="g2" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px">
 <div><label><b>Home</b></label><select id="cf_h">${homes.map(h=>`<option ${h===p.home_label?"selected":""}>${esc(h)}</option>`).join("")}</select></div>
 <div><label><b>Name on the certificate</b></label><input id="cf_n" value="${esc(p.family_name||"")}" placeholder="Robert and Anna Burnett"></div>
 <div style="grid-column:1/-1"><label><b>Address</b></label><input id="cf_a" value="${esc(p.address||"")}" placeholder="1040 Waverly Drive, Van Alstyne, Texas 75495"></div>
 <div><label><b>Verified as a</b></label><select id="cf_t">${opt(p.home_type||TYPES[0],TYPES.includes(p.home_type)||!p.home_type?TYPES:[p.home_type].concat(TYPES))}</select></div>
 <div><label><b>Capacity</b></label><input id="cf_c" value="${esc(p.capacity||"")}" placeholder="2 children"></div>
 <div><label><b>Ages and gender</b></label><input id="cf_g" value="${esc(p.ages_gender||"")}" placeholder="Boys and girls, ages 0 to 17"></div>
 <div><label><b>Services</b></label><input id="cf_s" value="${esc(p.services||"")}" placeholder="Child Care Services (Basic and Moderate)"></div>
 <div style="grid-column:1/-1"><label><b>Verification dates</b></label><input id="cf_d" value="${esc(p.verification_dates||"")}" placeholder="Initial verification September 30, 2024; amended September 11, 2026"></div>
 <div><label><b>Date issued</b></label><input type="date" id="cf_i" value="${today}"></div>
 <div><label><b>Why (staff only)</b></label><input id="cf_r" value="" placeholder="${p.reissue?"Capacity change":"Initial verification"}"></div></div>
 <p class="small muted">Signed by Tanya J. Orr, MBA, LCPAA, Chief Executive Director. Issuing a new certificate replaces the family's current one in their portal.</p>
 <div class="err" id="cf_e" style="color:var(--red)"></div><div class="row" style="gap:8px"><button class="btn" id="cf_go">Issue certificate</button><button class="btn ghost" id="cf_x">Cancel</button></div></div>`;
 $("#ctF").scrollIntoView({behavior:"smooth",block:"start"});$("#cf_x").onclick=()=>$("#ctForm").innerHTML="";
 $("#cf_go").onclick=async()=>{const v=k=>$("#"+k).value.trim();const need=[["cf_n","the name"],["cf_a","the address"],["cf_c","the capacity"],["cf_g","the ages and gender"],["cf_s","the services"],["cf_d","the verification dates"]].find(x=>!v(x[0]));
  if(need)return $("#cf_e").textContent="Add "+need[1]+".";const b=$("#cf_go");b.disabled=true;
  const{data,error}=await c().rpc("cert_issue",{p_home:v("cf_h"),p_applicant:p.applicant_id||null,p_family:v("cf_n"),p_address:v("cf_a"),p_type:v("cf_t"),p_capacity:v("cf_c"),p_ages:v("cf_g"),p_services:v("cf_s"),p_dates:v("cf_d"),p_issued:v("cf_i")||null,p_reason:v("cf_r")||null});
  if(error){b.disabled=false;$("#cf_e").textContent=error.message;return}BHC.log("certificate_issued",v("cf_h"));toast("Certificate issued. The family can see it now.");await load();draw();window.open("/certificate/?id="+data.id,"_blank","noopener")}}
})();
