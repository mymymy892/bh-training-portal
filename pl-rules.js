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
  if(p.seven_day_at)it({key:"seven_day",label:"7-day visit with your case manager",staffLabel:"7-day visit (case manager)",due:new Date(p.seven_day_at),who:"staff",timed:true});
  if(p.three_day_needed)it({key:"three_day",label:"3-Day Medical Exam",due:bizAdd(rem,3),info:"The child's caseworker said this exam is needed. It is due by the end of the third business day after the child came into care.",upload:true});
  if(newCare)it({key:"thsteps_medical",label:"Texas Health Steps medical checkup",due:add(rem,30),info:"Due within 30 days after the child came into DFPS care.",upload:true});
  if(newCare&&dob){const six=addMonths(dob,6);
   if(six<=rem)it({key:"thsteps_dental",label:"Texas Health Steps dental checkup",due:add(rem,30),info:"Schedule it by this date. It is overdue after "+window.PL_FMT(add(rem,60))+".",upload:true});
   else it({key:"thsteps_dental",label:"First Texas Health Steps dental checkup",due:add(six,30),info:"Due within 30 days after the child turns 6 months old.",upload:true})}
  if(age!==null&&age>=3&&age<=17){
   const cd=+p.cans_days===30?30:21;const due=minD([newCare?add(rem,30):null, add(placed,cd)]);
   it({key:"cans",label:"CANS assessment",due,info:"Due "+cd+" days after placement, as the child's SSCC or service package requires.",upload:true})}
  {const isp=D(p.isp_due)||add(placed,30);it({key:"isp",label:"Initial service plan meeting",staffLabel:"Initial service plan meeting (invite the family at least 2 weeks ahead)",due:isp,who:"staff",info:"Your case manager will invite you at least two weeks before the meeting. You are part of the service planning team."})}
  if(p.psych_due)it({key:"psych",label:"Psychological evaluation",due:D(p.psych_due),who:"staff",info:"The child's caseworker asked for this evaluation. Your case manager will help you schedule it."});
  if(age!==null&&age<3)it({key:"eci",label:"Early Childhood Intervention (ECI)",info:"Ask the child's caseworker whether an ECI referral was made, and tell your case manager what they say.",noDue:true});
  it({key:"ack_appts",label:"Sign the New Placement Acknowledgment: Timely Appointment Compliance",due:add(placed,1),link:"https://form.jotform.com/251328723175053",linkLabel:"Open the form",info:"A short form confirming you understand the medical, dental and paperwork deadlines. Please sign within 24 hours, then tap Mark done."});
  it({key:"ack_discharge",label:"Sign the Placement Discharge Policy Acknowledgment",due:add(placed,1),link:"https://form.jotform.com/251436132984156",linkLabel:"Open the form",info:"Covers placement stability, how discharges work, and the use of respite care. Please sign within 24 hours, then tap Mark done."});
  it({key:"star_call",label:"Call STAR Health for a PCP change and a letter of eligibility",due:add(placed,3),info:"Step-by-step instructions are on the STAR Health page.",link:STAR,linkLabel:"Open the STAR Health steps"});
  const byVisit=p.seven_day_at?new Date(p.seven_day_at):add(placed,7);
  it({key:"inventory",label:"Child's personal belongings inventory",due:byVisit,link:"/inventory/",linkLabel:"Fill in the inventory",info:"List the child's clothing and belongings as you unpack them together, then you and the child sign. It is checked off here when you sign."});
  it({key:"drills",label:"Fire drill and severe weather drill with the child",due:byVisit,link:DRILL,linkLabel:"Submit the drill report"});
  it({key:"pcp",label:"Doctor (PCP) the child will see",due:byVisit,note:true,info:"Type the doctor's name and office, or upload the PCP change confirmation."});
  it({key:"school",label:"School or child care information",due:byVisit,note:true,upload:true,info:"Fill in the school or child care the child attends. If the child is not enrolled yet, choose that under Type.",
   fields:[["Name of school or child care","text"],["Type","select",["Public school","Charter school","Private school","Child care center","Licensed child care home","Not enrolled yet","Other"]],["If Other, what type","text",null,"Type=Other"],["Address","text"],["Phone number","tel"],["Enrollment or start date","date"],["Grade or classroom (if known)","text"]]});
  it({key:"binder",label:"Child's binder set up",due:byVisit,info:"Keep the child's documents together so they are ready when asked for."});
  it({key:"medlog",label:"Medication log started (only if the child takes medicine)",due:placed,link:MEDLOG,linkLabel:"Open the medication log",optional:true});
  it({key:"other_docs",label:"Other documents you received",upload:true,noDue:true,info:"Court orders, birth certificate, Medicaid card, immunization record, CPS service plan, or anything else from the caseworker."});
  out.forEach(i=>{if(i.due&&!i.timed&&(i.due-placed)/864e5>60)i.later=true});
  return out};
 window.PL_FMT=d=>d?d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",year:"numeric"}):"";
})();
