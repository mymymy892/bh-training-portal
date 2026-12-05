/* Benevolent House: printable belongings inventory (family page and Staff Dashboard). */
(function(){
 const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const fmtD=d=>d?new Date(d).toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}):"";
 const fullName=n=>{n=String(n||"");return n.includes(",")?n.split(",")[1].trim()+" "+n.split(",")[0].trim():n};
 window.INV_DOC=function(p,inv){
  const title=inv.kind==="quarterly"?"Quarterly update, "+window.INV_QLABEL(inv.period):window.INV_KIND_LABEL[inv.kind];
  const items=Array.isArray(inv.items)?inv.items:[];
  const has=items.filter(i=>i.s!=="gone"),gone=items.filter(i=>i.s==="gone");
  const tbl=(rows,goneCol)=>`<table class="list"><thead><tr><th>Item</th><th>Details</th><th>How many</th><th>Type</th><th>Condition</th>${goneCol?"<th>What happened</th>":""}</tr></thead><tbody>${rows.map(i=>`<tr><td>${esc(i.n)}</td><td>${esc(i.d)}</td><td>${esc(i.q)}</td><td>${esc(i.k)}</td><td>${esc(i.c)}</td>${goneCol?`<td>${esc(i.g)}</td>`:""}</tr>`).join("")}</tbody></table>`;
  return `<div class="invdoc"><div style="display:flex;align-items:center;gap:12px"><img src="/bh-logo.png" alt="" style="height:54px"><div><div style="font-weight:700;color:#7B4B2A;font-size:1.15rem">Benevolent House</div><div style="font-size:.9rem;color:#555">Clothing and Personal Items Inventory</div></div></div>
  <h2 style="margin:14px 0 4px;color:#5E3920">${esc(title)}</h2>
  <div style="font-size:.95rem"><b>Child:</b> ${esc(fullName(p.child_name))}${p.child_dob?" &nbsp; <b>Date of birth:</b> "+esc(fmtD(p.child_dob+"T12:00")):""} &nbsp; <b>Placement date:</b> ${esc(fmtD(p.placement_date+"T12:00"))}</div>
  ${inv.source==="paper"?`<p>The signed paper inventory is on file with Benevolent House.</p>`:`
  <h3 style="margin:14px 0 6px">Items the child has (${has.length})</h3>${has.length?tbl(has,false):"<p>None listed.</p>"}
  ${gone.length?`<h3 style="margin:14px 0 6px">No longer with the child (${gone.length})</h3>${tbl(gone,true)}`:""}
  <h3 style="margin:16px 0 6px">Signatures</h3>
  <table class="list"><tbody>
   <tr><td style="width:32%"><b>Child</b></td><td>${inv.child_unable?"Not able to sign. Reason: "+esc(inv.child_unable_reason):esc(inv.child_signed)}</td></tr>
   <tr><td><b>Caregiver</b></td><td>${esc(inv.caregiver_signed)}</td></tr>
   <tr><td><b>Date signed</b></td><td>${esc(fmtD(inv.signed_at))}</td></tr>
  </tbody></table>
  <p style="font-size:.82rem;color:#555;margin-top:10px">Signed electronically in the Benevolent House portal by typing names. Required by the DFPS 24-Hour Residential Child Care Requirements, Section 4620. At discharge, this inventory goes with the child's CPS caseworker.</p>`}</div>`};
 window.INV_PRINT=function(p,inv){
  const f=document.createElement("iframe");f.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0";document.body.appendChild(f);
  const d=f.contentDocument;d.open();d.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Inventory - ${esc(fullName(p.child_name))}</title><base href="${location.origin}/"><style>body{font-family:Arial,Helvetica,sans-serif;font-size:12pt;color:#222;margin:0.6in}table.list{width:100%;border-collapse:collapse;font-size:10.5pt}table.list th,table.list td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}table.list th{background:#F1E8DD}h3{font-size:12pt}@page{margin:0.5in}</style></head><body>${window.INV_DOC(p,inv)}</body></html>`);d.close();
  const go=()=>{try{f.contentWindow.focus();f.contentWindow.print()}catch(e){}setTimeout(()=>f.remove(),60000)};
  const img=d.querySelector("img");if(img&&!img.complete){img.onload=go;img.onerror=go}else setTimeout(go,200)};
})();
