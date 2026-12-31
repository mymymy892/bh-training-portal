/* Staff Dashboard: file boxes that add up (Haddie, December 31, 2026).
   A plain file box forgets the first pick when someone picks again. Any <input type="file" multiple data-more> keeps every pick,
   lists each file with a Remove link, and still hands the whole set to the page through input.files as before. */
(function(){
const KEPT=new WeakMap(),esc=s=>String(s??"").replace(/[&<>"]/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[m]);
const same=(a,b)=>a.name===b.name&&a.size===b.size&&a.lastModified===b.lastModified;
const boxOf=x=>{const at=x.closest("label")||x;let b=at.nextElementSibling;if(!b||!b.matches("[data-morelist]")){b=document.createElement("div");b.dataset.morelist="";b.setAttribute("aria-live","polite");at.after(b)}return b};
const put=(x,L,say)=>{const d=new DataTransfer();L.forEach(f=>d.items.add(f));x.files=d.files;KEPT.set(x,L);draw(x,say)};
const draw=(x,say)=>{const L=KEPT.get(x)||[],b=boxOf(x);
 b.innerHTML=(L.length?`<ul style="list-style:none;margin:6px 0 0;padding:0">${L.map((f,i)=>`<li style="display:flex;flex-wrap:wrap;gap:2px 14px;align-items:center;border-top:1px solid var(--line);padding:2px 0;font-weight:400"><span style="overflow-wrap:anywhere;min-width:0">${esc(f.name)}</span><a href="#" data-i="${i}" aria-label="Remove ${esc(f.name)}" style="display:inline-flex;align-items:center;min-height:40px">Remove</a></li>`).join("")}</ul><div class="small muted" style="font-weight:400">To add another, choose files again. These stay on the list.</div>`:"")+(say?`<div class="small" style="color:var(--amber);font-weight:600">${esc(say)}</div>`:"");
 b.querySelectorAll("[data-i]").forEach(a=>a.onclick=e=>{e.preventDefault();e.stopPropagation();put(x,L.filter((f,i)=>i!==+a.dataset.i));x.focus()})};
document.addEventListener("change",e=>{const x=e.target;if(!x.matches||!x.matches('input[type="file"][data-more]'))return;const L=(KEPT.get(x)||[]).slice(),dup=[];[...x.files].forEach(f=>L.some(o=>same(o,f))?dup.push(f.name):L.push(f));put(x,L,dup.length?dup.join(", ")+(dup.length===1?" is":" are")+" already on the list.":"")},true);
/* after a page has saved the files and stays open */
window.moreClear=x=>{if(x)put(x,[])};
})();
