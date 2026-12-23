/* Staff Dashboard: Contracts and Manuals library. Every contract, standard and provider manual in one place, with its version
   date and when someone last confirmed it is still current. Uploading a new version keeps the old one as history. */
(function(){
let DOCS=[],openHist=null,adding=null;
const CATS=["DFPS contract","Minimum Standards and rules","T3C","SSCC provider manual","SSCC guides, forms and contacts","Benevolent House contract","Benevolent House policies","Other"];
const fmtD=s=>s?new Date(String(s).slice(0,10)+"T12:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
const ago=t=>{if(!t)return null;return Math.floor((Date.now()-new Date(t))/864e5)};
const who=id=>{if(!id)return"initial setup";const p=(typeof PEOPLE!=="undefined"?PEOPLE:[]).find(x=>x.id===id);return p?p.full_name:"a staff member"};
const slug=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,60)||"doc";
window.renderLibrary=async function(){DN.at("library",null,"Library");
 $("#view").innerHTML=nav("library")+`<div class="card">Loading…</div>`;wireNav();
 const{data,error}=await BHC.client().from("library_docs").select("*").order("uploaded_at",{ascending:false});
 if(error){$("#view").innerHTML=nav("library")+`<div class="card">Could not load: ${esc(error.message)}</div>`;wireNav();return}
 DOCS=data||[];draw()};
function draw(){
 const cur=DOCS.filter(d=>d.is_current);const by={};cur.forEach(d=>(by[d.category]=by[d.category]||[]).push(d));
 const cats=CATS.filter(c=>by[c]).concat(Object.keys(by).filter(c=>!CATS.includes(c)));
 const stale=cur.filter(d=>(ago(d.checked_at)??999)>90).length;
 $("#view").innerHTML=nav("library")+`<h1>Contracts and Manuals</h1><p class="lead">The current version of every contract, standard and manual we follow. Uploading a new version keeps the old one as history, so we can always show what a rule said at the time. If you check a document and it is still the newest version, select "Still current".</p>
 ${stale?`<p><span class="pill over">${stale} not checked in the last 90 days</span></p>`:""}
 <p><button class="btn" id="libNew">Add a document</button></p><div id="libForm"></div>
 ${cats.length?cats.map(c=>`<h2>${esc(c)}</h2><div class="tscroll"><table class="hometable"><thead><tr><th>Document</th><th>Version</th><th>Last checked</th><th></th></tr></thead><tbody>${by[c].sort((a,b)=>a.title.localeCompare(b.title)).map(d=>{const a=ago(d.checked_at);const hist=DOCS.filter(x=>x.doc_key===d.doc_key&&!x.is_current);
  return `<tr><td><b>${esc(d.title)}</b>${d.issuer?`<br><span class="small muted">${esc(d.issuer)}</span>`:""}${d.notes?`<br><span class="small">${esc(d.notes)}</span>`:""}</td>
  <td>${d.version_date?esc(fmtD(d.version_date)):"<span class='muted'>not dated</span>"}</td>
  <td class="small">${d.checked_at?`${esc(fmtD(d.checked_at))} by ${esc(who(d.checked_by))}${a>90?` <span class="pill over">${a} days ago</span>`:""}`:"never"}</td>
  <td><span style="display:flex;gap:6px;flex-wrap:wrap">${d.file_path?`<button class="btn sm" data-open="${esc(d.file_path)}">Open</button>`:""}${d.source_url&&/^https:\/\//.test(d.source_url)?`<a class="btn ${d.file_path?"ghost ":""}sm" href="${esc(d.source_url)}" target="_blank" rel="noopener">${d.file_path?"Source page":"Open"}</a>`:""}
   <button class="btn ghost sm" data-chk="${d.id}">Still current</button><button class="btn ghost sm" data-ver="${esc(d.doc_key)}">Upload new version</button>${hist.length?`<button class="btn ghost sm" data-hist="${esc(d.doc_key)}" aria-expanded="${openHist===d.doc_key}">History (${hist.length})</button>`:""}</span>
   ${openHist===d.doc_key?`<div class="small" style="margin-top:6px">${hist.map(h=>`<div>${esc(fmtD(h.version_date)||"not dated")}, added ${esc(fmtD(h.uploaded_at))} by ${esc(who(h.uploaded_by))} ${h.file_path?`<button class="btn ghost sm" data-open="${esc(h.file_path)}">Open</button>`:""}${/^https:\/\//.test(h.source_url||"")&&h.source_url?` <a href="${esc(h.source_url)}" target="_blank" rel="noopener">link</a>`:""}</div>`).join("")}</div>`:""}</td></tr>`}).join("")}</tbody></table></div>`).join(""):`<div class="card">No documents yet. Select "Add a document" to start.</div>`}`;
 wireNav();
 $("#libNew").onclick=()=>{adding={};form()};
 document.querySelectorAll("[data-ver]").forEach(b=>b.onclick=()=>{adding=DOCS.find(x=>x.doc_key===b.dataset.ver&&x.is_current)||{};form()});
 document.querySelectorAll("[data-hist]").forEach(b=>b.onclick=()=>{openHist=openHist===b.dataset.hist?null:b.dataset.hist;draw()});
 document.querySelectorAll("[data-chk]").forEach(b=>b.onclick=async()=>{const{error}=await BHC.client().rpc("lib_check",{p_id:+b.dataset.chk});if(error){toast(error.message);return}toast("Thank you. Marked as checked today.");renderLibrary()});
 document.querySelectorAll("[data-open]").forEach(b=>b.onclick=async()=>{const w=window.open("","_blank");const{data,error}=await BHC.client().storage.from("library").createSignedUrl(b.dataset.open,600);if(error||!data){if(w)w.close();toast("Could not open the file");return}w.opener=null;w.location=data.signedUrl});
}
function form(){
 const d=adding||{};const isVer=!!d.doc_key;
 $("#libForm").innerHTML=`<div class="card"><h2 style="margin-top:0">${isVer?"Upload a new version: "+esc(d.title):"Add a document"}</h2><div class="pgrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px 16px">
  <div><label for="l_t"><b>Title</b></label><input id="l_t" value="${esc(d.title||"")}" style="width:100%"></div>
  <div><label for="l_c"><b>Kind of document</b></label><select id="l_c" style="width:100%">${(d.category&&!CATS.includes(d.category)?[d.category]:[]).concat(CATS).map(c=>`<option ${d.category===c?"selected":""}>${esc(c)}</option>`).join("")}</select></div>
  <div><label for="l_i"><b>From (DFPS, HHSC, TFCN...)</b></label><input id="l_i" value="${esc(d.issuer||"")}" style="width:100%"></div>
  <div><label for="l_v"><b>Version date printed on it</b></label><input id="l_v" type="date" style="width:100%"></div>
  <div><label for="l_f"><b>File (PDF, Word or Excel)</b></label><input id="l_f" type="file" accept=".pdf,.doc,.docx,.xlsx"></div>
  <div><label for="l_u"><b>Or a link to the official page</b></label><input id="l_u" placeholder="https://" value="${esc(d.source_url||"")}" style="width:100%"></div>
  <div style="grid-column:1/-1"><label for="l_n"><b>Note (what changed, who it applies to)</b></label><input id="l_n" style="width:100%"></div></div>
  <p class="small" id="l_err" role="alert" style="color:var(--red)"></p><p><button class="btn" id="l_save">Save</button> <button class="btn ghost" id="l_cancel">Cancel</button></p></div>`;
 $("#l_t").focus();
 $("#l_cancel").onclick=()=>{adding=null;$("#libForm").innerHTML=""};
 $("#l_save").onclick=async()=>{const e=$("#l_err");e.textContent="";const t=$("#l_t").value.trim(),f=$("#l_f").files[0],u=$("#l_u").value.trim();
  if(!t){e.textContent="Add a title.";return}if(!f&&!u){e.textContent="Choose the file or add a link.";return}if(u&&!/^https:\/\//.test(u)){e.textContent="The link must start with https://";return}
  if(f&&f.size>50*1024*1024){e.textContent="That file is over 50 MB.";return}
  let key=d.doc_key||slug(t);if(key.length<3)key=(key+"-doc").slice(0,60);if(!d.doc_key&&DOCS.some(x=>x.doc_key===key))key=(key.slice(0,50)+"-"+Date.now().toString(36)).slice(0,60);const b=$("#l_save");b.disabled=true;let path="";
  try{if(f){const ext=(f.name.split(".").pop()||"pdf").toLowerCase().replace(/[^a-z]/g,"");path=key+"/"+Date.now()+"."+ext;const up=await BHC.client().storage.from("library").upload(path,f,{contentType:f.type||({pdf:"application/pdf",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})[ext]||"application/pdf",upsert:false});if(up.error)throw up.error}
   const{error}=await BHC.client().rpc("lib_add",{p_key:key,p_title:t,p_category:$("#l_c").value,p_issuer:$("#l_i").value,p_version:$("#l_v").value||null,p_file:path,p_url:u,p_notes:$("#l_n").value});if(error)throw error;
   toast("Saved");adding=null;renderLibrary()}catch(x){b.disabled=false;e.textContent="Could not save: "+(x.message||x)}};
}
})();
