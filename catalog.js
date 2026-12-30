/* Benevolent House training catalog: shared by the portal home and the admin page */
window.CATALOG=[
 {code:"T3C-PP", dueBy:"2026-11-17", renew:0, aud:"both", title:"T3C Policy and Procedure Training (Core Session)", hours:2, who:"All caregivers, all staff, contracted providers", freq:"Once, then annual 1-hour refresher", status:"live", group:"T3C Credential", module:"t3c_core", req:true,
  blurb:"What changes and what stays the same under Texas Child-Centered Care. Required before Benevolent House operates under its Active Full Credential."},
 {code:"T3C-PP-S", dueBy:"2026-11-17", renew:0, aud:"staff", title:"T3C Policy and Procedure Training (Staff Session)", hours:1, who:"Every staff member who carries out a T3C function", freq:"Once, before carrying out a T3C function; then the annual 1-hour refresher", status:"live", group:"T3C Credential", module:"t3c_staff", req:true,
  blurb:"The procedures staff carry out: referrals, reviews and confirmations, documenting engagement, aftercare, credentialing homes, and CQI data."},
 {code:"TST-8", renew:0, aud:"both", title:"Trauma Systems Therapy for Foster Care (TST-FC) Pre-Service", hours:8, who:"All caregivers and staff", freq:"Once, before the home is verified (staff: before working with children)", status:"live", module:"tst8", group:"T3C Credential", req:true,
  blurb:"Benevolent House's treatment model, online. Follow John through his first months with the Sullivans: what trauma does inside a child, finding the pattern, what to do in the moment, and safe and responsive care. Narrated, with videos, practice and a 35-question knowledge check."},
 {code:"TST-OV", renew:12, aud:"billing", title:"TST-FC Overview for Contracted Billing Staff", hours:1, who:"Contracted billing staff (Back Office)", freq:"Before billing a T3C Service Package, then every 12 months", status:"record", group:"T3C Credential", req:true,
  blurb:"One hour: what TST-FC is and why Benevolent House uses it (40 minutes, from the opening and Module 1), and the Service Packages and billing requirements (20 minutes), which is the billing portion of the T3C Policy and Procedure Training."},
{code:"TST-Q", renew:3, cycle:"quarter", start:"2027-01-01", window:45, aud:"both", title:"TST-FC Ongoing Training (Quarterly Sessions)", hours:1, who:"All caregivers and staff", freq:"Four 1-hour sessions a year, one each quarter", status:"live", module:"tst-q", group:"T3C Credential", req:true,
  blurb:"Session 1, The Alarm System, is open now: what trauma is, the low road, fight, flight and freeze, and updating your child's Managing Emotions Guide. Sessions 2 to 4 open in their quarters."},
 {code:"CWB", renew:3, cycle:"quarter", window:45, aud:"caregiver", link:"https://form.jotform.com/252847200087052", linkNote:"Fill it out once each quarter, by the last day of January, April, July or October. Then come back here and click I sent my check-in.", selfDone:true, linkLabel:"Open the check-in", title:"Quarterly Caregiver Well-Being and Support Check-In", hours:0, who:"All caregivers", freq:"Once each quarter, same cycle for every family", status:"record", group:"T3C Credential", req:true,
  blurb:"A short check-in on how you and your household are doing, so Benevolent House can support you."},
 {code:"HT-BTO", renew:0, aud:"none", title:"Human Trafficking Training (Be The One, earlier course)", hours:2, who:"Earlier records only", freq:"Replaced by the DFPS Universal course in November 2026", status:"record", group:"Required Annual",
  blurb:"Kept on the training log for the record. The Universal Human Trafficking Prevention course replaces it."},
 {code:"HT", dueBy:"2026-11-17", renew:12, aud:"both", title:"Universal Human Trafficking Prevention", hours:1.5, who:"All caregivers and staff", freq:"Pre-service or orientation, then every 12 months", status:"live", module:"ht", group:"Required Annual", req:true,
  blurb:"The DFPS Universal Human Trafficking Prevention curriculum, taught by Haddie Mashburn, a DFPS-trained Benevolent House trainer. Narrated, with videos and a knowledge check."},
 {code:"LT-OR", renew:0, aud:"provider", title:"Licensed Therapist Orientation", hours:2, who:"Contracted Licensed Therapist", freq:"Once, before giving input on any child's plan; then TST-FC quarterly Sessions 2 and 3 each year", status:"live", group:"T3C Credential", module:"lt-or",
  blurb:"Nine months with Malik: the TST-FC model, the Managing Emotions Guide, safety and crisis plans, and your input at each 90-day review."},
 {code:"ORI", renew:0, aud:"both", title:"Benevolent House Orientation: Welcome to the Team", hours:1, who:"New caregivers and staff", freq:"Once, before verification or before starting work", status:"live", module:"ori", group:"Pre-Service",
  blurb:"Follow Amber and Ryan Kowalski from verification day through their first placement. Who we are, the rules that guide every home, the agreement you sign, prudent parenting, and who to call."},
 {code:"PAPH", renew:12, aud:"both", title:"Prevention of Aggression and Physical Holds (PAPH)", hours:8, who:"All caregivers and staff", freq:"Before caring for a child, then every year", status:"live", module:"paph", group:"Required Annual",
  blurb:"A season with the Kesslers: why behavior happens, preventing a crisis, bringing a child back down, and the strict rules for a hold. Complete the online part here, then the in-person skills session with Benevolent House staff."},
 {code:"SP", renew:12, aud:"both", title:"Suicide Prevention and Screening: Ask Directly", hours:1, who:"All caregivers and staff", freq:"Annual", status:"live", module:"sp", group:"Required Annual",
  blurb:"A season with the Carvers and Kayla. Notice the signs, practice asking the hardest question out loud, learn what the screening means, and help build a safety plan."},
 {code:"ASK", renew:24, aud:"both", link:"https://texassuicideprevention.org/training/ask-basic-gatekeeper/", linkNote:"After you register, choose the AS+K? Basic Gatekeeper Training.", title:"AS+K (Ask about Suicide to Save a Life)", hours:1, who:"All caregivers and staff", freq:"Every two years", status:"record", group:"Every Two Years",
  blurb:"Outside training. Upload your certificate to record it."},
 {code:"CC", renew:12, aud:"both", title:"Cultural Competence: Walk in Their Shoes", hours:3, who:"All caregivers and staff", freq:"Annual", status:"live", module:"cc", group:"Required Annual",
  blurb:"A year with the Hollands as three children join their home. See it through the children's eyes, make the calls at the dinner table, on wash day and in the driveway, and build your Cultural Connections Plan."},
 {code:"CYB", renew:12, aud:"both", title:"Cybersecurity Awareness: Safe Online, Together", hours:1, who:"All caregivers and staff", freq:"Annual", status:"live", module:"cyb", group:"Required Annual",
  blurb:"A week with Diane and the two teens in her care, worked through on a pretend phone. Spot the messages that are not what they seem, decide what to do at eleven at night, and write your family tech plan."},
 {code:"DFPS-CYB", renew:12, aud:"staff", title:"DFPS Cybersecurity Training Certification (Form 4530)", hours:1, who:"Staff with DFPS system access", freq:"Annual, by June 30", status:"record", group:"Required Annual",
  blurb:"Taken on the DFPS site. Record the completion date here and keep Form 4530 on file."},
 {code:"DOC", renew:0, aud:"both", title:"Documentation and STAR Health: If It Isn't Written Down", hours:2, who:"Caregivers and staff", freq:"Once, before the home is verified (staff: before working with children)", status:"live", module:"doc", group:"Pre-Service",
  blurb:"Sofia's first month with the Nguyens. Write notes that help, keep the records every child needs, protect her privacy, and get STAR Health, 3 in 30, school and court paperwork right."},
 {code:"EDP", renew:0, aud:"caregiver", title:"Emergency Preparedness and Water Safety: Ready Before It Happens", hours:2, who:"All caregivers", freq:"Once, before the home is verified", status:"live", module:"edp", group:"Pre-Service",
  blurb:"A year with the Johnsons. Build the written plan the state requires, pack the go-bag, get through a tornado warning at two in the morning, and make the right calls at the lake and the backyard pool."},
 {code:"EC", renew:12, aud:"both", title:"Empowering Care: Positive Discipline in Foster Care", hours:2, who:"All caregivers and staff", freq:"Annual", status:"live", group:"Required Annual", module:"ec",
  blurb:"A month with the Coleman family: discipline that teaches, praise that works, consequences that make sense, and calming hard moments before they boil over."},
 {code:"SIS", renew:0, aud:"caregiver", title:"Safe Infant Sleep", hours:1, who:"Caregivers in homes that care for a child younger than two", freq:"Before caring for a child younger than two", status:"live", module:"sis", group:"Pre-Service",
  blurb:"A few months with Dana and Terrence Whitfield and baby Zuri. Set up a safe crib, get through the three a.m. feeding, say no kindly to well-meaning advice, and learn what changes when a baby starts to roll."},
 {code:"SIR", renew:0, aud:"both", title:"Serious Incident Reporting", hours:1.5, who:"All caregivers and staff", freq:"Once, within 14 days of verification or hire", status:"live", group:"Pre-Service", module:"sir",
  blurb:"One week with the Delgado family: what counts as a serious incident, who to call, how fast, and what to write down."},
 {code:"SCPC", renew:12, aud:"both", title:"Supporting Children Through Purposeful Care", hours:2, who:"All caregivers and staff", freq:"Annual", status:"live", group:"Required Annual", module:"scpc",
  blurb:"Six weeks with the Bennett family: supervision, discipline that teaches, and the rights of every child in care."},
 {code:"ITP", renew:12, aud:"caregiver", form:true, req:true, title:"Individual Training Plan", hours:0, who:"All caregivers", freq:"Every year, signed by each caregiver", status:"record", group:"Required Annual", linkNote:"Built for you from your training record and the children your home serves. Look it over and sign it right on the screen.",
  blurb:"Your training plan for the next 12 months: the trainings due for you and the ones that fit the children your home serves."},
 {code:"MC", renew:12, aud:"both", req:true, link:"https://www.dfps.texas.gov/training/medical_consent/default.asp", linkNote:"After the training, sign Form 2759. It is listed right below this training.", title:"DFPS Medical Consent Training", hours:2.5, who:"All caregivers and staff", freq:"Annual", status:"record", group:"DFPS Online (record)",
  blurb:"DFPS medical consent training. Record the completion date here."},
 {code:"F2759", renew:12, aud:"both", form:true, req:true, linkNote:"Sign it right on the screen. Your name and your Medical Consent training date are filled in for you.", title:"Form 2759: Acknowledgement of Medical Consent Training", hours:0, who:"All caregivers and staff", freq:"Annual, signed the same day as the Medical Consent training", status:"record", group:"DFPS Online (record)",
  blurb:"The signed DFPS form that goes with the Medical Consent training. Benevolent House keeps it in your file and gives a copy to the caseworker."},
 {code:"DFPS-MR", renew:12, aud:"both", link:"https://learninghub.dfps.texas.gov/course/index.php?categoryid=9", linkNote:"Choose Mandatory Reporting Community Response for Youth and Families.", title:"DFPS Mandatory Reporting Community Response Training", hours:1, who:"All caregivers and staff", freq:"Pre-service, then annual", status:"record", group:"DFPS Online (record)", req:true,
  blurb:"Taken on the DFPS site. Record the completion date here."},
 {code:"DFPS-PM", renew:12, aud:"both", link:"https://www.dfps.texas.gov/Training/Psychotropic_Medication/default.asp", title:"DFPS Psychotropic Medication Training", hours:2, who:"All caregivers and staff", freq:"Pre-service, then annual", status:"record", group:"DFPS Online (record)", req:true,
  blurb:"Taken on the DFPS site. Required for the Mental & Behavioral Health credential."},
 {code:"DFPS-TIC", renew:12, aud:"both", link:"https://www.dfps.texas.gov/Training/Trauma_Informed_Care/default.asp", title:"DFPS Trauma Informed Care Training", hours:2, who:"All caregivers and staff", freq:"Pre-service, then annual", status:"record", group:"DFPS Online (record)", req:true,
  blurb:"Taken on the DFPS site. Record the completion date here."},
 {code:"DFPS-NOR", renew:12, aud:"both", link:"https://www.dfps.texas.gov/training/normalcy/index.asp", title:"DFPS Normalcy Training", hours:2, who:"All caregivers and staff", freq:"Pre-service, then annual", status:"record", group:"DFPS Online (record)", req:true,
  blurb:"Taken on the DFPS site. Record the completion date here."},
 {code:"DFPS-SA", renew:12, window:30, aud:"both", link:"https://traininghub.dfps.texas.gov/course/view.php?id=17", linkNote:"DFPS asks you to sign in or create a free account first. Benevolent House adds you to the DFPS Provider Portal before you can create the account, so call the office if it will not let you in. DFPS only lets you take this training within 30 days of your due date.", title:"DFPS Preventing and Recognizing Sexual Abuse Training", hours:1.5, who:"All caregivers and staff", freq:"Pre-service, then annual", status:"record", group:"DFPS Online (record)", req:true,
  blurb:"Taken on the DFPS site. Record the completion date here."},
 {code:"DFPS-TS", renew:0, aud:"both", title:"Transportation Safety", hours:2, who:"All caregivers and staff", freq:"Pre-service", status:"live", module:"ts", group:"Pre-Service",
  blurb:"Ride along with Marisol and Luis Ramirez as three siblings join their home. Pick the right seat for each child, install it right, buckle up, and keep every child safe from the driveway to the doctor's office and back."},
 {code:"DFPS-IC", renew:0, aud:"both", title:"Infection Control and Communicable Disease", hours:1, who:"All caregivers and staff", freq:"Pre-service (staff: within 30 days of hire)", status:"live", module:"ic", group:"Pre-Service",
  blurb:"A busy few weeks with the Pattersons as Jaylen and Aria join their home. Wash up the right way, handle lice with kindness, clean up a stomach bug, care for a bloody knee, and know when to call Benevolent House."},
 {code:"DFPS-SB", renew:0, aud:"both", title:"Shaken Baby, SIDS and Early Brain Development", hours:1, who:"Caregivers of infants, and all staff", freq:"Pre-service", status:"live", module:"sb", group:"Pre-Service",
  blurb:"The first months with Gloria and Walter Hayes as their newborn granddaughter comes to live with them. How a baby's brain grows, why babies cry, staying calm when the crying will not stop, and the safe sleep steps that protect every baby."},
 {code:"DFPS-RP", renew:0, aud:"both", link:"https://www.dfps.texas.gov/Training/Runaway_Prevention/index.asp", title:"DFPS Runaway Prevention Training", hours:1, who:"All caregivers and staff", freq:"Pre-service", status:"record", group:"DFPS Online (record)",
  blurb:"Taken on the DFPS site. Record the completion date here."},
 {code:"CPR", renew:24, aud:"both", bhOffer:"Benevolent House offers First Aid and CPR for $40 per caregiver, taught by our HSI-certified trainers. You may also use another approved provider.", title:"CPR and First Aid", hours:2, who:"All caregivers and staff", freq:"Per certificate expiration", status:"record", group:"Outside Certificates",
  blurb:"Hands-on certification every two years. Take it with Benevolent House or another approved provider, then add your date and upload your card."},
];

