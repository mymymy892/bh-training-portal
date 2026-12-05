/* Benevolent House: first-30-days items for a new placement. Shared by the Staff Dashboard and the family checklist.
   Sources: DFPS 3 in 30; CPS Handbook 11200 (Texas Health Steps); T3C Blueprint (CANS 21 or 30 days after placement
   for some service packages); OCOK provider manual (CANS within 21 days of placement). Dates are calendar days unless noted. */
(function(){
 const D=s=>{if(!s)return null;const d=new Date(String(s).slice(0,10)+"T12:00:00");return isNaN(d)?null:d};
 const add=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
 const addMonths=(d,n)=>{const x=new Date(d);x.setMonth(x.getMonth()+n);return x};
 const bizAdd=(d,n)=>{const x=new Date(d);let k=0;while(k<n){x.setDate(x.getDate()+1);const w=x.getDay();if(w&&w<6)k++}return x};
 const minD=a=>a.filter(Boolean).sort((x,y)=>x-y)[0]||null;
 function ageYears(dob,on){if(!dob)return null;let a=on.getFullYear()-dob.getFullYear();const m=on.getMonth()-dob.getMonth();if(m<0||(m===0&&on.getDate()<dob.getDate()))a--;return a}
 const STAR="https://portal.benevolenthouse.org/star-health/";
 const DRILL="https://form.jotform.com/261075999547071";
 const MEDLOG="https://portal.benevolenthouse.org/files/BH-Daily-Medication-Administration-Log.pdf";
 window.PL_ITEMS=function(p){
  const placed=D(p.placement_date);if(!placed)return[];
  const dob=D(p.child_dob), newCare=!!p.new_to_care, rem=D(p.removal_date)||placed;
  const age=ageYears(dob,placed), out=[];
  const it=(o)=>out.push(Object.assign({who:"family"},o));
  if(p.seven_day_at)it({key:"seven_day",label:"7-day visit with your case manager",due:new Date(p.seven_day_at),who:"staff",timed:true});
  if(p.three_day_needed)it({key:"three_day",label:"3-Day Medical Exam",due:bizAdd(rem,3),info:"The child's caseworker said this exam is needed. It is due by the end of the third business day after the child came into care.",upload:true});
  if(newCare)it({key:"thsteps_medical",label:"Texas Health Steps medical checkup",due:add(rem,30),info:"Due within 30 days after the child came into DFPS care.",upload:true});
  if(newCare&&dob){const six=addMonths(dob,6);
   if(six<=rem)it({key:"thsteps_dental",label:"Texas Health Steps dental checkup",due:add(rem,60),info:"Schedule it within 30 days of placement. It is overdue after 60 days in care.",upload:true});
   else it({key:"thsteps_dental",label:"First Texas Health Steps dental checkup",due:add(six,30),info:"Due within 30 days after the child turns 6 months old.",upload:true})}
  if(age!==null&&age>=3&&age<=17){
   const ocok=/ocok|our community/i.test(p.sscc||""), t3cDays=p.t3c?(age<6?21:30):null;
   const due=minD([newCare?add(rem,30):null, ocok?add(placed,21):null, t3cDays?add(placed,t3cDays):null]);
   if(due)it({key:"cans",label:"CANS assessment",due,info:(ocok||p.t3c)?"For this child, the earliest required date applies (the SSCC or the child's T3C service package can require 21 days after placement).":"Due within 30 days after the child came into DFPS care.",upload:true})}
  if(age!==null&&age<3)it({key:"eci",label:"Early Childhood Intervention (ECI)",info:"Ask the child's caseworker whether an ECI referral was made, and tell your case manager what they say.",noDue:true});
  it({key:"star_call",label:"Call STAR Health for a PCP change and a letter of eligibility",due:add(placed,3),info:"Step-by-step instructions are on the STAR Health page.",link:STAR,linkLabel:"Open the STAR Health steps"});
  const byVisit=p.seven_day_at?new Date(p.seven_day_at):add(placed,7);
  it({key:"inventory",label:"Child's personal belongings inventory",due:byVisit,upload:true,info:"List the child's clothing and belongings as you unpack them together."});
  it({key:"drills",label:"Fire drill and severe weather drill with the child",due:byVisit,link:DRILL,linkLabel:"Submit the drill report"});
  it({key:"pcp",label:"Doctor (PCP) the child will see",due:byVisit,note:true,info:"Type the doctor's name and office, or upload the PCP change confirmation."});
  if(age===null||age>=3)it({key:"school",label:"School or child care information",due:byVisit,note:true,upload:true,info:"School or child care name, grade, and enrollment date."});
  it({key:"binder",label:"Child's binder set up",due:byVisit,info:"Keep the child's documents together so they are ready when asked for."});
  it({key:"medlog",label:"Medication log started (only if the child takes medicine)",due:placed,link:MEDLOG,linkLabel:"Open the medication log",optional:true});
  it({key:"other_docs",label:"Other documents you received",upload:true,noDue:true,info:"Court orders, birth certificate, Medicaid card, immunization record, CPS service plan, or anything else from the caseworker."});
  return out};
 window.PL_FMT=d=>d?d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",year:"numeric"}):"";
})();
