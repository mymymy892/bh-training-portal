/* Benevolent House staff onboarding: every item a new hire completes, and the leadership steps.
   Used by the new hire's page (onboard/) and the Staff Dashboard Onboarding tab (admin/onboarding.js).
   basis: why the item is on the list. "rule" = Texas Minimum Standards (26 TAC Chapter 749) or state law,
   "law" = federal or state employment law, "bh" = a Benevolent House requirement. */
(function(){
const OFFICE="(214) 774-4871";
/* Mileage reimbursement per business mile, shown in the offer letter. */
const MILEAGE_RATE=0.45;
/* Monthly cell phone reimbursement, shown in the offer letter. */
const PHONE=25;
/* Benevolent House EIN for the employer box on Form W-4. Leave empty until Ms. Orr provides it. */
const EMPLOYER_EIN="81-3814784";
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=v=>v==null||v===""?"":"$"+Number(v).toFixed(2);
const longDate=iso=>{if(!iso)return "";const d=new Date(iso+"T12:00:00");return d.toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"})};

/* Job descriptions by title. A title without one here shows a note for leadership to add it. */
const JOBS={
"Office Assistant":{
 title:"Office Assistant",
 reports:"Chief Executive Director (Ms. Orr) and Chief Operating Officer (Mr. Orr)",
 summary:"The Office Assistant keeps the Benevolent House office and Resource Center organized and running smoothly. This is a support role. You handle clerical and organizing tasks as directed by Ms. Orr and Mr. Orr, so that the staff who work with children and families have what they need. You do not make decisions about children, families or cases, and you do not provide case management.",
 sections:[
  ["Office support",["File, copy, scan and organize paperwork as directed, keeping every file in its assigned place.","Prepare folders, packets and mailings that staff have assembled or asked for.","Sort incoming mail and deliver it to the right staff member.","Answer the office phone, take clear messages with the caller's name, number and reason for calling, and pass them to the right staff member promptly. Questions about a child, a family or a case are always passed to Ms. Orr, Mr. Orr or Ms. Mashburn.","Keep the office, supply areas and meeting spaces neat, and let leadership know when supplies run low.","Help with other clerical tasks as assigned."]],
  ["Benevolent House Resource Center",["Receive, sort and organize donated clothing, school supplies, toys, books and baby items.","Keep the Resource Center shelves, bins and storage areas clean, labeled and orderly.","Count and record donations received, and keep the donation inventory current.","Set aside and package items for families from a list prepared by staff, including Angel Tree and other seasonal gifts.","Let leadership know when an item is running low or a donation cannot be used."]],
  ["What this role does not include",["This position is not a child placement staff position. It does not include case management or any decision about a child, a family, a placement or a home.","You do not assess, evaluate, recommend, approve or sign anything about a child, a foster, kinship or adoptive family, or an applicant.","You do not draft, type or prepare documents about a child or a family, such as case notes, service plans, assessments, screenings or reports.","You do not write in or change a child's or family's record. Paperwork you handle is filed exactly as staff give it to you.","Your name does not appear in any child's record or foster home record, or on anything Benevolent House submits to DFPS, a Single Source Continuum Contractor or HHSC Licensing.","You are not responsible for contact with children or families. You do not make home visits, attend service planning meetings or court hearings, supervise children, or transport children.","When a family, caseworker or anyone else asks about a child or a case, you take a message and pass it to Ms. Orr, Mr. Orr or Ms. Mashburn."]],
  ["General responsibilities",["Protect confidential information at all times, during and after your employment, including anything you see while filing or copying.","Report any suspected abuse, neglect or exploitation of a child immediately to the Texas Abuse Hotline and to Ms. Orr or Mr. Orr.","Complete all required training on time.","Arrive on time for your scheduled hours and let leadership know in advance if you will be absent or late.","Represent Benevolent House professionally and courteously.","Follow all Benevolent House policies and all state and federal laws, and complete other duties as assigned."]],
  ["Qualifications and working conditions",["A high school diploma or GED.","Dependable, organized and careful with details.","Comfortable with basic office equipment such as a copier and scanner, and with email.","Able to keep a high level of confidentiality.","Able to stand, walk, bend and reach for long periods, and to lift and carry donation boxes of up to 30 pounds.","Good character and judgment that make you a positive example for the children and families Benevolent House serves."]]
 ]},
"Case Manager":{
 title:"Foster Care and Adoption Case Manager",
 reports:"Chief Executive Director (Ms. Orr) and Chief Operating Officer (Mr. Orr)",
 summary:"The Case Manager is the steady, trusted professional each assigned child and family can count on. You supervise foster, kinship and adoptive homes so that every child is safe, well cared for and moving toward permanency, and so that every home meets the Texas Minimum Standards, our contract requirements and Benevolent House's own policies. You also walk adoptive families and their children through the adoption process from placement to consummation.",
 sections:[
  ["Children",["Keep each child's paperwork complete, accurate and current, and file it on time.","Review every document from caregivers and outside agencies when it arrives, request anything missing in writing, and follow up until it is received, telling your supervisor right away about any concern.","Track each child's progress and report to your supervisor regularly.","Coordinate therapy and other support services and collect their documentation.","Meet privately with each child about their placement, family and home, and tell your supervisor right away about any concern.","Attend service planning meetings, court hearings, family group conferences, ARD meetings and psychiatric appointments as required.","Serve as the link between schools, children and caregivers.","Report suspected abuse, neglect or exploitation immediately to the Texas Abuse Hotline and to your supervisor.","Communicate clearly and promptly with the child's DFPS or SSCC caseworker.","Complete required reviews and inquiries thoroughly and on time."]],
  ["Foster, kinship and adoptive families",["Monitor each home for compliance with every applicable regulation and report to your supervisor regularly.","Keep caregivers informed and hold them accountable for the child's service plan.","Visit homes regularly to observe family interactions and the home itself, and report any concern right away.","Coach caregivers in trauma-informed, therapeutic approaches (TST-FC), organization, advocacy and professionalism.","Teach caregivers how to complete agency forms correctly.","Monitor each home's verification and capacity.","Give caregivers clear verbal and written feedback, and act as the link between the child's caseworker and the family."]],
  ["Adoption",["Follow the Benevolent House adoption process.","Help coordinate and attend adoption staffings, presentations, placements and finalizations.","Prepare adoption home study updates and post-placement adoption reports accurately and on time.","Present prospective adoptive families at selection staffings when asked.","Help adoptive families find and apply for resources such as adoption assistance and post-adoption services.","Complete face-to-face supervision visits after adoptive placement (the 14-day visit and monthly visits with all household members) and document each one on time.","Make sure the service plan addresses adoption at placement and is updated within 30 days when needed.","Work with the family's attorney and DFPS, and complete the court paperwork needed for consummation."]],
  ["General responsibilities",["Take part in the on-call rotation for evenings, weekends and backup daily coverage.","Respond to families in crisis using the strategies taught in Benevolent House training.","Complete all required training on time.","Take part in meetings and file audits as scheduled.","Respond to mail, email, phone calls and requests promptly and accurately.","Enter information in agency systems accurately and on time.","Represent Benevolent House professionally in the community.","Help with staff and caregiver training when asked.","Keep complete, current records for each child and family as the Minimum Standards require.","Protect confidential information at all times.","Follow all Benevolent House policies and all state and federal laws, and complete other duties as assigned."]],
  ["Qualifications and working conditions",["A bachelor's degree or higher that meets the child-placement staff qualifications in the Texas Minimum Standards (26 TAC Chapter 749). A degree in social work, psychology, counseling or a related human services field, and related experience, are preferred.","Strong written and spoken communication, organization and time management, and comfort with standard computer software.","A valid driver's license, a safe driving record and current auto insurance, because the role includes driving to homes and may include transporting children.","Ability to work calmly under stress, adapt to changing situations, and keep a high level of confidentiality.","Ability to drive, walk, sit or stand for long periods, and occasionally lift up to 20 pounds.","Good character and judgment that make you a positive role model for children, families and colleagues."]]
 ]}
};

/* The documents a new hire reads and signs. Each one is rewritten in plain language. */
const DOCS={
esign:h=>`<p>Benevolent House keeps its records electronically. This step lets you sign your onboarding documents on screen instead of on paper.</p>
<ul><li>Your electronic signature has the same legal effect as a handwritten signature under the Texas Uniform Electronic Transactions Act and the federal E-SIGN Act.</li>
<li>Each signed document is saved as a PDF with the date and time you signed. You can open your signed copies in the portal at any time while you work for Benevolent House, and you can ask for a paper copy at no cost.</li>
<li>You may choose to sign on paper instead. Tell Ms. Orr, and Benevolent House will arrange it. Choosing paper does not affect your employment.</li>
<li>To sign electronically you need a device with an internet connection and a current web browser, and the ability to open PDF files.</li></ul>
<p>Our full policy, the Benevolent House Electronic Records and Electronic Signatures Policy, is in the staff Library once your onboarding is complete.</p>`,
offer:h=>`<p>We are happy to offer you the position of <b>${esc(h.title)}</b> with Benevolent House. These are the terms of your employment:</p>
<table class="terms">
<tr><th>Position</th><td>${esc(h.title)}, reporting to Ms. Orr, Chief Executive Director, and Mr. Orr, Chief Operating Officer</td></tr>
<tr><th>Pay</th><td>${h.pay_rate?(h.pay_basis==="year"?money(h.pay_rate)+" per year":money(h.pay_rate)+" per hour"):"As discussed with Ms. Orr"}</td></tr>
${h.work_schedule?`<tr><th>Schedule</th><td>${esc(h.work_schedule)}</td></tr>`:""}<tr><th>Paydays</th><td>Benevolent House pays twice a month, on the 15th and on the last day of the month. Pay for work from the 1st through the 15th is paid on the last day of that month. Pay for work from the 16th through the end of the month is paid on the 15th of the next month. If a payday falls on a weekend or holiday, you are paid on the business day before.</td></tr>
${h.mileage===false?"":`<tr><th>Mileage</th><td>${money(MILEAGE_RATE)} per mile for business miles driven in your own vehicle, not including your regular commute. Turn in your mileage log by the 5th of the following month, and it is paid on the 15th of that month (for example, May miles are paid on June 15). A log turned in late is paid on the next 15th.</td></tr>`}
${h.phone_stipend?`<tr><th>Cell phone</th><td>${money(h.phone_stipend)} each month toward your cell phone, which you use for work calls, texts and on-call coverage</td></tr>`:""}
<tr><th>Start date</th><td>Once every required onboarding item is complete and approved. You may not begin working with children or families before then.</td></tr>
<tr><th>Employment</th><td>Employment with Benevolent House is at will. Either you or Benevolent House may end it at any time, with or without cause or notice. Pay schedules, reimbursement rates and policies may change with notice.</td></tr></table>
<p>This offer depends on a satisfactory background check, a negative pre-employment drug screen, a notarized licensing affidavit, proof that you meet the qualifications for the position, and completion of the onboarding steps in this portal.</p>`,
jobdesc:h=>{const j=JOBS[h.title];if(!j)return `<p class="note">Benevolent House will add the job description for this position. Please check back.</p>`;
 return `<p class="lede">${esc(j.summary)}</p><p><b>Reports to:</b> ${esc(j.reports)}</p>`+j.sections.map(([t,l])=>`<h4>${esc(t)}</h4><ul>${l.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`).join("")},
pp:h=>`<p>The Benevolent House Policies and Procedures Manual explains how we work: how we place and support children, how we verify and support families, how we document, and what we expect of every employee.</p>
<p>Along with our own manual, your work is guided by:</p>
<ul><li><b>The Texas Minimum Standards for Child-Placing Agencies</b> (26 Texas Administrative Code, Chapter 749), the rules our license depends on.</li>
<li><b>Our contracts</b> with the Department of Family and Protective Services (DFPS) and the Single Source Continuum Contractors (SSCCs) we serve.</li>
<li><b>Monitoring requirements</b> from the agencies that review our work, including the Youth for Tomorrow (YFT) service indicators.</li></ul>
<p>Your supervisor will walk you through these during orientation, and you can ask about any of them at any time.</p>`,
report:h=>`<p>Every Benevolent House employee is a <b>mandated reporter</b>. Texas law (Family Code §261.101) requires you to report suspected abuse, neglect or exploitation of a child yourself.</p>
<ul><li><b>Report immediately</b> to the Texas Abuse Hotline at <b>1-800-252-5400</b> (24 hours a day), or online at txabusehotline.org when it is not an emergency. If a child is in immediate danger, call 911 first.</li>
<li><b>Then tell Benevolent House</b> right away: the Chief Executive Director or the Chief Operating Officer, and your supervisor.</li>
<li><b>You cannot hand the report off.</b> Telling a coworker or supervisor does not take the place of your own report, and no one at Benevolent House may require you to get permission before you report.</li>
<li>A report made in good faith is protected by law. Failing to report is a criminal offense.</li></ul>`,
conf:h=>`<p>Everything we know about the children, families and staff of Benevolent House is confidential. Children in our care have been through enough; protecting their privacy is part of protecting them.</p>
<ul><li><b>Share only what is needed, only with people who need it</b> for the child's care: Benevolent House staff, the child's DFPS or SSCC caseworker and support team, licensing and monitoring staff, and others the managing conservator approves.</li>
<li><b>Never</b> name a child or share anything about a child or family on social media, in public, or with your own friends and family.</li>
<li>A child may not take part in any media interview or public event where they are identified as a child in foster care without the managing conservator's written consent.</li>
<li>Health information, including HIV status, mental health and substance use information, is protected by state and federal law. Keep it in restricted files and never disclose it without the required consent.</li>
<li>Records are kept in the Benevolent House Google Drive and staff portal, which are password protected. Never download records to a personal device, print them where others can see, or leave a screen open and unattended. Report a lost device or a possible breach to the Chief Executive Director or the Chief Operating Officer the same day.</li>
<li>Your duty of confidentiality continues after you leave Benevolent House.</li></ul>`,
harass:h=>`<p>Benevolent House is committed to a workplace where everyone is treated with dignity and respect. Sexual harassment is against the law (Title VII of the Civil Rights Act of 1964 and the Texas Labor Code) and against our policy.</p>
<p><b>What it is:</b> unwelcome sexual advances, requests for sexual favors, and other verbal or physical conduct of a sexual nature when submitting to it is made a condition of employment, when it is used to make employment decisions, or when it creates an intimidating, hostile or offensive work environment.</p>
<ul><li>This policy covers everyone who works with Benevolent House, including supervisors, coworkers, caregivers and visitors, at work, on the phone, online and at work events.</li>
<li><b>Speak up.</b> Report harassment to your supervisor or to the Chief Executive Director or the Chief Operating Officer. If the concern involves one of them, report to the other. You may also contact the Texas Workforce Commission Civil Rights Division or the U.S. Equal Employment Opportunity Commission.</li>
<li>Every report is looked into promptly and kept as confidential as possible. <b>Retaliation</b> against anyone who reports in good faith or helps with an investigation is strictly prohibited.</li>
<li>Anyone who violates this policy faces discipline up to and including termination.</li></ul>`,
drug:h=>`<p>Children in care deserve adults who are clear-headed and safe. Benevolent House follows the HHSC model drug testing policy for residential child-care operations (Human Resources Code §42.057).</p>
<ul><li><b>Pre-employment test.</b> You must pass a drug screen before you provide care to or have access to any child in care. Benevolent House pays for required tests.</li>
<li><b>Random testing.</b> Every employee is subject to random, unannounced testing while employed.</li>
<li><b>Reasonable suspicion.</b> You may be tested within 24 hours if there is good cause to believe you may be under the influence, including when DFPS asks during an investigation, and after an accident during work.</li>
<li>Testing screens at minimum for marijuana, cocaine, opiates, amphetamines and PCP, and is done by a certified laboratory or an approved method. Results are kept confidential.</li>
<li><b>At work</b> you may not use, possess, sell or be under the influence of alcohol or illegal drugs, or misuse prescription drugs. Tell your supervisor if a prescribed medication could affect your ability to work safely.</li>
<li>Tell the Chief Executive Director or the Chief Operating Officer within 24 hours of any drug- or alcohol-related arrest, charge or conviction.</li>
<li>Refusing a test, or a positive result, may lead to not being hired or to discipline up to and including termination. You may explain a positive result, ask for an independent retest of the sample at your own expense, or ask for a medical review.</li></ul>`,
noncomp:h=>`<p>Benevolent House invests in its staff, and our families trust us. This agreement protects those relationships.</p>
<ul><li><b>What Benevolent House provides.</b> Benevolent House will give you confidential information you would not otherwise have, including information about our foster and adoptive families, our recruitment and referral sources, our policies and forms, and our training, and specialized training in our treatment model. You agree to keep it confidential during and after your employment.</li>
<li><b>Not starting a competing agency.</b> Because you receive that information, while you work for Benevolent House and for <b>six (6) months</b> after you leave, you agree not to own, start or help start a licensed child-placing agency within <b>sixty (60) miles</b> of the Benevolent House office in Red Oak, Texas. Working for another agency as an employee is not restricted by this agreement.</li>
<li><b>Not recruiting our families.</b> For <b>twelve (12) months</b> after you leave, you agree not to ask or encourage any foster or adoptive family verified by Benevolent House while you worked here to transfer to another child-placing agency.</li>
<li><b>Fair limits.</b> If a court finds any part of this agreement broader than Texas law allows, the court may narrow it to what is reasonable, and the rest of the agreement stays in effect.</li></ul>`,
handbook:h=>`<p>The Benevolent House Employee Handbook covers work hours, time off, pay and timekeeping, conduct, safety, technology use and the other day-to-day expectations of working here. Please read it in full before you sign.</p>`,
bgc:h=>`<p>Benevolent House must complete criminal history and central registry background checks before you may work with children (Texas Human Resources Code Chapter 42 and 26 TAC Chapter 745). This includes a fingerprint-based check. The information below is used only for those checks.</p>
<p>By signing, you give Benevolent House permission to obtain your criminal history record and abuse and neglect history now and during your employment. You understand that this information will be used, in part, to decide whether you are eligible to work with children; that you will have the chance to review any record and ask for a correction if you believe it is wrong; and that this authorization covers this check and any later checks required while you work for Benevolent House.</p>`,
dd:h=>`<p>Direct deposit is the fastest and safest way to receive your pay and reimbursements.</p>
<p>By signing, you authorize Benevolent House to deposit your pay and expense reimbursements into the account below, and, if a deposit is made in error, to make an entry to correct it. This authorization stays in effect until you notify Benevolent House in writing; changes take one to two pay periods to process.</p>`,
w4:h=>`<p>The IRS Form W-4 tells Benevolent House how much federal income tax to withhold from your pay. Fill in Step 1 and Step 5. Complete Steps 2, 3 and 4 only if they apply to you. If you are not sure, the IRS Tax Withholding Estimator at irs.gov/W4App can help. Benevolent House cannot give you tax advice.</p>`,
emerg:h=>`<p>If something happens to you at work or while on call, who should we contact?</p>`,
affidavit:h=>`<p>Texas law (Human Resources Code §42.059) requires every applicant for a position at a child-placing agency to sign a <b>Licensing Affidavit for Applicants for Employment</b> in front of a notary. Benevolent House cannot hire you without it.</p>
<ol><li>Fill in the box below and press <b>Make my affidavit</b>. The portal prepares the affidavit with your name filled in. Print it.</li>
<li><b>Do not sign it yet.</b> Benevolent House has notaries on staff, at no cost to you: bring the unsigned affidavit to <b>Ms. Orr or Ms. Mashburn</b> and sign it in front of her. You may also use any other notary public.</li>
<li>Upload the signed, notarized affidavit here. If you signed it in front of Ms. Orr or Ms. Mashburn, Benevolent House can upload it for you.</li></ol>`,
cpr:h=>`<p>Benevolent House staff keep a current CPR and First Aid certification. If you already have a current card, add your class date and upload a photo or PDF of your card. If you need a class, Benevolent House teaches CPR and First Aid in person at no cost to you; ask us to schedule you.</p>`,
driving:h=>`<p>Benevolent House requests a <b>3-year Texas driving record</b> for every employee, because staff drive to homes and may transport children to visits or appointments when needed. It takes about 10 minutes online.</p>
<p><b>Have these ready:</b> your Texas driver's license, your date of birth, the last 4 digits of your Social Security number, and a debit or credit card. You will also need the <b>audit number</b> printed on your license (on newer licenses it is a long number on the front; the DPS page shows where to find it).</p>
<ol><li>Open the <a href="https://txapps.texas.gov/tolapp/txldrcdr/TXDPSLicenseeManager" target="_blank" rel="noopener">Texas DPS driver record order page</a> (the official Texas.gov site).</li>
<li>Sign in with your license number, date of birth, the last 4 digits of your Social Security number and your audit number.</li>
<li>Choose <b>Type 2A, Certified 3-year history</b>. DPS charges about $10.</li>
<li>Pay with your card, then choose to save or print the record as a PDF.</li>
<li>Upload that PDF below.</li></ol>
<p class="small">More help: <a href="https://www.dps.texas.gov/section/driver-license/how-order-driver-record" target="_blank" rel="noopener">How to order a driver record</a> (Texas DPS). If you hold a license from another state, upload that state's driving record for the last three years.</p>`
};

const ITEMS=[
 /* ---------- Step 1 ---------- */
 {key:"esign",grp:"start",title:"Consent to sign electronically",pdfTitle:"Consent to Electronic Records and Signatures",short:"Lets you sign everything on screen.",kind:"sign",doc:"esign",basis:"law",basisText:"Texas Business and Commerce Code Chapter 322 and the federal E-SIGN Act",
  attest:"I agree to use electronic records and electronic signatures for my Benevolent House employment documents."},
 {key:"offer",grp:"start",title:"Accept your offer",pdfTitle:"Offer of Employment",short:"Your position, pay and start date.",kind:"sign",doc:"offer",basis:"bh",
  attest:"I accept this offer of employment and its terms."},
 {key:"jobdesc",grp:"start",title:"Your job description",pdfTitle:"Job Description Acknowledgment",short:"What the role involves.",kind:"sign",doc:"jobdesc",basis:"rule",basisText:"Texas Minimum Standards (26 TAC Chapter 749) personnel records: a current job description",
  attest:"I have read and received my job description, and I can perform the essential duties of this position with or without reasonable accommodation."},
 /* ---------- Step 2: policies ---------- */
 {key:"report",grp:"policy",title:"Reporting abuse and neglect",short:"You are a mandated reporter.",kind:"sign",doc:"report",basis:"rule",basisText:"Texas Minimum Standards (26 TAC Chapter 749) personnel records: signed statement on reporting abuse, neglect and exploitation",
  attest:"I understand that I must immediately report any suspected abuse, neglect or exploitation of a child to the Texas Abuse Hotline myself, and also tell the Chief Executive Director or the Chief Operating Officer."},
 {key:"pp",grp:"policy",title:"Policies and Procedures Manual",short:"How Benevolent House works.",kind:"sign",doc:"pp",basis:"rule",basisText:"Texas Minimum Standards (26 TAC Chapter 749) personnel records: signed statement that the employee read the agency's policies",readDoc:"pp_manual",
  attest:"I have received and read the Benevolent House Policies and Procedures Manual, and I am aware of the Texas Minimum Standards, our DFPS and SSCC contract requirements and the YFT monitoring indicators."},
 {key:"handbook",grp:"policy",title:"Employee Handbook",short:"Day-to-day expectations.",kind:"sign",doc:"handbook",basis:"bh",readDoc:"handbook",
  attest:"I have received and read the Benevolent House Employee Handbook and agree to follow it."},
 {key:"conf",grp:"policy",title:"Confidentiality",short:"Protecting children's and families' privacy.",kind:"sign",doc:"conf",basis:"bh",basisText:"Texas Minimum Standards (26 TAC Chapter 749) confidentiality requirements",
  attest:"I understand and will follow the Benevolent House confidentiality policy, during and after my employment."},
 {key:"harass",grp:"policy",title:"Harassment-free workplace",short:"Respect, reporting and no retaliation.",kind:"sign",doc:"harass",basis:"bh",
  attest:"I have read and received the Benevolent House sexual harassment policy and understand my responsibilities under it."},
 {key:"drug",grp:"policy",title:"Drug and alcohol testing",short:"Pre-employment and random testing.",kind:"sign",doc:"drug",basis:"rule",basisText:"Human Resources Code §42.057 and the HHSC drug testing rules: each applicant receives the policy and signs consent",
  attest:"I have read and received the Benevolent House drug and alcohol testing policy. I consent to pre-employment, random and reasonable-suspicion testing, and I allow Benevolent House leadership and the testing facility to share my test procedures and results with each other."},
 {key:"noncomp",grp:"policy",title:"Non-competition agreement",short:"Protecting our families and our work.",kind:"sign",doc:"noncomp",basis:"bh",
  attest:"I agree to the Benevolent House non-competition terms above."},
 /* ---------- Step 3: forms ---------- */
 {key:"bgc",grp:"forms",title:"Background check consent",short:"Needed before you may work with children.",kind:"form",doc:"bgc",basis:"rule",basisText:"Human Resources Code Chapter 42 and 26 TAC Chapter 745 background checks",private:true,
  fields:[["legal_name","Full legal name (as it appears on your driver's license)","text",1],["other_names","Other names you have used (maiden, married, nicknames)","text"],["dob","Date of birth","date",1],["ssn","Social Security number","ssn",1],["sex","Sex","select",1,["Female","Male"]],["race","Race (required by the Texas DPS fingerprint system)","select",1,["Black or African American","White","Asian or Pacific Islander","American Indian or Alaska Native","Other"]],["hispanic","Hispanic or Latino","select",1,["No","Yes"]],["dl_number","Driver's license number","text",1],["dl_state","State that issued it","text",1],["phone","Cell phone","tel",1],["address","Current street address","text",1],["city","City","text",1],["state","State","text",1],["zip","ZIP code","text",1],["tx_cities","Other Texas cities you have lived in","text"],["out_of_state","Have you lived outside Texas in the last 5 years?","select",1,["No","Yes"]],["out_states","If yes, which states?","text"]],
  attest:"I give Benevolent House permission to obtain my criminal history and abuse and neglect history as described above. The information I gave is true and complete."},
 {key:"dd",grp:"forms",title:"Direct deposit",short:"How you get paid.",kind:"form",doc:"dd",basis:"bh",private:true,
  fields:[["choice","How would you like to be paid?","radio",1,["Direct deposit to my bank account","Paper check (I decline direct deposit)"]],["bank","Bank or credit union","text"],["acct_type","Account type","select",0,["Checking","Savings"]],["routing","Routing number (9 digits)","digits"],["account","Account number","digits"],["proof","Voided check or bank letter showing your name and account","file"]],
  attest:"I authorize Benevolent House to make deposits, and corrections of deposits made in error, as described above."},
 {key:"w4",grp:"forms",title:"Federal tax withholding (IRS Form W-4)",short:"The official 2026 IRS form.",kind:"w4",doc:"w4",basis:"law",basisText:"Internal Revenue Code: Form W-4 for federal income tax withholding",private:true,
  attest:"Under penalties of perjury, I declare that this certificate, to the best of my knowledge and belief, is true, correct, and complete."},
 {key:"emerg",grp:"forms",title:"Emergency contacts",short:"Who we call if you need help.",kind:"form",doc:"emerg",basis:"bh",private:true,
  fields:[["c1_name","Contact 1: name","text",1],["c1_rel","Relationship","text",1],["c1_phone","Phone","tel",1],["c2_name","Contact 2: name","text"],["c2_rel","Relationship","text"],["c2_phone","Phone","tel"],["health","Anything we should know to help you in an emergency (optional)","textarea"]],
  attest:"Benevolent House may contact these people if I have an emergency at work."},
 /* ---------- Step 4: documents ---------- */
 {key:"resume",grp:"docs",title:"Resume",short:"Your work history.",kind:"upload",basis:"rule",basisText:"Texas Minimum Standards (26 TAC Chapter 749) personnel records: how the employee meets the qualifications for the position"},
 {key:"education",grp:"docs",title:"Diploma or college transcript",short:"Proof of your degree.",kind:"upload",basis:"rule",basisText:"Texas Minimum Standards (26 TAC Chapter 749) personnel records: proof of the education the position requires",
  help:"Upload your diploma or an official or unofficial transcript showing your degree and the date it was awarded."},
 {key:"license",grp:"docs",title:"Driver's license",short:"Front and back.",kind:"upload",multi:true,basis:"rule",basisText:"Texas Minimum Standards (26 TAC Chapter 749) personnel records: for staff who transport children",private:true,
  help:"Take a clear photo of the front and the back of your license, or upload one PDF with both sides."},
 {key:"sscard",grp:"docs",title:"Social Security card",short:"A photo of your card.",kind:"upload",private:true,basis:"bh",
  help:"Take a clear photo of your Social Security card, or upload a PDF. Only you and the Benevolent House staff who handle onboarding can open it."},
 {key:"driving",grp:"docs",title:"3-year driving record",short:"From the Texas DPS.",kind:"upload",doc:"driving",basis:"rule",basisText:"Texas Minimum Standards (26 TAC Chapter 749) personnel records: a DPS driver's license check from the last 12 months for staff who transport children; Benevolent House asks for 3 years"},
 {key:"insurance",grp:"docs",title:"Proof of auto insurance",short:"Your current insurance card.",kind:"upload",basis:"bh"},
 {key:"cpr",grp:"docs",title:"CPR and First Aid",short:"Add your current card, or ask us to schedule your class.",kind:"cpr",doc:"cpr",basis:"bh"},
 {key:"affidavit",grp:"docs",title:"Notarized licensing affidavit",short:"Signed in front of a notary.",kind:"affidavit",doc:"affidavit",basis:"rule",basisText:"Human Resources Code §42.059: notarized Licensing Affidavit for Applicants for Employment"},
 /* ---------- Leadership steps (the hire sees their status only) ---------- */
 {key:"lead_bgc",grp:"lead",title:"Background check requested and cleared",short:"Recorded by Benevolent House.",kind:"lead",basis:"rule",basisText:"Texas Minimum Standards (26 TAC Chapter 749) personnel records: documentation that the background checks were requested",
  fields:[["requested","Date requested","date",1],["cleared","Date cleared (eligible)","date"],["proof","CLASS background check request (the printout from when it was entered in CLASS)","file"],["result","Eligibility result from CLASS (optional)","file"]]},
 {key:"lead_drug",grp:"lead",title:"Pre-employment drug screen (Concentra)",short:"Ms. Orr sends your Concentra authorization. Go to Concentra to test.",kind:"lead",basis:"rule",basisText:"Human Resources Code §42.057 and the HHSC drug testing rules: before direct care or access to children",
  fields:[["auth","Date Concentra authorization sent","date",1],["exp","Authorization expires","date"],["authdoc","Concentra authorization (she can open it)","file"],["date","Date completed","date"],["result","Result","select",1,["Pending","Negative"]],["proof","Concentra result","file"]]},
 {key:"lead_tb",grp:"lead",title:"Tuberculosis (TB) test (Concentra)",short:"Done at Concentra with the same authorization.",kind:"lead",basis:"bh",
  fields:[["auth","Date Concentra authorization sent","date",1],["exp","Authorization expires","date"],["authdoc","Concentra authorization (she can open it)","file"],["date","Date completed","date"],["result","Result","select",1,["Pending","Negative"]],["proof","TB result","file"]]},
 {key:"lead_i9",grp:"lead",title:"Form I-9 completed in person",short:"Recorded by Benevolent House.",kind:"lead",basis:"law",basisText:"Immigration Reform and Control Act: Form I-9 Section 1 by the first day of work, Section 2 within 3 business days",
  fields:[["date","Date Section 2 was completed","date",1],["proof","Completed Form I-9","file"]]},
];
const GROUPS=[["start","Welcome","Accept your offer and review your role."],["policy","Policies you sign","Read each policy and sign that you received it."],["forms","Employment forms","Background check, pay and tax forms."],["docs","Documents to upload","Copies Benevolent House keeps in your personnel record."],["lead","Steps Benevolent House completes","You will see each one checked off here."]];

window.OB={ITEMS,GROUPS,DOCS,JOBS,OFFICE,PHONE,MILEAGE_RATE,EMPLOYER_EIN,esc,money,longDate,
 required:h=>ITEMS.filter(i=>!i.optional),
 hireItems:()=>ITEMS.filter(i=>i.grp!=="lead"),
 basisLabel:i=>i.basis==="rule"?"Required by Texas rule":i.basis==="law"?"Required by law":"Benevolent House requirement"};
})();
