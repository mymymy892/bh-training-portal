/* Staff Dashboard: Settings (Ms. Orr, December 21, 2026). Leadership only.
   Step 1: who can do what, the email settings and the change history in one place. The database checks every change too. */
(function(){
const c=()=>BHC.client();
const SW=[["view_training","View training records","Everyone's trainings, hours and certificates, including leadership's."],
 ["record_trainings","Record and verify trainings","Enter live trainings, verify certificates and send paper copies."],
 ["print_records","Print training logs and certificates","For binders and inspections."],
 ["onboarding","Staff onboarding","New hire checklists and personnel files. Never pay or offer letters."],
 ["google_drive","Can open Google Drive","Shows the links to Google Drive. Leave this off for staff who only use the portal. It does not share the Drive folder itself."]];
/* the seven areas that used to be one switch, "Manage families" */
const AR=[["families","Families","Contact details, statuses, preferences, certificates and the Family File. Changing includes adding people to the portal."],
 ["applicants","Applicants","Families applying: their forms, documents and background check papers, which include Social Security cards and IDs."],
 ["renewals","Renewals","Each home's documents, due dates and uploads."],
 ["children","Children and placements","Child files, placements, service plans, medical dates and belongings inventories."],
 ["paperwork","Paperwork","Closing, transfer and discharge summaries, 72-hour plans, addendums and CLASS updates."],
 ["requests","Family requests","Child care, help requests and time away."],
 ["levels","Level of care authorizations","The approved level and dates for each child."]];
const LV={none:"No access",view:"View only",edit:"View and change"};
const lvOf=(p,a)=>{p=p||[];return p.includes("manage_families")||p.includes(a+":edit")?"edit":p.includes(a+":view")?"view":"none"};
const NAME=Object.assign(Object.fromEntries(SW.map(s=>[s[0],s[1]])),{manage_families:"every family area (view and change)"},...AR.map(([k,t])=>({[k+":view"]:t+" (view only)",[k+":edit"]:t+" (view and change)"})));
const nameOf=a=>a.full_name||a.email;
let D=null;
async function load(){const v=q=>q.error?null:q.data;
 const[pw,ps,ob,h]=await Promise.all([c().from("paperwork_settings").select("notices_on").eq("id",1).maybeSingle(),c().from("portal_settings").select("value").eq("key","after_hours").maybeSingle(),c().from("ob_settings").select("value").eq("key","ceo_cell").maybeSingle(),c().rpc("settings_history"),loadApproved()]);
 D={pw:v(pw),after:v(ps),cell:v(ob),hist:v(h)}}
const list=p=>(p||[]).map(x=>NAME[x]||x);
const DAY=t=>new Date(t).toLocaleString("en-US",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Chicago"});
function line(r){const who=esc(r.actor_name||"System"),p=`<b>${esc(r.person||"")}</b>`;
 if(r.tbl==="paperwork_settings")return `${who} turned paperwork emails ${r.notices_on==="true"?"on":"off"}.`;
 if(r.tbl==="portal_settings")return `${who} changed the after-hours contact line.`;
 if(r.tbl==="ob_settings")return `${who} changed the phone number in the new hire welcome email.`;
 if(r.tbl==="reminder_settings")return `${who} changed the portal's training reminder settings.`;
 if(r.op==="insert")return `${who} added ${p} as ${esc(r.new_access)}${(r.new_perms||[]).length?" with "+esc(list(r.new_perms).join(", ")):""}.`;
 if(r.op==="delete")return `${who} removed ${p} from the list.`;
 const o=r.old_perms||[],n=r.new_perms||[],on=n.filter(x=>!o.includes(x)),off=o.filter(x=>!n.includes(x)),a=[];
 if(r.old_access!==r.new_access)a.push(`changed ${p} from ${esc(r.old_access)} to ${esc(r.new_access)}`);
 const ar=AR.filter(([k])=>lvOf(o,k)!==lvOf(n,k)),plain=x=>x!=="manage_families"&&!x.includes(":"),on1=on.filter(plain),off1=off.filter(plain);
 if(on1.length)a.push(`turned on ${esc(list(on1).join(", "))} for ${p}`);if(off1.length)a.push(`turned off ${esc(list(off1).join(", "))} for ${p}`);
 if(ar.length)a.push(`set ${ar.map(([k,t])=>`${esc(t)} to "${LV[lvOf(n,k)].toLowerCase()}"`).join(", ")} for ${p}`);
 if(r.old_active!==r.new_active)a.push(`turned portal access ${r.new_active==="true"?"on":"off"} for ${p}`);
 return `${who} ${a.join(", and ")||"updated "+p}.`}
window.renderSettings=async function(){if(!LEAD()){renderToday();return}DN.at("settings",null,"Settings");
 $("#view").innerHTML=nav("settings")+`<h1>Settings</h1><div class="card">Loading…</div>`;wireNav();
 try{await load()}catch(e){$("#view").innerHTML=nav("settings")+`<h1>Settings</h1><div class="card">Settings could not load: ${esc(e.message||e)}</div>`;wireNav();return}draw()};
function draw(){const staff=APPROVED.filter(a=>a.access==="staff"&&a.active).sort((a,b)=>nameOf(a).localeCompare(nameOf(b))),lead=APPROVED.filter(a=>a.access==="leadership"&&a.active),hires=APPROVED.filter(a=>a.access==="onboarding"&&a.active),off=APPROVED.filter(a=>["staff","leadership"].includes(a.access)&&!a.active);
 const has=(a,k)=>(a.permissions||[]).includes(k),idOf=a=>{const p=PEOPLE.find(z=>!z.legacy&&(z.email||"").toLowerCase()===a.email);return p?p.id:null};
 const miss=t=>`<p class="small" style="color:var(--red);margin:0">${t} could not load. Refresh the page.</p>`;
 $("#view").innerHTML=nav("settings")+`<style>.actlist li[hidden]{display:none}.setT{border-collapse:collapse;width:100%}.setT th,.setT td{border-bottom:1px solid var(--line);padding:10px 8px;text-align:center;vertical-align:middle}.setT th:first-child,.setT td:first-child{text-align:left;min-width:170px;position:sticky;left:0;background:#fff}.setT thead th{vertical-align:bottom;min-width:92px}
 .sw{width:52px;height:30px;border-radius:999px;border:2px solid #6F655E;background:#EDE7E0;position:relative;cursor:pointer;padding:0}.sw::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#6F655E;transition:left .15s}.sw[aria-checked="true"]{background:var(--green);border-color:var(--green)}.sw[aria-checked="true"]::after{left:25px;background:#fff}.sw:disabled{opacity:.5}.sw+span{display:block;font-size:.8rem;margin-top:2px}.setr{display:flex;gap:14px;align-items:flex-start;justify-content:space-between;border-top:1px solid var(--line);padding:12px 0}.setr:first-of-type{border-top:0}</style>
 <h1>Settings</h1><p class="lead">Who can do what in the portal, and how it is set up. Only Ms. Orr and Mr. Orr can open this page.</p>
 <div class="card"><h2 style="margin-top:0">Staff access</h2><p class="small muted" style="margin-top:0">Click a switch to turn it on or off. A change takes effect the next time the person opens or refreshes a page.</p>
 ${staff.length?`<div class="tscroll" tabindex="0" role="group" aria-label="Staff access chart"><table class="setT"><thead><tr><th scope="col">What they can do</th>${staff.map(a=>`<th scope="col">${esc(nameOf(a))}</th>`).join("")}</tr></thead><tbody>${SW.map(([k,t,d])=>`<tr><td><b>${esc(t)}</b><br><span class="small muted">${esc(d)}</span></td>${staff.map(a=>`<td><button type="button" class="sw" role="switch" aria-checked="${has(a,k)}" aria-label="${esc(t)} for ${esc(nameOf(a))}" data-sw="${esc(a.email)}|${k}"></button><span>${has(a,k)?"On":"Off"}</span></td>`).join("")}</tr>`).join("")}
 <tr><td colspan="${staff.length+1}" style="padding-top:20px"><b style="color:var(--brown-dk)">Families and children</b><br><span class="small muted">Choose no access, view only, or view and change for each area.</span></td></tr>
 ${AR.map(([k,t,d])=>`<tr><td><b>${esc(t)}</b><br><span class="small muted">${esc(d)}</span></td>${staff.map(a=>{const v=lvOf(a.permissions,k);return `<td><select data-ar="${esc(a.email)}|${k}" aria-label="${esc(t)} for ${esc(nameOf(a))}" style="min-width:152px;font-size:.86rem;padding:8px 4px;${v==="none"?"":"font-weight:600;color:var(--green-dk);"}">${Object.entries(LV).map(([q,w])=>`<option value="${q}" ${q===v?"selected":""}>${w}</option>`).join("")}</select></td>`}).join("")}</tr>`).join("")}
 <tr><td><b>Check their view</b><br><span class="small muted">Read only. Nothing you click there is saved.</span></td>${staff.map(a=>{const id=idOf(a);return `<td>${id?`<a class="btn ghost sm" href="./?as=${encodeURIComponent(id)}" target="_blank" rel="noopener" aria-label="Open what ${esc(nameOf(a))} sees">Open</a>`:`<span class="small muted">Not signed in yet</span>`}</td>`}).join("")}</tr>
 <tr><td><b>Name, email, portal access</b></td>${staff.map(a=>`<td><button class="btn ghost sm" data-sedit="${esc(a.email)}" aria-label="Edit ${esc(nameOf(a))}">Edit</button></td>`).join("")}</tr></tbody></table></div>`:`<p>No staff yet.</p>`}
 ${staff.some(a=>!(a.permissions||[]).length)?`<p class="small" style="margin:10px 0 0">With every switch off, a person sees only their own portal page (now: ${staff.filter(a=>!(a.permissions||[]).length).map(a=>esc(nameOf(a))).join(", ")}).</p>`:""}
 <p style="margin:10px 0 0"><b>Leadership, everything on:</b> ${lead.map(a=>esc(nameOf(a))).join(" and ")}. Only leadership sees Money, Activity, Staff Time Off, Settings and paperwork approvals.</p>
 ${hires.length?`<p style="margin:6px 0 0"><b>New hires, onboarding page only:</b> ${hires.map(a=>esc(nameOf(a))).join(", ")}.</p>`:""}${off.length?`<p class="small muted" style="margin:6px 0 0">Portal access turned off: ${off.map(a=>esc(nameOf(a))).join(", ")}.</p>`:""}
 <p class="small muted" style="margin:6px 0 0">Families and contractors only see their own page. Manage them under People and Families.</p></div>
 <div class="card"><h2 style="margin-top:0">Emails</h2>
 <div class="setr"><div><b>Paperwork emails</b><br><span class="small muted">Tells the case manager when a document opens, when it is due, and 2, 5 and 7 days after. Tells you when something needs approval or is slipping.</span>${D.pw?"":miss("This setting")}</div>${D.pw?`<div style="text-align:center"><button type="button" class="sw" role="switch" id="setPw" aria-checked="${!!D.pw.notices_on}" aria-label="Paperwork emails"></button><span>${D.pw.notices_on?"On":"Off"}</span></div>`:""}</div>
 <div class="setr"><div><b>Family reminder emails</b><br><span class="small muted">Trainings and documents coming due, sent Tuesdays about 9:00 AM after Haddie approves the list on Friday. These run on a schedule outside the portal, so there is no switch here. The portal's own daily reminders are off on purpose, so families do not get two.</span></div></div></div>
 <div class="card form"><h2 style="margin-top:0">Contact lines used in emails</h2>
 ${D.after?`<label for="setAfter">After-hours contact line</label><input id="setAfter" type="text" maxlength="300" value="${esc(D.after.value||"")}"><p class="small muted" style="margin:4px 0 6px">Added to the email that sends a caregiver a paper copy of a training.</p><button class="btn sm" data-stext="after_hours|setAfter">Save</button>`:miss("The after-hours line")}
 ${D.cell?`<label for="setCell" style="margin-top:16px">Ms. Orr's number for new hires</label><input id="setCell" type="tel" maxlength="60" value="${esc(D.cell.value||"")}"><p class="small muted" style="margin:4px 0 6px">Shown only in the new hire welcome email.</p><button class="btn sm" data-stext="ceo_cell|setCell">Save</button>`:miss("The new hire number")}</div>
 <div class="card"><h2 style="margin-top:0">Recent changes</h2>${D.hist===null?miss("The history"):D.hist.length?`<ul class="actlist" style="margin:0">${D.hist.map((r,i)=>`<li ${i>9?"hidden data-smore":""}><span class="acttime" style="min-width:0">${esc(DAY(r.at))}</span><div>${line(r)}</div></li>`).join("")}</ul>${D.hist.length>10?`<p style="margin:10px 0 0"><button class="btn ghost sm" id="setMore">Show ${D.hist.length-10} more</button></p>`:""}`:`<p class="muted" style="margin:0">No changes yet.</p>`}<p class="small muted" style="margin:10px 0 0">Kept permanently since November 14, 2026. The full record is under Activity.</p></div>`;
 wireNav();
 const again=async m=>{toast(m);const y=scrollY;await load();draw();window.scrollTo(0,y)};
 document.querySelectorAll("[data-sw]").forEach(b=>b.onclick=async()=>{const[e,k]=b.dataset.sw.split("|"),a=APPROVED.find(z=>z.email===e),on=b.getAttribute("aria-checked")!=="true";
  if(!confirm(`Turn ${on?"on":"off"} "${NAME[k]}" for ${nameOf(a)}?`))return;
  b.disabled=true;const{error}=await c().rpc("settings_perm",{p_email:e,p_perm:k,p_on:on});if(error){b.disabled=false;toast("Could not save: "+error.message);return}await again(`${NAME[k]} is ${on?"on":"off"} for ${nameOf(a)}`)});
 document.querySelectorAll("[data-ar]").forEach(b=>b.onchange=async()=>{const[e,k]=b.dataset.ar.split("|"),a=APPROVED.find(z=>z.email===e),was=lvOf(a.permissions,k),v=b.value,t=AR.find(x=>x[0]===k)[1];
  if(!confirm(`${t} for ${nameOf(a)}: change from "${LV[was]}" to "${LV[v]}"?`)){b.value=was;return}
  b.disabled=true;const{error}=await c().rpc("settings_area",{p_email:e,p_area:k,p_level:v});if(error){b.disabled=false;b.value=was;toast("Could not save: "+error.message);return}await again(`${t} for ${nameOf(a)}: ${LV[v].toLowerCase()}`)});
 document.querySelectorAll("[data-sedit]").forEach(b=>b.onclick=()=>editPerson(APPROVED.find(a=>a.email===b.dataset.sedit)));
 $("#setPw")&&($("#setPw").onclick=async e=>{const on=!D.pw.notices_on;if(!confirm(on?"Turn on paperwork emails? Anything open now goes out at the next run, 7:40 AM or 3:40 PM.":"Turn off paperwork emails? Staff will not be told when a document is due."))return;e.target.disabled=true;const{error}=await c().rpc("pw_notices_set",{p_on:on});if(error){e.target.disabled=false;toast("Could not save: "+error.message);return}await again("Paperwork emails are "+(on?"on":"off"))});
 document.querySelectorAll("[data-stext]").forEach(b=>b.onclick=async()=>{const[k,id]=b.dataset.stext.split("|"),v=$("#"+id).value.trim();if(!v&&!confirm("Save this as blank? Nothing will be shown in those emails."))return;b.disabled=true;const{error}=await c().rpc("settings_text",{p_key:k,p_value:v});if(error){b.disabled=false;toast("Could not save: "+error.message);return}await again("Saved")});
 $("#setMore")&&($("#setMore").onclick=e=>{document.querySelectorAll("[data-smore]").forEach(x=>x.hidden=false);e.target.remove()})}
})();
