/* Dec 27, 2026 (Ms. Orr): "See their view" for every family tab. A page opened with ?view=<person> shows that family's own
   Child care, My documents and My certificate to staff, for looking only. The portal's own rules still decide what each
   staff member may read. In this view the page gets a connection that can only read, so nothing can be sent, saved,
   uploaded or cancelled, even by accident. Without ?view this file does nothing. */
(function(){
const PV=new URLSearchParams(location.search).get("view");
const V=window.BHVIEW={on:!!PV,id:PV,home:null,name:"",ap:null,standing:"",err:"",perms:[]};
if(!PV)return;
const MSG="You are viewing as this family. Nothing can be sent or changed from here.";
const low=s=>String(s||"").trim().toLowerCase(),one=s=>low(s).replace(/\s+/g," ");
const has=a=>V.perms.includes("manage_families")||V.perms.includes(a+":view")||V.perms.includes(a+":edit");
V.can=has;
const key=h=>String(h||"").split(",")[0].split("-")[0].toLowerCase().replace(/[^a-z]/g,"");
const C=()=>BHC.client();const rows=r=>{if(r.error)throw r.error;return r.data||[]};

/* who is being viewed, and which home they belong to */
async function resolve(){
 const s=await BHC.session();if(!s)throw new Error("Please sign in on the Staff Dashboard first, then open See their view again.");
 V.perms=(await C().rpc("my_permissions")).data||[];
 if(!V.perms.includes("view_training"))throw new Error("Only Benevolent House staff with access to training records can use this.");
 let email="",name="",home="";
 if(PV.startsWith("ap:")){const second=/:2$/.test(PV),id=PV.slice(3).replace(/:2$/,"");
  const r=await C().from("applicants").select("id,email,email2,name1,name2,home_label,kinship,stage").eq("id",id).maybeSingle();if(r.error||!r.data)throw new Error("That family was not found.");
  const a=r.data;V.applicant=a;V.ap=a.id;V.second=second&&!!a.name2;email=low(V.second?(a.email2||a.email):a.email);name=V.second?a.name2:a.name1;home=a.home_label}
 else if(PV.startsWith("email:"))email=low(PV.slice(6));
 else if(PV.startsWith("legacy:")){const want=one(PV.slice(7));const m=rows(await C().from("approved_people").select("email,full_name,home_label").eq("active",true).ilike("full_name","%"+want.replace(/[%_\\]/g,"").split(" ").join("%")+"%")).filter(x=>one(x.full_name)===want);
  if(m.length===1){email=low(m[0].email);name=m[0].full_name}
  else{const L=rows(await C().from("legacy_training").select("person_name,home_label").ilike("person_name","%"+want.replace(/[%_\\]/g,"").split(" ").join("%")+"%").limit(200)).find(x=>one(x.person_name)===want);if(L){name=L.person_name;home=L.home_label||""}}}
 else{const r=await C().from("profiles").select("email,full_name,home_label").eq("id",PV).maybeSingle();if(r.error||!r.data)throw new Error("That person was not found.");email=low(r.data.email);name=r.data.full_name;home=r.data.home_label||""}
 V.email=email;V.name=name||email;
 if(email){const a=rows(await C().from("approved_people").select("full_name,home_label,standing").eq("email",email).eq("active",true).limit(5));const h=a.filter(x=>x.home_label).sort((x,y)=>x.home_label<y.home_label?-1:1)[0];if(h){home=h.home_label;V.standing=h.standing||"Active";V.name=V.name===email?h.full_name||email:V.name}
  if(!V.ap){const p=await C().from("applicants").select("id,stage").or(`email.eq.${email},email2.eq.${email}`).limit(1).maybeSingle();if(p.data){V.ap=p.data.id;V.applicant=V.applicant||p.data}}}
 V.home=home||null;return V}
V.ready=null;V.start=()=>V.ready=V.ready||resolve();

/* what each family page asks for, answered for the family being viewed. Same rules as doc_mine, cr_mine and cert_mine. */
const ym=d=>String(d||"").slice(0,7);
const ask={
 my_home:async()=>V.home,fam_folder:async()=>null,
 doc_mine:async()=>{const seen={};rows(await C().from("doc_uploads").select("*").eq("home_key",key(V.home)).neq("status","replaced").order("id",{ascending:false}).limit(1000)).forEach(x=>{if(x.status==="accepted"&&x.old_due&&x.new_due&&ym(x.new_due)<=ym(x.old_due))return;if(!seen[x.ikey])seen[x.ikey]={ikey:x.ikey,old_due:x.old_due,status:x.status,new_due:x.new_due,at:x.submitted_at,reason:x.reason}});return Object.values(seen)},
 cr_mine:async()=>{if(!has("children"))return [];
  const P=rows(await C().from("placements").select("id,child_name,home_label").eq("home_label",V.home).is("discharge_date",null).order("child_name"));if(!P.length)return [];const ids=P.map(p=>p.id);
  const[R,S]=(await Promise.all([C().from("placement_records").select("placement_id,rec_key,rec_date").in("placement_id",ids).in("rec_key",["med_annual_due","dental_due"]),C().from("child_records").select("id,placement_id,kind,other_kind,visit_date,status,submitted_at,reason,replaces,files,home_label,source").in("placement_id",ids).order("visit_date",{ascending:false}).order("id",{ascending:false})])).map(rows);
  const d=(p,k)=>(R.find(x=>x.placement_id===p&&x.rec_key===k)||{}).rec_date||null;
  return P.map(p=>({id:p.id,child:p.child_name,medical_due:d(p.id,"med_annual_due"),dental_due:d(p.id,"dental_due"),sent:S.filter(c=>c.placement_id===p.id&&c.home_label===p.home_label&&c.source==="family").map(c=>({id:c.id,kind:c.kind,other:c.other_kind,visit:c.visit_date,status:c.status,at:c.submitted_at,reason:c.reason,resent:c.status==="returned"&&S.some(n=>n.replaces===c.id),n:(c.files||[]).length}))}))},
 cert_mine:async()=>{if(["Applicant","Withdrawn"].includes(V.standing)&&!(V.applicant&&V.applicant.stage==="verified"))return null;
  const c=rows(await C().from("home_certificates").select("*").eq("status","current").eq("home_label",V.home).order("id",{ascending:false}).limit(1))[0];if(!c)return null;
  const g=await C().from("cert_assets").select("data").eq("key","sig_torr").maybeSingle();return Object.assign({},c,{sig:g.data&&g.data.data})}};
const no=()=>({data:null,error:{message:MSG}});
V.client=()=>({
 from:t=>({select:(...a)=>{const q=C().from(t).select(...a);return t==="family_docs"?q.eq("home_key",key(V.home)):q}}),
 rpc:async n=>{if(!Object.prototype.hasOwnProperty.call(ask,n))return no();try{return{data:await ask[n](),error:null}}catch(e){return{data:null,error:e}}},
 storage:{from:()=>({upload:async()=>no(),remove:async()=>no(),createSignedUrl:async()=>no()})}});

/* the yellow bar, and links that stay in this family's view */
V.bar=()=>`<div class="pvbar noprint" style="background:#FFF4D6;border:1px solid #E9D28A;border-radius:12px;padding:10px 14px;margin:0 0 14px">Viewing as <b>${String(V.name).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}</b>. This is their view. Nothing here can be sent or changed.</div>`;
V.stop=m=>`<div class="card"><h1>See their view</h1><p>${String(m).replace(/[&<>"]/g,"")}</p><p><a href="/admin/">Back to the Staff Dashboard</a></p></div>`;
const TABS=["/","/documents/","/childcare/","/certificate/"];
function say(m){const t=document.getElementById("toast");if(t){t.textContent=m;t.classList.add("show");clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove("show"),3800)}else alert(m)}
document.addEventListener("click",e=>{const a=e.target.closest&&e.target.closest("a[href]");
 if(a){const u=new URL(a.getAttribute("href"),location.href);if(u.origin===location.origin){
  if(TABS.includes(u.pathname)&&!u.searchParams.has("view")&&!(a.getAttribute("href")||"").startsWith("#")){u.searchParams.set("view",PV);a.href=u.pathname+u.search+u.hash}
  else if(u.pathname==="/apply/"){if(V.ap)a.href="/apply/?as="+encodeURIComponent(V.ap);else{e.preventDefault();e.stopPropagation();say("This family has no open application.")}}
  else if(["/away/","/inventory/"].includes(u.pathname)){e.preventDefault();e.stopPropagation();say("This page cannot be previewed yet. It would open as you, not as the family.")}}}
 if(e.target.closest&&e.target.closest("[data-send],[data-rn],[data-kid],[data-cx],#send,.bhh-btn")){e.preventDefault();e.stopImmediatePropagation();say(MSG)}},true);
})();
