/* Staff Dashboard: notes and waiting time under each line of Needs attention (Haddie and Ms. Orr, December 28, 2026). Rules: ops/attention-notes-v1.sql
   A page puts AN(key, title, since) at the end of a line. This file fills it in as soon as it is on the screen, on Haddie's list and in leadership's dropdowns alike.
   A note never takes a line off the list, and a saved note cannot be changed. The newest note is at the bottom. */
(function(){
const c=()=>BHC.client(),Z="America/Chicago",ymd=t=>new Date(t).toLocaleDateString("en-CA",{timeZone:Z}),today=()=>ymd(Date.now());
const day=k=>new Date(k+"T12:00:00Z").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
const stamp=t=>day(ymd(t))+" at "+new Date(t).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZone:Z});
const gap=(a,b)=>Math.round((new Date(b+"T12:00:00Z")-new Date(a+"T12:00:00Z"))/864e5),n_=(n,w)=>n+" "+w+(n===1?"":"s");
const AREAS=["families","applicants","renewals","children","paperwork","requests"],may=l=>AREAS.some(a=>area(a,l));
const CSS=`<style id="anCss">.an{margin-top:4px;font-weight:400}.an-m{display:flex;flex-wrap:wrap;gap:0 14px;align-items:center;font-size:.88rem;color:var(--muted)}.an button.an-b{background:none;border:0;padding:4px 0;font:inherit;font-weight:600;color:var(--green-dk);cursor:pointer;text-decoration:underline;min-height:30px}.an-n{background:var(--cream);border-left:3px solid var(--brown);border-radius:0 8px 8px 0;padding:7px 12px;margin:6px 0;max-width:720px;overflow-wrap:anywhere;font-size:.95rem}.an-t{white-space:pre-line}.an-w{background:var(--cream);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:6px 0;max-width:640px}.an-w label{display:block;font-weight:600;margin:0 0 4px}.an-w textarea{width:100%;min-height:64px;padding:.55rem .7rem;border:1px solid #8A7B70;border-radius:8px;background:#fff;font:inherit}.an-w input{width:auto}.an-w p{margin:10px 0 0}.an .late{color:var(--red)}@media(max-width:700px){.an button.an-b{min-height:44px}}@media print{.an button,.an-w{display:none!important}}</style>`;
let NOTES={},SEEN={},busy=false,again=false,uid=0;
/* only the newest date counts: a newer promise replaces an older one, and both stay on the page */
const promise=(n,last)=>{if(!n.done_by)return"";const g=gap(n.done_by,today()),f=esc(day(n.done_by));return last&&g>0?` <span class="late">Said it would be done by ${f}. That was ${n_(g,"day")} ago.</span>`:` Said it would be done by ${f}.${g>0?" That date passed.":""}`};
function draw(s){const k=s.dataset.an,L=NOTES[k]||[],from=s.dataset.since||(SEEN[k]?ymd(SEEN[k]):today()),g=Math.max(0,gap(from,today())),ld=L.filter(n=>n.done_by).pop();
 s.innerHTML=`<div class="an-m"><span>Waiting since ${esc(day(from))} (${g===0?"today":n_(g,"day")})</span>${may("edit")?`<button type="button" class="an-b" data-ana aria-label="Add a note on ${esc(s.dataset.title)}">Add a note</button>`:""}</div>${L.map(n=>`<div class="an-n"><span class="an-t">${esc(n.note)}</span><div class="small muted">${esc(n.added_name||"Staff")}, ${esc(stamp(n.added_at))}.${promise(n,n===ld)}</div></div>`).join("")}<div data-anf></div>`}
async function fill(){if(busy){again=true;return}const S=[...document.querySelectorAll(".an[data-an]:not([data-on])")];if(!S.length)return;busy=true;S.forEach(s=>s.dataset.on="1");
 if(!document.getElementById("anCss"))document.head.insertAdjacentHTML("beforeend",CSS);
 try{const K=[...new Set(S.map(s=>s.dataset.an))],bare=[...new Set(S.filter(s=>!s.dataset.since).map(s=>s.dataset.an))];
  if(bare.length)await c().rpc("an_seen",{p_keys:bare});
  let bad=false;const get=async(t,cols,ks)=>{const out=[];for(let i=0;i<ks.length;i+=40){const{data,error}=await c().from(t).select(cols).in("item_key",ks.slice(i,i+40)).limit(1000);if(error)bad=true;else out.push(...(data||[]))}return out};
  const[N,F]=await Promise.all([get("attention_notes","id,item_key,note,done_by,added_at,added_name",K),get("attention_seen","item_key,first_at",bare)]);
  K.forEach(k=>NOTES[k]=N.filter(n=>n.item_key===k).sort((a,b)=>a.id-b.id));F.forEach(r=>SEEN[r.item_key]=r.first_at);
  S.forEach(s=>{if(!s.isConnected)return;draw(s);if(bad)s.insertAdjacentHTML("beforeend",'<div class="small late">Notes could not load. Refresh the page.</div>')})}
 finally{busy=false;if(again){again=false;fill()}}}
new MutationObserver(()=>fill()).observe(document.getElementById("view"),{childList:true,subtree:true});
document.addEventListener("click",e=>{const b=e.target.closest("[data-ana]");if(!b)return;e.preventDefault();const s=b.closest(".an"),w=s.querySelector("[data-anf]");if(w.firstChild){w.querySelector("textarea").focus();return}const i="an"+(++uid);
 w.innerHTML=`<div class="an-w"><label for="${i}">Note</label><textarea id="${i}" maxlength="1000"></textarea><label for="${i}d" style="margin-top:8px">When will this be done? <span class="small muted" style="font-weight:400">(optional)</span></label><input type="date" id="${i}d" min="${today()}"><div class="small muted" style="margin-top:6px">This line stays on the list until it is done. A saved note cannot be changed, but you can always add another one.</div><div class="small late" role="alert"></div><p><button type="button" class="btn sm">Save note</button> <button type="button" class="btn ghost sm">Cancel</button></p></div>`;
 const t=w.querySelector("textarea"),d=w.querySelector("input"),er=w.querySelector("[role=alert]"),[sv,cx]=w.querySelectorAll("button");t.focus();cx.onclick=()=>{w.innerHTML="";s.querySelector("[data-ana]").focus()};
 sv.onclick=async()=>{const v=t.value.trim();er.textContent="";if(v.length<2){er.textContent="Write the note first.";t.focus();return}if(d.value&&d.value<today()){er.textContent="Choose today or a later date.";d.focus();return}
  sv.disabled=cx.disabled=true;let error;try{error=(await c().rpc("an_add",{p_key:s.dataset.an,p_title:s.dataset.title,p_note:v,p_done_by:d.value||null})).error}catch(x){error=x}
  if(error){sv.disabled=cx.disabled=false;er.textContent=/fetch|network|load failed/i.test(error.message||"")?"It could not be saved. Check your connection and try again.":error.message;return}
  toast("Note saved");const k=s.dataset.an,r=await c().from("attention_notes").select("id,item_key,note,done_by,added_at,added_name").eq("item_key",k).order("id");if(r.error){er.textContent="Saved. Refresh the page to see it.";return}NOTES[k]=r.data||[];
  document.querySelectorAll(".an[data-on]").forEach(x=>{if(x.dataset.an===k)draw(x)});const f=s.querySelector("[data-ana]");if(f)f.focus()}});
fill()})();
