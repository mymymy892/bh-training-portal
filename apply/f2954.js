/* Dec 28, 2026 (Ms. Orr): HHSC Form 2954 (May 2018), Child Care Licensing Family Violence Calls Disclosure, on the state's own page
   (files/form-2954.pdf, drawn from the state's file). One form for each home; both caregivers sign it.
   words() decides what goes in the Description of Incident box, so it can never be left empty: with no calls, NONE is written for the family.
   With more than one call, each call gets its own signed copy of the page. */
(function(){
const t=v=>String(v==null?"":v).trim(),end=v=>t(v).replace(/[.\s]+$/,"");
function words(o){if(o.fvGate==="No")return[{desc:"NONE"}];const C=o.fvGate==="Yes"&&Array.isArray(o.fvCalls)?o.fvCalls.filter(c=>Object.values(c||{}).some(x=>t(x))):[];if(!C.length)return null;
 const B=C.map(c=>({date:t(c.date),addr:[t(c.street),t(c.city),[t(c.state),t(c.zip)].filter(Boolean).join(" ")].filter(Boolean).join(", "),street:t(c.street),phone:t(c.phone),desc:[["Why the call was made",c.why],["Who was involved",c.who],["Children in the home, with ages",c.kids],["Anyone arrested",c.arrest]].filter(x=>t(x[1])).map(x=>x[0]+": "+end(x[1])+".").join(" ")}));
 return B.some(b=>!b.desc||!b.date||!b.street)?null:B}
const clean=v=>t(v).replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014]/g,", ").normalize("NFC").replace(/[^\x20-\x7E\xA0-\xFF]/g,"");
const mdy=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(t(d));return m?m[2]+"/"+m[3]+"/"+m[1]:t(d)};
async function draw(P,d,base){if(!d.blocks||!d.blocks.length||d.blocks.some(b=>!t(b.desc)))throw new Error("The description box is empty");
 const r=await fetch((base||"/files/")+"form-2954.pdf");if(!r.ok)throw new Error("The state's form did not load");const blank=await P.PDFDocument.load(await r.arrayBuffer());
 const doc=await P.PDFDocument.create();doc.setTitle("Form 2954, Family Violence Calls Disclosure - "+clean(d.home));["setAuthor","setCreator","setProducer"].forEach(k=>doc[k]("Benevolent House"));
 const F=await doc.embedFont(P.StandardFonts.Helvetica),B=await doc.embedFont(P.StandardFonts.HelveticaBold),ink=P.rgb(.07,.12,.4);for(const z of d.sigs||[])if(z.png)z.im=await doc.embedPng(z.png);
 const wrap=(v,z,w)=>{const out=[];let c="";clean(v).split(/\s+/).forEach(k=>{while(F.widthOfTextAtSize(k,z)>w){let n=k.length;while(F.widthOfTextAtSize(k.slice(0,n),z)>w)n--;if(c){out.push(c);c=""}out.push(k.slice(0,n));k=k.slice(n)}const n=c?c+" "+k:k;if(F.widthOfTextAtSize(n,z)>w&&c){out.push(c);c=k}else c=n});if(c)out.push(c);return out};
 /* places are in the state page's own measure: 816 by 1056 from the top left */
 for(const b of d.blocks){const[pg]=await doc.copyPages(blank,[0]);doc.addPage(pg);const put=(v,x,y,w,z,f)=>{v=clean(v);if(!v)return;f=f||F;z=z||10.5;while(z>6.5&&f.widthOfTextAtSize(v,z)>w*.75)z-=.25;pg.drawText(v,{x:x*.75,y:792-y*.75,size:z,font:f,color:ink})};
  put("Benevolent House",29,339,284);put(d.home,323,339,278);put(b.desc==="NONE"?"NONE":mdy(b.date),611,339,175);
  put([d.street,d.city,[d.state,d.zip].filter(Boolean).join(" ")].filter(Boolean).join(", "),29,380,570);put(d.phone,611,380,175);put(b.desc==="NONE"?"NONE":b.addr,29,420,570);put(b.phone,611,420,175);
  if(b.desc==="NONE")put("NONE",29,498,300,15,B);else{let z=10,L=wrap(b.desc,z,566);while(z>8&&L.length*z*1.22>80){z-=.5;L=wrap(b.desc,z,566)}const fit=Math.floor(80/(z*1.22));const more=L.length>fit,here=more?L.slice(0,fit-1):L;here.concat(more?["Continued on the attached sheet."]:[]).forEach((l,i)=>pg.drawText(l,{x:22,y:792-490*.75-i*z*1.22,size:z,font:F,color:ink}));
   if(more){let ex=doc.addPage([612,792]),y=740;const hd=()=>{ex.drawText("Form 2954, attached sheet: Description of Incident",{x:40,y,size:12,font:B});y-=16;ex.drawText(clean(d.home)+", incident of "+mdy(b.date),{x:40,y,size:10,font:F});y-=24};hd();for(const l of wrap(b.desc,10.5,532)){if(y<50){ex=doc.addPage([612,792]);y=740;hd()}ex.drawText(l,{x:40,y,size:10.5,font:F,color:ink});y-=14}}}
  (d.order||["Caregiver 1"]).slice(0,2).forEach((role,i)=>{const s=(d.sigs||[]).find(z=>z.role===role),y=i*48;if(!s)return;const bx=250*.75,by=792-(765+y)*.75,w=262*.75,h=41*.75;
   if(s.im){const k=Math.min(w/s.im.width,h/s.im.height);pg.drawImage(s.im,{x:bx,y:by,width:s.im.width*k,height:s.im.height*k})}else if(s.sig)window.SIGX.put(P,s.src,doc,pg,s.sig,bx,by,w,h);
   put(s.name,29,757+y,210,9.5);put(new Date(s.at).toLocaleDateString("en-US",{timeZone:"America/Chicago",month:"2-digit",day:"2-digit",year:"numeric"}),534,757+y,240)})}
 return doc.save()}
window.F2954={words,draw};
})();