/* When a training is due again: renew = months between completions (0 = once). */
/* calendar month and year in Central time, so a check-in late on the last evening of a quarter counts for that quarter */
window.BH_CT=function(d){try{const p=new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",year:"numeric",month:"numeric"}).formatToParts(d);return{y:+p.find(x=>x.type==="year").value,m:+p.find(x=>x.type==="month").value-1}}catch(e){return{y:d.getFullYear(),m:d.getMonth()}}};
/* Dec 30, 2026 (Ms. Orr): BH's quarters are January to March, April to June, July to September and October to December,
   each due by the last day of its first month (January 31, April 30, July 31, October 31), for every quarterly item. */
window.BH_QIDX=function(d){const t=window.BH_CT(d);return t.y*4+Math.floor(t.m/3)};
window.BH_QDAY=function(i){return new Date(Math.floor(i/4),(i%4)*3+1,0,12)};
/* Next due date of a quarterly item. dates: every day it was completed. since: the day the home became active or the staff member joined.
   A completion counts for the quarter it falls in, so one turned in late in February or March still counts for January and April stays due.
   Once a quarter is done, another completion in the 45 days before the next due date counts for that next quarter.
   Never done: the first quarter due on or after "since" stays due, and shows as past due, until it is done.
   The portal counts from the quarter due January 31, 2027; anything done in the last two months of 2026 counts for it. */
window.BH_QNEXT=function(c,dates,since,now){const first=2027*4,open=Date.UTC(2026,10,1,6);let last=-1;
 (dates||[]).map(x=>new Date(x)).filter(t=>!isNaN(t)).sort((a,b)=>a-b).filter((t,k,A)=>!k||t.toDateString()!==A[k-1].toDateString()).forEach(t=>{let i=window.BH_QIDX(t);
  if(i<first)i=(c.start||t.getTime()>=open)?first:i;
  else if(i<=last&&window.BH_QDAY(i+1)-t<=45*864e5)i++;
  if(i>last)last=i});
 if(last>=0)return window.BH_QDAY(Math.max(last+1,first));
 const from=since?new Date(String(since).slice(0,10)+"T12:00:00"):now;let i=window.BH_QIDX(isNaN(from)?now:from);
 if(window.BH_QDAY(i)<from&&window.BH_CT(from).m%3>0)i++;
 return window.BH_QDAY(Math.max(i,first))};
window.BH_DUE=function(c,iso,now,all){now=now||new Date();
 if(c&&c.cycle==="quarter")return window.BH_QNEXT(c,(all||[]).concat(iso||[]),c.qSince,now);
 if(!c||!iso)return null;const m=+c.renew||0;if(!m)return null;const t=new Date(iso);if(isNaN(t))return null;const n=new Date(t);n.setMonth(n.getMonth()+m);return n};
/* Which trainings a person sees: caregivers see caregiver trainings, staff see staff trainings,
   contracted providers see their orientation and the T3C core session. */
window.BH_GROUP=function(type){if(!type)return "all";if(type==="Staff")return "staff";if(type==="Contracted Provider")return "provider";if(type==="Contracted Billing")return "billing";return "caregiver"};
window.BH_FOR=function(c,type){const g=window.BH_GROUP(type);if(c.aud==="billing"||g==="billing")return c.aud==="billing"&&g==="billing";if(g==="all")return true;if(g==="provider")return c.aud==="provider"||c.code==="T3C-PP";return c.aud==="both"||c.aud===g};
/* Cover picture for each training tile, and the order groups appear in for families */
window.BH_COVER=function(c){return "covers/"+String(c.code).toLowerCase()+".jpg"};
window.BH_GROUPS=[["Pre-Service","Complete before your first placement."],["T3C Credential","Required for Benevolent House's T3C credential."],["Required Annual","Completed every year to keep your home current."],["Every Two Years","Completed every two years."],["DFPS Online (record)","Taken on the DFPS or partner website. Record your completion here."],["Outside Certificates","Hands-on certifications from an outside provider."]];
/* Dec 19, 2026 (Ms. Orr): one-time pre-service trainings. Families and staff on the roster before the portal completed these
   already (on file with Benevolent House), so for them these are not shown as due. Applicants and new hires take them in the portal. */
window.BH_PRE_ONCE=new Set(["TST-8","ORI","DOC","EDP","SIS","SIR","DFPS-TS","DFPS-IC","DFPS-SB","DFPS-RP"]);
/* Days before the due date that a training shows as coming due (some DFPS trainings can only be taken in the last 30 days) */
window.BH_WINDOW=function(c){return +(c&&c.window)||90};
