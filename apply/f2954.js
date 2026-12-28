/* Dec 28, 2026 (Ms. Orr): HHSC Form 2954, Child Care Licensing Family Violence Calls Disclosure. One form for each home; both caregivers sign it.
   words() decides what goes in every description box, so a box can never be left empty: with no calls, NONE is written for the family. */
(function(){
const t=v=>String(v==null?"":v).trim();
function words(o){const C=o.fvGate==="Yes"&&Array.isArray(o.fvCalls)?o.fvCalls.filter(c=>Object.values(c||{}).some(x=>t(x))):[];
 if(o.fvGate==="No")return[{desc:"NONE"},{desc:"NONE"}];
 if(o.fvGate!=="Yes"||!C.length)return null;
 const B=C.map(c=>({date:t(c.date),street:t(c.street),city:t(c.city),state:t(c.state),zip:t(c.zip),county:t(c.county),desc:[t(c.why)&&"Why the call was made: "+t(c.why),t(c.who)&&"Who was involved: "+t(c.who),t(c.kids)&&"Children in the home, with ages: "+t(c.kids),t(c.arrest)&&"Anyone arrested: "+t(c.arrest)].filter(Boolean).join(". ")}));
 if(B.some(b=>!b.desc||!b.date||!b.street))return null;if(B.length===1)B.push({desc:"No other calls"});return B}
/* The form's face. When the state's page picture is in files/, it is used as the background; the words and boxes below follow the state form's order. */
const clean=v=>t(v).replace(/[\u2018\u2019]/g,"'").replace(/[\u201C\u201D]/g,'"').replace(/[\u2013\u2014]/g,", ").normalize("NFC").replace(/[^\x20-\x7E\xA0-\xFF]/g,"");
const mdy=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(t(d));return m?m[2]+"/"+m[3]+"/"+m[1]:t(d)};
async function draw(P,d){if(!d.blocks||!d.blocks.length||d.blocks.some(b=>!t(b.desc)))throw new Error("A description box is empty");
 const doc=await P.PDFDocument.create();doc.setTitle("Form 2954, Family Violence Calls Disclosure - "+clean(d.home));["setAuthor","setCreator","setProducer"].forEach(k=>doc[k]("Benevolent House"));
 const F=await doc.embedFont(P.StandardFonts.Helvetica),B=await doc.embedFont(P.StandardFonts.HelveticaBold),ink=P.rgb(0,0,0),blue=P.rgb(.09,.14,.42),grey=P.rgb(.35,.35,.35),X=40,W=532;let pg,y;
 for(const z of d.sigs||[])if(z.png)z.im=await doc.embedPng(z.png);
 const wrap=(v,f,z,w)=>{const out=[];let c="";clean(v).split(/\s+/).forEach(k=>{const n=c?c+" "+k:k;if(f.widthOfTextAtSize(n,z)>w&&c){out.push(c);c=k}else c=n});if(c)out.push(c);return out};
 const para=(v,f,z,gap)=>{wrap(v,f,z,W).forEach(l=>{pg.drawText(l,{x:X,y,size:z,font:f,color:ink});y-=z*1.35});y-=gap||0};
 const cell=(x,w,h,l,v)=>{pg.drawRectangle({x,y:y-h,width:w,height:h,borderWidth:.7,borderColor:ink});pg.drawText(l,{x:x+4,y:y-9,size:7,font:F,color:grey});if(v){let z=10.5;while(z>7&&F.widthOfTextAtSize(clean(v),z)>w-8)z-=.5;pg.drawText(clean(v),{x:x+4,y:y-h+6,size:z,font:F,color:blue})}};
 const row=(h,L)=>{let x=X;L.forEach(([w,l,v])=>{cell(x,w,h,l,v);x+=w});y-=h};
 const block=b=>{const D=wrap(b.desc,F,b.desc==="NONE"?13:9.5,W-10),h=Math.max(74,18+D.length*12.5);row(27,[[W,"Name of Child-Placing Agency","Benevolent House"]]);row(27,[[W-140,"Name of Prospective Foster Home",d.home],[140,"Date of Family Violence Incident",b.date?mdy(b.date):b.desc==="NONE"?"NONE":""]]);
  row(27,[[222,"Current Home Address",d.street],[120,"City",d.city],[40,"State",d.state],[55,"ZIP Code",d.zip],[95,"Telephone No. (A/C)",d.phone]]);row(27,[[222,"Home Address Where the Violence Occurred",b.street||(b.desc==="NONE"?"NONE":"")],[120,"City",b.city],[40,"State",b.state],[55,"ZIP Code",b.zip],[95,"County",b.county]]);
  pg.drawRectangle({x:X,y:y-h,width:W,height:h,borderWidth:.7,borderColor:ink});pg.drawText("Description of Incident",{x:X+4,y:y-9,size:7,font:F,color:grey});D.forEach((l,i)=>pg.drawText(l,{x:X+5,y:y-24-i*12.5,size:b.desc==="NONE"?13:9.5,font:b.desc==="NONE"?B:F,color:blue}));y-=h+12;return h};
 const page=first=>{pg=doc.addPage([612,792]);y=752;if(first){pg.drawText("Texas Health and Human Services",{x:X,y,size:9,font:F,color:ink});pg.drawText("Form 2954",{x:X+W-B.widthOfTextAtSize("Form 2954",9),y,size:9,font:B,color:ink});y-=22;pg.drawText("Family Violence Calls Disclosure",{x:X,y,size:15,font:B,color:ink});y-=20;
  para("The foster home applicant(s) must list each time law enforcement responded to a report of family violence at their home in the 24 months before applying to become a foster home, with the location, date and a description. If there were none, NONE is written in the Description of Incident section.",F,9,6)}};
 page(true);d.blocks.forEach((b,i)=>{const h=Math.max(74,18+wrap(b.desc,F,9.5,W-10).length*12.5)+120;if(y-h<(i===d.blocks.length-1?250:50))page(false);block(b)});if(y<250)page(false);
 para("The information given is true and complete to the best of my knowledge.",F,9.5,8);
 (d.order||["Caregiver 1"]).forEach(role=>{const s=(d.sigs||[]).find(z=>z.role===role);const h=44;pg.drawLine({start:{x:X,y:y-h},end:{x:X+330,y:y-h},thickness:.8,color:ink});pg.drawLine({start:{x:X+360,y:y-h},end:{x:X+W,y:y-h},thickness:.8,color:ink});
  if(s){if(s.im)pg.drawImage(s.im,{x:X+4,y:y-h+2,width:Math.min(220,s.im.width*38/s.im.height),height:Math.min(38,220*s.im.height/s.im.width)});else if(s.sig)window.SIGX.put(P,s.src,doc,pg,s.sig,X+4,y-h+2,220,38);pg.drawText(new Date(s.at).toLocaleDateString("en-US",{timeZone:"America/Chicago",month:"2-digit",day:"2-digit",year:"numeric"}),{x:X+364,y:y-h+6,size:11,font:F,color:blue})}
  pg.drawText("Signature of Prospective Foster Parent"+(s?": "+clean(s.name):""),{x:X,y:y-h-10,size:8,font:F,color:grey});pg.drawText("Date Signed",{x:X+360,y:y-h-10,size:8,font:F,color:grey});y-=h+18});
 y-=4;pg.drawText("CPA Use Only",{x:X,y,size:9,font:B,color:ink});y-=5;row(27,[[W-140,"Name of CPA Staff who Reviewed",""],[140,"Date Reviewed",""]]);row(27,[[190,"Local Law Enforcement Check Required",""],[190,"Local Family Violence Check Completed",""],[152,"Date Shared with Licensing",""]]);
 return doc}
async function drawWith(P,d){return (await draw(P,d)).save()}
window.F2954={words,draw:drawWith};
})();
