/* Benevolent House applicant portal: every form, upload and staff step on the way to verification.
   Used by the family's page (apply/) and the Staff Dashboard Applicants tab (admin/applicants.js).
   Field names match the Benevolent House Home Study Questionnaire (hh = household, cg1 / cg2 = each caregiver)
   so the home assessment tools read the same answers wherever they were entered.
   basis (staff only, families never see it): "rule" = Texas Minimum Standards (26 TAC Chapter 749) or state law,
   "law" = other state or federal law, "bh" = a Benevolent House requirement.
   Private numbers (Social Security, driver's license, bank) are never saved in the database: they go only into
   the signed PDF in the private "applicants" storage bucket. */
(function(){
const OFFICE="(214) 774-4871";
const ONCALL="(972) 268-1516";
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const STAGES=[
 ["inquiry","Inquiry","You told us you are interested, and your portal account is ready."],
 ["application","Application and documents","Tell us about your household, give consent for background checks, and upload your documents."],
 ["walkthrough","Initial walk-through","A Benevolent House staff member visits your home to walk through it with you."],
 ["training","Training","Complete your pre-service trainings in this portal and get certified in CPR and First Aid."],
 ["homestudy","Home study","Share your family's story and plans, then meet with us for your home study interviews."],
 ["final","Final walk-through","A last look at your home, then you sign your caregiver agreements."],
 ["verified","Verified","Welcome to the Benevolent House family."]];
const OPEN_STAGES=["inquiry","application","walkthrough","training","homestudy","final"];
const stageIndex=s=>STAGES.findIndex(x=>x[0]===s);
const YN=["Yes","No"];
const R2=["Ready","Needs work"],RN=["Ready","Needs work","Not applicable"];
const STATES="AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
const EDU=["Some high school","High school diploma or GED","Some college or trade school","Associate degree","Bachelor's degree","Master's degree","Doctorate or professional degree"];
/* children outside the home: asked in the application, and checked again in the questionnaire so no address or phone number is missed (Ms. Orr, Dec 31, 2026) */
const KIDS_OUT=[];
const adopting=A=>/adopt/i.test([].concat((A.M||{}).hhCareType||[]).join(" ")||((A.rec||{}).interest||""));
/* questions added Dec 31, 2026. A family who already sent the questionnaire keeps seeing the version they answered, unless it is returned to them */
const Q_NEW=/^(hhMet|hhCourtship|hhTogetherNow|hhDisagree|hhHardTime|hhProtect|hhAdultKids(Gate)?|hhMinorKids(Gate)?|hhReimburse|Disciplined|KidsStory|DisciplineChange|Skills(Help)?|hhMore|Looks|hhBudget|hhChildInsurance|hhDevelopment|hhResources|hhSiblingContact|JobHistory|Infertility|Own[A-Z][A-Za-z]+)$/;
/* questions reworded the same day: an earlier answer keeps showing under the question that was asked */
const Q_OLD={Self:"Describe yourself in your own words",hhExpectations:"What will you expect of a child in your home, and how will you build their self-esteem?",CurrentRelationship:"Describe your current relationship, if you are married or partnered, or your life as a single applicant",TraumaStory:"How did it affect you, and what has helped you heal?",hhDiscipline:"How do you guide behavior and set house rules? What do you do when a child breaks a rule?",hhMembersHealthGate:"Does anyone else in your home have a physical health, mental health or substance use concern we should know about?",hhTrauma:"How might a child who has experienced abuse, neglect or loss act, and how would you respond?",hhConditions:"Are there behaviors or needs you do not feel ready for? Why?",hhHouseholdAttitudes:"How do the others in your home, including your children, feel about fostering?",hhExtendedFamily:"Tell us about your extended family, how they feel about foster care, and how they will support you"};
/* ---------- reading documents (what the family reads before signing) ---------- */
const DOCS={
esign:A=>`<p class="lede">Benevolent House would like to give you your application, forms and agreements electronically, and let you sign them on screen. Before we do, we need your consent.</p>
<h4>What you are agreeing to</h4>
<ul><li>You may receive your application documents, notices and agreements from Benevolent House electronically, through this portal and by email.</li>
<li>You may sign electronically. When you type your name, check the agreement box and draw your signature, that signature has the same legal effect as signing on paper.</li>
<li>Each signed form is saved as a PDF in your file. You can open your signed copies in this portal at any time.</li></ul>
<h4>Your choices</h4>
<ul><li>You may ask for a paper copy of any document at no cost by calling ${OFFICE}.</li>
<li>You may withdraw this consent at any time by telling us in writing. Withdrawing does not undo anything you already signed; it only means we will use paper going forward.</li>
<li>You need a phone, tablet or computer with internet access and an email address. Please tell us if your email address changes.</li></ul>
<p>Each caregiver applying signs below. If only one of you is applying, only one signature is needed.</p>`,
application:A=>`<p class="lede">This application tells us who lives in your home and who is applying. It takes about 20 minutes. Your answers save as you go, and later forms fill in from what you enter here, so you will only type most things once.</p>
<p>Please answer every question honestly and completely. If something is hard to explain, answer as best you can and we will talk it through with you. Leaving a question blank can delay your verification.</p>`,
bgc:A=>`<p class="lede">Texas requires background checks for every person applying to foster or adopt, and for anyone 14 or older who lives in your home or is a frequent visitor. This form gives Benevolent House your consent and the information the checks need.</p>
<h4>The checks we request</h4>
<ul><li><b>Texas criminal history</b> from the Department of Public Safety, for everyone 14 and older.</li>
<li><b>FBI fingerprint check</b> for everyone 18 and older. After we submit the check, the state emails each person instructions to schedule fingerprinting online, at a location, day and time that works for them. Please watch for that email, including your spam folder.</li>
<li><b>Texas abuse and neglect history</b> from the Department of Family and Protective Services (DFPS).</li>
<li><b>Abuse and neglect registries in other states</b> where you have lived in the last five years, as federal law requires.</li></ul>
<h4>Release of information</h4>
<p>By signing, you also allow Benevolent House to request and receive:</p>
<ul><li>Records from law enforcement agencies about any response to the addresses where you have lived in the last two years.</li>
<li>Records from any other child-placing agency or state agency that has studied, trained, verified or denied your home.</li>
<li>Information from the references, employers and physicians you list in your application.</li></ul>
<p>This information is used only to evaluate your home for foster care or adoption, it is kept confidential, and it is shared only as Texas law allows.</p>
<h4>An ongoing responsibility</h4>
<p>If anyone in your home is arrested or charged with an offense, or is involved in a family violence incident, tell Benevolent House right away. Please give us at least 30 days' notice before anyone moves into your home or begins staying as a frequent visitor, so their background check can be completed first.</p> <p><b>Who counts as a frequent visitor?</b> Anyone 14 or older who does not live in your home and who comes on a regular schedule (for example, every Sunday dinner), visits three or more times in any 30 days (several visits on the same day count as one), or stays in your home more than seven days in a row. A visitor who is always supervised still needs a background check.</p>
<p class="note">Your Social Security and driver's license numbers go only into your signed PDF, which only you and Benevolent House can open. They are never stored anywhere else in the portal.</p>`,
fvd:A=>`<p class="lede">Texas law asks every foster home to complete this form before verification. There is one form for your home, and each caregiver signs it.</p>
<p>It asks only about times law enforcement came to your home because of a report of family violence in the 24 months before you applied. A call does not automatically keep you from being verified. If there was one, please list it, and we will talk with you about it.</p>`,
hmbgc:A=>`<p class="lede">Everyone 14 or older who lives in your home, or is a frequent visitor, needs a background check too. Each person below reads this and signs for themselves. A parent signs for anyone under 18.</p>
<ul><li>Everyone 14 and older: Texas criminal history and DFPS abuse and neglect history.</li>
<li>Everyone 18 and older: an FBI fingerprint check, and the abuse and neglect registry of any other state where they lived in the last five years.</li></ul>
<p>By signing, each person gives Benevolent House permission to request these checks and to receive the results. The information is used only to evaluate this home and is kept confidential.</p>
<p class="note">Social Security and driver's license numbers go only into the signed PDF, which only your household and Benevolent House can open.</p>`,
finance:A=>`<p class="lede">Texas rules ask us to understand your household's finances so we can confirm that your family can meet its own needs without depending on foster care reimbursement.</p>
<p>Foster care reimbursement is for the child's care. It begins only after a child is placed in your home, and it is paid for each day the child is in your care. Monthly amounts are fine as close estimates. You will upload proof of income separately.</p>`,
questionnaire:A=>`<p class="lede">This is the heart of your home study. It tells your family's story in your own words: how you were raised, ${A&&A.second?"how your relationship began, ":""}how you handle hard days, and how you would care for a child who has been through loss and trauma.</p>
<p>Take your time. Most families finish over two or three sittings, and your answers save as you go. Honest answers matter more than polished ones. Your home study writer will talk through your answers with you during your interviews.</p>
<h4>Please tell us the whole story</h4>
<p>We write your home study from these answers, and it is how a child's support team gets to know you before they ever meet you. Short answers leave blanks that we have to call you about. You do not need to be a good writer. Write the way you talk, and aim for a few sentences or more.</p>
<ul><li><b>A short answer:</b> "We met at work."</li>
<li><b>An answer that helps:</b> "We met in 2009 at the hospital in Waxahachie. I was new and lost, and he walked me to the right floor. He came back at lunch to see if I was okay. I told my sister that night that I had met somebody kind."</li></ul>
<p><b>Tip:</b> on a phone, tap the microphone on your keyboard and say your answer out loud.</p>
<h4>Who answers what</h4>
<ul><li><b>Your household's questions:</b> ${A&&A.second?"the two of you answer these together. If you see something differently, say so in the answer":"you answer these"}.</li>
<li><b>Questions with a caregiver's name:</b> ${A&&A.second?"each of you answers your own. You can work at the same time on your own phones: each of you signs in with your own email, and the answers come together in one questionnaire. <b>If you share one email,</b> use the same sign-in, together or at different times. Sign once both parts are done":"these are about you"}.</li>${A&&A.second?`
<li><b>Something you would rather tell us privately?</b> You can each see the other's answers here. Write "I would like to talk about this" and we will talk with you alone during your own interview, or call us at ${OFFICE}.</li>`:""}${A&&hhPeople(A).length?`
<li><b>Everyone else in your home, at any age:</b> they do not answer here. Each one has a short questionnaire of their own under <b>Household member questionnaires</b> on your home page.</li>`:""}
<li><b>Your children who live somewhere else, at any age:</b> list them here. Then each one answers their own, from <b>Questionnaires for your children who live elsewhere</b> on your home page.</li></ul>`,
plan:A=>`<p class="lede">This plan shows how your household runs day to day, who helps you, and what you will do in an emergency. Benevolent House keeps it in your file, and you will post your emergency plan in your home once you are verified.</p>`,
homecheck:A=>`<p class="lede">Walk through your home with this checklist before your walk-through. We look at every home through one question: <b>could this be a safety hazard for a child?</b> We are not looking for perfection. We are looking for a home that is clean, organized and safe.</p>
<p>Anything you mark <b>Needs work</b> is something we would ask you to fix, so take care of it before we come. Mark <b>Not applicable</b> when something does not apply to your home, such as a pool you do not have. These are the same things we check at every quarterly visit after your home is verified.</p>
<p>Prefer paper? <a href="/files/BH-Home-Walk-Through-Checklist.pdf?v=2" target="_blank" rel="noopener">Open or print the Home Walk-Through Checklist</a>, walk through your home with it, then mark your answers here.</p>`,
references:A=>`<p class="lede">References help us get to know your family through the eyes of people who know you well. You need <b>at least 1 family reference and 2 community references</b>. You may add up to 2 family references and 5 community references.</p>
<ul><li><b>Family references</b> are relatives, such as a parent, sibling, aunt or cousin.</li>
<li><b>Community references</b> are people who are not related to you, such as a friend, neighbor, coworker, pastor or teacher. At least one should have seen you with children.</li></ul>
<p>Enter each person's name and email and press Send. We email them a short form to complete online. You will see here when each one has opened and finished it. Their answers are confidential and go only to Benevolent House.</p>`,
household_q:A=>`<p class="lede">Everyone who lives in your home, other than the caregivers, has a written questionnaire of their own for your home study, at any age. It takes about 10 minutes.</p>
<h4>How to do it</h4>
<ol><li>Find each person's name below.</li>
<li><b>Teens and adults:</b> enter their email and press <b>Email them a link</b>. They answer on their own phone or computer, and no sign-in is needed. Only Benevolent House sees their answers.</li>
<li><b>Younger children, or anyone without email:</b> press <b>Fill it out together now</b>. Ask each question and type their answers in their own words.</li>
<li><b>Babies and toddlers under 3:</b> press <b>Fill it out together now</b> and answer for them.</li></ol>
<p>After we read the answers, we follow up with a phone call. This page shows when each person is done. If someone cannot find the email, have them check their spam folder, or press Resend.</p>`,
adult_q:A=>`<p class="lede">Each of your children who lives outside your home has a written questionnaire of their own for your home study, at any age. It takes about 10 to 15 minutes.</p>
<h4>How to do it</h4>
<ol><li>Find each child's name below, and check their email and phone number.</li>
<li><b>Teens and grown children:</b> press <b>Email them a link</b>. They answer on their own phone or computer, and no sign-in is needed.</li>
<li><b>Younger children:</b> press <b>Fill it out with them now</b> the next time you are together or on the phone. Ask each question and type their answers in their own words. For a baby or toddler, answer for them. If you would rather, email the link to the adult they live with, who can help them.</li></ol>
<p>When a link is used, the answers are private and go only to Benevolent House. After we read the answers, we follow up with a phone call. This page shows when each one is done. If you are not in contact with a child, we will talk with you about it and try to reach them ourselves.</p>`,
agreements:A=>`<p class="lede">These are the agreements every Benevolent House caregiver signs before verification. Please read each section, check the box under it, and then sign at the bottom. Each caregiver signs.</p>
<p>Your signed copy stays in your portal, and the full policies are always available on your <a href="/" target="_blank" rel="noopener">portal home page</a> under Family resources.</p>`,
dd:A=>`<p class="lede">Benevolent House pays foster care reimbursement by direct deposit or by check. Direct deposit is faster and is the way most families choose.</p>
<p>Reimbursement is issued on or before the 28th of each month for the prior month of care.</p>
<p class="note">Your bank account and routing numbers go only into your signed PDF, which only you and Benevolent House leadership can open. They are never stored anywhere else in the portal.</p>`
};
/* ---------- caregiver agreements: one packet, a box under each section, one signature per caregiver ---------- */
const AGREEMENTS=[
 {k:"agRights",t:"Rights, responsibilities and expectations",basis:"rule",basisText:"26 TAC §749.121: written policies on the rights and responsibilities of the agency and foster parents",
  html:A=>`<h4>As a Benevolent House caregiver, you have the right to:</h4>
<ol><li>Be treated with dignity, respect and consideration as a member of the child's support team.</li>
<li>Understand the roles of Benevolent House, the caregiver and the child's family.</li>
<li>Keep your household's own routines and patterns while you foster.</li>
<li>Receive training and support that help you grow as a caregiver.</li>
<li>Reach Benevolent House 24 hours a day for help, guidance or emergency response.</li>
<li>Receive timely and accurate reimbursement for the care you provide.</li>
<li>Review your foster home record.</li>
<li>Receive all legally available information about a child before and during placement.</li>
<li>Take part in deciding whether a placement is right for your home, and decline a placement without retaliation.</li>
<li>Ask for a break through respite care when you need one.</li>
<li>Be told about Benevolent House's plans for children in your home, and be invited to the meetings where decisions about them are made.</li>
<li>Receive advance notice of major changes to a child's plan or placement, except in an emergency.</li>
<li>Review the rules, policies and compliance reports that apply to your home.</li>
<li>File a grievance or an appeal without fear of retaliation.</li></ol>
<h4>As a Benevolent House caregiver, you agree to:</h4>
<ul><li><b>Care and supervision.</b> Provide daily care, supervision, structure and nurturing that fit each child's age, needs and service plan. Use the reasonable and prudent parent standard for everyday decisions about activities. Keep the safety equipment the Texas Minimum Standards require.</li>
<li><b>Reporting abuse and neglect.</b> You are a mandated reporter. If you suspect a child has been abused or neglected, report it to the Texas Abuse Hotline at 1-800-252-5400 or txabusehotline.org, then tell Benevolent House.</li>
<li><b>Communication.</b> Tell Benevolent House right away about injuries, safety concerns, a missing child, or any crisis. Tell us about changes in your household, such as a move, a new job, a new relationship, someone moving in, or firearms being brought into or removed from your home. Respond promptly and respectfully when Benevolent House contacts you.</li>
<li><b>Family contact and travel.</b> Coordinate family visits, overnight stays and travel outside Texas through Benevolent House, and get written approval where it is required.</li>
<li><b>Documentation.</b> Complete your monthly documentation, including progress notes and medication logs, by the 5th of each month or as otherwise asked.</li>
<li><b>Training and visits.</b> Complete your pre-service and annual training on time. Welcome announced and unannounced visits from Benevolent House staff and authorized representatives.</li>
<li><b>Transportation and normalcy.</b> Take children to medical, dental, counseling, school, court and family visits, and encourage age-appropriate activities and friendships.</li>
<li><b>Permanency.</b> Support each child's permanency goal, whether that is reunification, kinship care or adoption.</li>
<li><b>Rules and contracts.</b> Follow Benevolent House policies, the Texas Minimum Standards and the requirements of the Residential Child Care Contract.</li></ul>
<h4>Benevolent House agrees to:</h4>
<ul><li>Make placement decisions in each child's best interest, with as much notice and information as we have, and time for you to decide.</li>
<li>Involve you in service planning, supervise and support your home, and be available 24 hours a day.</li>
<li>Help you find training that fits the children in your care, and keep you informed of the standards and policies that apply to your home.</li>
<li>Explain your reimbursement and pay it on time, and help arrange family visits, respite care, support groups and community resources.</li></ul>
<p>Benevolent House may make placement decisions in a child's best interest, move a child when needed, visit your home announced or unannounced, and change your home's status, including a corrective action plan or closure, when the standards require it.</p>
<h4>Placement commitment</h4>
<p>Benevolent House shares all legally available information before a placement, and more needs can come to light after a child arrives. Once you accept a placement, it is not a trial. You agree to keep a child in your home for at least 60 days unless there is a safety concern, as described in the Benevolent House Placement Discharge Policy. Requests to end a placement before 60 days without cause may lead to a placement hold or closure. Discharge requests go in writing to your case manager and the Chief Executive Director.</p>
<h4>Reimbursement</h4>
<p>Reimbursement is paid on or before the 28th of each month for the prior month of care, based on each child's service level and Benevolent House's agreement with the child's contractor, by direct deposit or check.</p>
<h4>Your record, grievances and appeals</h4>
<ul><li>You may review your foster home record by appointment during office hours, with a staff member present.</li>
<li>Your home study belongs to Benevolent House and is not printed, emailed or mailed to families. If you need it for another purpose, such as a private adoption, ask us and we will consider releasing it to the agency or court that needs it.</li>
<li>Send a grievance in writing to your case manager, the Case Manager Supervisor or the Chief Executive Director. We respond within 5 business days and give a written resolution within 10 business days.</li>
<li>To appeal a decision, write to us within 10 calendar days of it. An internal committee reviews the appeal and gives you a written decision within 14 days.</li></ul>`},
 {k:"agDiscipline",t:"Discipline policy",basis:"rule",basisText:"26 TAC Chapter 749 discipline and punishment rules; the foster parent signs the agency's discipline policy",
  html:A=>`<p>At Benevolent House, discipline means teaching, never punishment. Our approach comes from our treatment model, Trauma Systems Therapy for Foster Care (TST-FC): connection comes before correction, and a child's behavior is understood as communication.</p>
<p><b>Never allowed, under any circumstance:</b> hitting, spanking or any physical punishment; any physical restraint; forced exercise, positions or labor; repetitive writing or rote tasks as punishment; yelling, shaming, threats or name-calling, including threats of removal; withholding food, sleep, clothing, medical care, therapy, school or family contact; isolating a child or locking them in any space; and retaliating against a child for telling someone about a concern.</p>
<p><b>Approved:</b> time-ins and open, supervised calm-down time; natural and logical consequences that are brief and related to the behavior; praise and encouragement; redirection; and a written behavior support plan made with your case manager.</p>
<p>Any injury, complaint or physical intervention connected to a behavior must be reported to your case manager and the Chief Executive Director within 24 hours.</p>
<p><a href="/files/BH-Discipline-Policy.pdf" target="_blank" rel="noopener">Read the full Discipline Policy for Licensed Caregivers (PDF)</a></p>`},
 {k:"agConfidential",t:"Confidentiality",basis:"rule",basisText:"26 TAC Chapter 749 confidentiality of child and family information; DFPS policy",
  html:A=>`<p>Everything you learn about a child in your care, and about the child's family, is confidential. That includes the child's history, health, school records, court case and the reason they came into care.</p>
<ul><li>Share information only with people who need it to care for the child, such as the child's support team, doctors, therapists and school, and only what they need.</li>
<li>Do not post photos, names or details that identify a child in care on social media or anywhere public, and do not share a child's location.</li>
<li>Keep the child's paperwork in a safe place, and return it to Benevolent House when the child leaves your home.</li>
<li>Talk about a child's case in private, never in front of other children or visitors.</li>
<li>Do not share identifying information about a child or the child's family without Benevolent House's consent.</li></ul>
<p>This duty continues after a child leaves your home and after your verification ends. Breaking confidentiality can lead to corrective action or closure of your home.</p>`},
 {k:"agPolicies",t:"Caregiver policies",basis:"rule",basisText:"26 TAC Chapter 749: caregivers receive the agency policies that apply to their care of children",
  html:A=>`<p>The policies below guide everyday life in a Benevolent House home. You can open every one of them now, and they stay on your portal home page under Family resources.</p>
<ul><li><a href="/files/BH-Childrens-Rights-Policy.pdf" target="_blank" rel="noopener">Children's Rights</a></li>
<li><a href="/files/BH-Daily-Life-for-Children-Policy.pdf" target="_blank" rel="noopener">Daily Life for Children</a></li>
<li><a href="/files/BH-Emergency-Behavior-Intervention-Policy.pdf" target="_blank" rel="noopener">Emergency Behavior Intervention</a></li>
<li><a href="/files/BH-Missing-Child-and-Runaway-Policy.pdf" target="_blank" rel="noopener">Missing Child and Runaway</a></li>
<li><a href="/files/BH-Respite-Care-Policy.pdf" target="_blank" rel="noopener">Respite Care</a></li>
<li><a href="/files/BH-Searches-Policy.pdf" target="_blank" rel="noopener">Searches</a></li>
<li><a href="/files/BH-Suicide-Prevention-Caregiver-Guide.pdf" target="_blank" rel="noopener">Suicide Prevention Caregiver Guide</a></li>
<li><a href="/files/BH-Our-Home-Rules.pdf" target="_blank" rel="noopener">Our Home Rules</a></li>
<li><a href="/files/BH-Policies-and-Procedures-Manual.pdf" target="_blank" rel="noopener">Benevolent House Policies and Procedures Manual</a></li></ul>
<p>Benevolent House updates its policies when the standards change, and we will tell you when a policy that affects you is updated.</p>`},
 {k:"agProgram",t:"Program statement and care agreement",basis:"rule",basisText:"26 TAC Chapter 749: the agency's program description and the services it provides",
  html:A=>`<p>Benevolent House is a licensed Texas child-placing agency serving children and youth in foster, kinship and adoptive homes across the Dallas-Fort Worth area. We place children under Texas Child-Centered Care (T3C), and every home is trained in our treatment model, Trauma Systems Therapy for Foster Care (TST-FC).</p>
<p>Your verification certificate lists the number, ages and needs of the children your home may care for, and the T3C service packages your home is approved to provide. You agree to care only for children within your verification, and to tell us before anything changes that could affect it.</p>
<p>Benevolent House provides case management, 24-hour on-call support, training, help arranging respite care, coordination with each child's support team, and adoption services for homes verified to adopt.</p>
<p>You agree to provide transportation for the children in your care, in vehicles that are insured, registered and in safe working order, with a seat belt for every passenger and the car seat or booster each child needs.</p>`},
 {k:"agEmergency",t:"Emergency and disaster planning",basis:"rule",basisText:"26 TAC §749.1009: emergency plans and drills in foster homes",
  html:A=>`<ul><li>Keep your written emergency plan posted in your home, along with your floor plan showing emergency exits.</li>
<li>Each January, talk through your fire and severe weather plans with the children, hold one fire drill and one severe weather drill, and write down the date and time of each. Practice your emergency plan with each new child within 30 days of placement.</li>
<li>In an emergency, get everyone to safety first and call 911 if needed. Then contact Benevolent House as soon as it is safe.</li>
<li>If you must leave your home, take each child's medications and important papers with you, and tell Benevolent House where you are.</li>
<li>Keep working smoke detectors and a fire extinguisher, and check them regularly.</li></ul>`},
 {k:"agAdoption",t:"Adoption assistance and post-adoption services",basis:"rule",basisText:"Texas Family Code and DFPS adoption assistance requirements: families are informed of assistance available for adopting children from foster care",
  html:A=>`<p>Many children adopted from Texas foster care qualify for help from the State. If you ever adopt through Benevolent House, we will walk you through it, and these are the main supports to know about:</p>
<ul><li><b>Adoption assistance</b> from DFPS, which can include Medicaid for the child, monthly payments, and reimbursement of some one-time adoption costs.</li>
<li><b>Post-adoption services</b> from DFPS, such as counseling and support for adoptive families.</li>
<li><b>College tuition and fee waivers</b> at Texas public colleges for eligible youth.</li></ul>
<p><b>Important:</b> adoption assistance must be applied for and agreed to <b>before</b> an adoption is final. A child usually must live in your home for at least six months before an adoption can be finalized, with supervision visits from Benevolent House during that time. Signing here does not obligate you to adopt.</p>`},
 {k:"agComm",t:"Communication plan",basis:"bh",
  html:A=>`<p>Benevolent House reaches families through this portal, by email, by text message and by phone. Please keep your contact information current, check your email and texts, and respond when we reach out.</p>
<ul><li>Benevolent House office: <b>${OFFICE}</b>. Office hours are Monday through Friday, 9:00 AM to 4:00 PM.</li>
<li>After hours, on weekends and in emergencies, you can also reach Benevolent House on-call staff at <b>${ONCALL}</b>.</li>
<li>For a life-threatening emergency, call 911 first, then call Benevolent House.</li></ul>`}
];
/* Dec 22, 2026 (Ms. Orr): a family applying only for kinship care follows the kinship rules (26 TAC Chapter 749, Subchapter W).
   Their own answer decides; staff's Kinship box is used until they answer. A family also applying to foster or adopt follows the regular rules. */
const kinOnly=A=>{const t=A.M.hhCareType;return Array.isArray(t)&&t.length?t.every(x=>/^Kinship/.test(x)):!!(A.rec&&A.rec.kinship)};
/* field: [key, label, type, required, options, extra]
   types: text, tel, email, date, number, money, select, radio, checks, textarea, list, ssn, digits
   extra: {show:"key=Value|Value2", cols:[[key,label,type,options]], help, ph}
   section who: "hh" household, "cg" each caregiver (keys become cg1Key, cg2Key), "hm" each household member 14+ */
const CG_ID=[["Name","Full legal name (first, middle, last)","text",1],["OtherNames","Other names you have used (maiden, prior married names, nicknames), or None","text",1],
 ["DOB","Date of birth","date",1],["Birthplace","Place of birth (city and state, or country)","text",1],["Sex","Sex (as shown on your driver's license or state ID)","select",1,["Female","Male"]],["RaceHS","Race and ethnicity (optional, check all that apply)","checks",0,["American Indian or Alaska Native","Asian","Black or African American","Hispanic or Latino","Middle Eastern or North African","Native Hawaiian or Pacific Islander","White"],{help:"Optional. This helps us describe your family in your home study. It is never used to decide placements."}],
 ["Citizenship","Citizenship","select",1,["United States citizen","Lawful permanent resident","Other"]],["CitizenshipOther","Please describe (optional)","text",0,null,{show:"Citizenship=Other"}],
 ["Languages","Languages you speak","text",1],["Cell","Cell phone","tel",1],["Email","Email","email",1],["Education","Highest level of education completed","select",1,EDU]];
const ITEMS=[
 /* ---------------- Application and documents ---------------- */
 {key:"esign",stage:"application",title:"Consent to sign electronically",pdfTitle:"Consent to Electronic Records and Signatures",short:"Lets you complete everything on screen.",kind:"sign",doc:"esign",sign:"cg",basis:"law",basisText:"Texas Business and Commerce Code Chapter 322 and the federal E-SIGN Act",
  attest:"I agree to receive my Benevolent House application documents electronically and to sign them electronically."},
 {key:"application",stage:"application",title:"Application",pdfTitle:"Application for Foster and Adoptive Home Verification",short:"Who is applying and who lives in your home.",kind:"form",doc:"application",sign:"cg",basis:"rule",basisText:"26 TAC §749.901: information required for the foster home screening and home assessment",
  sections:[
   {t:"Your home",who:"hh",f:[["hhStreet","Street address","text",1],["hhCity","City","text",1],["hhZip","ZIP code","text",1],["hhCounty","County","text",1],
    ["hhHomePhone","Home phone (only if different from a cell phone)","tel",0],
    ["hhMarital","Marital status","select",1,["Single","Married","Divorced","Widowed","Separated","Cohabiting partners"]],
    ["hhMarriageDate","Date of marriage, or the month and year you began living together","date",1,null,{show:"hhMarital=Married|Cohabiting partners"}],
    ["hhSecond","Is a second caregiver applying with you?","radio",1,YN,{help:"A spouse or partner who lives in the home must apply with you."}]]},
   {t:"About you",who:"cg",f:CG_ID.concat([
    ["PrevMarried","Have you been married before?","radio",1,YN,{help:"Answer yes if a past marriage ended in divorce, annulment or the death of your spouse. Do not count your current marriage."}],
    ["EmployedGate","Are you currently employed or self-employed?","radio",1,YN],
    ["Jobs","Current job(s)","list",1,null,{show:"EmployedGate=Yes",cols:[["employer","Employer","text"],["position","Position","text"],["city","City","text"],["start","Start date","date"],["hours","Hours per week","text"],["schedule","Schedule","select",["Days","Nights","Rotating","Remote or flexible"]]]}],
    ["NotEmployed","How is your household supported, and what was your most recent job?","textarea",1,null,{show:"EmployedGate=No"}]])},
   {t:"Where you have lived",who:"cg",intro:"List every address for the last 10 years, starting with your current home.",f:[
    ["Residences","Your addresses for the last 10 years","list",1,null,{residence:1,help:"Start with your current home and work back. Leave \"To\" blank for the home you live in now. The total below adds up as you go, and the list must cover the full 10 years with no gaps.",cols:[["from","From (month and year)","month"],["to","To (month and year)","month"],["street","Street address","text"],["city","City","text"],["state","State","select",STATES.concat(["Outside the U.S.","Military (APO/FPO)"])],["zip","ZIP code","text"]]}]]},
   {t:"Everyone else in your home",who:"hh",f:[
    ["hhOthersGate","Does anyone besides the caregiver(s) live in your home, full time or part time?","radio",1,YN],
    ["hhMembers","Household members (everyone except the caregivers)","list",1,null,{show:"hhOthersGate=Yes",help:"Include everyone who lives in your home, children and adults, full time or part time. The age fills in from the date of birth, so you can check it. <b>What happens next:</b> every person answers a short questionnaire, at any age. You will find it under <b>Household member questionnaires</b> on your home page. Add an email for teens and adults so they can get their own private link. You help younger children, and answer for a baby or toddler.",cols:[["name","Full legal name","text"],["dob","Date of birth","date"],["age","Age","age"],["sex","Sex","select",["Female","Male"]],["relation","Relationship to you","select",["Biological child","Adopted child","Stepchild","Foster child","Kinship child","Grandchild","Niece","Nephew","Cousin","Sibling","Mother","Father","Grandmother","Grandfather","Aunt","Uncle","Mother-in-law","Father-in-law","Partner","Friend","Other"]],["other","If other, what is the relationship?","text"],["lives","Lives here","select",["Full time","Part time"]],["phone","Phone (18 and older)","tel",null,{opt:1}],["email","Email (if they have one)","email",null,{opt:1}]]}],
    ["hhVisitorsGate","Do you have any frequent visitors 14 or older, or anyone who will help with your placement(s) as a babysitter, respite care provider or backup caregiver?","radio",1,YN],
    ["hhVisitors","Frequent visitors and helpers 14 and older","list",1,null,{show:"hhVisitorsGate=Yes",help:"List people who do not live with you. Anyone who lives with you goes in the household list above.",cols:[["name","Full legal name","text"],["dob","Date of birth","date"],["relation","Relationship to you","text"],["role","What best describes them?","select",["Frequent visitor","Babysitter","Respite care provider","Backup caregiver"]],["often","How often they visit, stay or help","text"],["phone","Phone","tel",null,{opt:1}],["email","Email (we can send them their background check form)","email",null,{opt:1}]]}],
    ["hhAdultKidsGate","Do you have any children 18 or older who do not live in your home?","radio",1,YN,{help:"Biological, adopted or stepchildren. Texas asks us to hear from each of them, so please give us the best way to reach them."}],
    ["hhAdultKids","Adult children who live outside your home","list",1,null,{show:"hhAdultKidsGate=Yes",help:"Each one you are in contact with gets a private link to a short questionnaire. You send it from <b>Questionnaires for your children who live elsewhere</b> on your home page. If you do not know something, type Unknown. You may leave a birthday blank. If you are not in contact, give us what you have, and we will try to reach them ourselves.",cols:[["name","Full legal name","text"],["dob","Date of birth","date",null,{opt:1}],["age","Age","age"],["relation","Relationship","select",["Biological child","Adopted child","Stepchild","Other"]],["other","If other, what is the relationship?","text"],["contact","In contact?","select",["Yes","No, we are not in contact"]],["street","Street address","text",null,{optIf:"contact=No, we are not in contact"}],["city","City, state and ZIP","text",null,{optIf:"contact=No, we are not in contact"}],["phone","Phone","tel",null,{optIf:"contact=No, we are not in contact"}],["email","Email (if they have one)","email",null,{opt:1}]]}],
    ["hhMinorKidsGate","Do you have any children under 18 who do not live in your home?","radio",1,YN],
    ["hhMinorKids","Children under 18 who live outside your home","list",1,null,{show:"hhMinorKidsGate=Yes",help:"If you do not know something, type Unknown. You may leave a birthday blank. Each child has a short questionnaire too. They can answer with you, or by email. You will find it under <b>Questionnaires for your children who live elsewhere</b> on your home page. We follow up by phone, and we will plan that with you first.",cols:[["name","Full legal name","text"],["dob","Date of birth","date",null,{opt:1}],["age","Age","age"],["relation","Relationship","select",["Biological child","Adopted child","Stepchild","Other"]],["other","If other, what is the relationship?","text"],["contact","In contact?","select",["Yes","No, we are not in contact"]],["where","Who they live with","text",null,{optIf:"contact=No, we are not in contact"}],["street","Street address","text",null,{optIf:"contact=No, we are not in contact"}],["city","City, state and ZIP","text",null,{optIf:"contact=No, we are not in contact"}],["phone","Phone to reach them, or the adult they live with","tel",null,{optIf:"contact=No, we are not in contact"}],["email","Email (if they have one)","email",null,{opt:1}],["visits","How often you see them","text"],["support","Child support paid or received (amount, or None)","text"]]}]]},
   {t:"What you are applying for",who:"hh",intro:"These are your first thoughts. We will talk through them together during your home study.",f:[
    ["hhCareType","Type of care (check all that apply)","checks",1,["Foster care","Foster care with a goal of adoption","Adoption only","Kinship care for a child I know"]],
    ["hhAdoptNote","","info",0,null,{show:"hhCareType~Adoption only|Foster care with a goal of adoption",help:"<b>A note about adoption.</b> Most children in Texas who are waiting for an adoptive family are school age, are brothers and sisters who need to stay together, or have medical, developmental or emotional needs that will last a lifetime. Very young children are rarely waiting to be adopted. Each child's caseworker and support team choose the family that best meets that child's needs. Benevolent House shares your home study with them, but neither we nor any agency can promise a particular age, gender or background. Families who are open to older children, sibling groups and children with special needs are usually chosen sooner, and they make a lasting difference for children who have waited the longest."}],
    ["hhMotivation","What is leading you to open your home to a child right now?","textarea",1,null,{help:"In your own words. There are no wrong answers; this helps us understand your family and the children you could help most."}],
    ["hhKinCount","For kinship care, how many children from your family or circle would come to live with you?","select",1,["1","2","3","4","5","6"],{show:"hhCareType~Kinship care for a child I know"}],
    ["hhKinWho","Tell us about them: first names, ages and how you know them","textarea",1,null,{show:"hhCareType~Kinship care for a child I know"}],
    ["hhCapacity","In total, how many children would you like to be verified for at one time?","select",1,["1","2","3","4","5","6"],{help:"Include any kinship children."}],
    ["hhAges","Ages you are open to (check all that apply)","checks",1,["Birth to 2","3 to 5","6 to 8","9 to 12","13 to 17","Young adults 18 to 21"]],
    ["hhGender","Gender","checks",1,["Girls","Boys","No preference"]],
    ["hhSiblings","Are you open to a sibling group?","select",1,["Yes, up to 2 siblings","Yes, up to 3 siblings","Yes, any size","No, individual placements only"]],
    ["hhRespiteWilling","Would you be willing to provide respite care for other Benevolent House families?","radio",1,["Yes","No","Maybe later"]]]},
   {t:"Prior foster care or adoption applications",who:"hh",f:[
    ["hhPriorAgencyGate","Have you ever applied to, trained with, or been verified or licensed by another child-placing agency or state agency, in Texas or anywhere else?","radio",1,YN,{help:"If a child already lives with you as a kinship placement, answer Yes and list the agency or kinship worker."}],
    ["hhPriorAgencies","Prior agencies","list",1,null,{show:"hhPriorAgencyGate=Yes",help:"List every one. If you know who you worked with there, add their name, phone and email so we can request your records sooner.",cols:[["agency","Agency (or kinship worker's agency)","text"],["place","Mailing address, or city and state","text"],["dates","Dates","text"],["outcome","Verified, denied, withdrew or closed? Why?","text"],["contact","Contact person (if known)","text",null,{opt:1}],["phone","Phone (if known)","tel",null,{opt:1}],["email","Email or fax (if known)","text",null,{opt:1}]]}],
    ["hhSource","How did you hear about Benevolent House?","select",1,["A friend or family member","A Benevolent House family","Church or faith community","Social media","Our website","An information meeting","DFPS or another agency","Other"]]]}],
  attest:"The information in this application is true and complete to the best of my knowledge. I understand that false or missing information may lead to denial or closure of my home."},
 {key:"bgc",perPerson:true,stage:"application",title:"Background check consent and release of information",pdfTitle:"Background Check Consent, Release of Information and Family Violence Disclosure",includes:"release of information, family violence disclosure, and law enforcement calls to your home",short:"Consent for your background checks, release of information and family violence disclosure.",kind:"form",doc:"bgc",sign:"cg",private:true,basis:"rule",basisText:"Human Resources Code Chapter 42, 26 TAC Chapter 745 and §749.901(c) (criminal and abuse histories, service calls, family violence); Adam Walsh Act out-of-state registry checks",
  sections:[
   {t:"Information for your checks",who:"cg",f:[["Name","Full legal name","text",1],["OtherNames","Other names you have used, or None","text",1],["DOB","Date of birth","date",1],
    ["Ssn","Social Security number","ssn",1],["Dlnum","Driver's license or state ID number","text",1],["DLState","State that issued it","select",1,STATES],
    ["Sex","Sex (as shown on your driver's license or state ID)","select",1,["Female","Male"]],["Race","Race (the Texas fingerprint system requires it)","select",1,["American Indian or Alaska Native","Asian","Black or African American","Native Hawaiian or Other Pacific Islander","White","Other"]],["Hispanic","Hispanic or Latino","select",1,YN],
    ["Cell","Cell phone","tel",1],["Email","Email address","email",1],
    ["Address","Current address (street, city, state and ZIP)","text",1],["TxCities","Other Texas cities you have lived in, or None","text",1],
    ["OutOfState","Have you lived in another state in the last 5 years?","radio",1,YN],
    ["OutStates","Which cities and states, and about when?","text",1,null,{show:"OutOfState=Yes"}]]},
   {t:"Your history",who:"cg",intro:"Please include arrests and charges even if they were dismissed or ended in deferred adjudication. You do not need to list a record that a court has expunged.",f:[
    ["CriminalGate","Have you ever been arrested, charged with, or convicted of any offense, in any state?","radio",1,YN],
    ["Criminal","Arrests, charges and convictions","list",1,null,{show:"CriminalGate=Yes",cols:[["offense","Offense","text"],["date","Date","text"],["where","County and state","text"],["outcome","Outcome","text"]]}],
    ["CPSGate","Have you ever been named in an investigation of child abuse or neglect, in Texas or another state?","radio",1,YN],
    ["CPSExplain","Please explain what happened, when, and the outcome","textarea",1,null,{show:"CPSGate=Yes"}],
    ["DVGate","Have you ever been involved in a family violence incident, in any role? Be sure to include anything in the past 24 months.","radio",1,YN],
    ["DVExplain","Please describe what happened, when, and how it was resolved","textarea",1,null,{show:"DVGate=Yes"}],
    ["ServiceGate","In the past 2 years, has law enforcement come to any home of yours for any reason, including a wellness check, disturbance or neighbor complaint, even if nothing came of it?","radio",1,YN],
    ["ServiceCalls","Law enforcement responses","list",1,null,{show:"ServiceGate=Yes",cols:[["date","Date","text"],["address","Address","text"],["reason","Reason","text"],["outcome","Outcome","text"]]}]]}],
  attest:"I give Benevolent House permission to request my criminal history, my abuse and neglect history, and the records described above, and to receive the results. The information I gave is true and complete. I will tell Benevolent House right away about any arrest, charge or family violence incident in my home."},
 /* Dec 28, 2026 (Ms. Orr): the state's own form, signed by itself. The law asks for this on the state's form, so it is no longer only a question inside the consent above. */
 {key:"fvd",stage:"application",title:"Family violence calls disclosure (Form 2954)",pdfTitle:"Form 2954, Child Care Licensing Family Violence Calls Disclosure",short:"A short state form about police calls to your home. Most families answer one question and sign.",kind:"form",doc:"fvd",sign:"cg",basis:"law",basisText:"Texas Human Resources Code §42.0561: family violence reports at the applicant's home, given on the state's form",
  sections:[{t:"Your home",who:"hh",f:[["fvStreet","Current home street address","text",1],["fvCity","City","text",1],["fvState","State","text",1],["fvZip","ZIP code","text",1],["fvPhone","Phone number","tel",1]]},
   {t:"Calls to your home",who:"hh",f:[["fvGate","In the 24 months before you applied, did police or another law enforcement agency come to your home because of a report of family violence?","radio",1,YN],
    ["fvNone","","info",0,null,{show:"fvGate=No",help:"<b>NONE will be written on the form for you.</b> The state requires that word when there were no calls, so there is nothing more to fill in. Please sign below."}],
    ["fvCalls","Tell us about each call. If a part does not apply, write None.","list",1,null,{show:"fvGate=Yes",cols:[["date","Date of the call","date"],["street","Street address where it happened","text"],["city","City","text"],["state","State","text"],["zip","ZIP code","text"],["phone","Phone number there, or None","text"],["why","Why the call was made","text"],["who","Who was involved","text"],["kids","Children in the home, with ages, or None","text"],["arrest","Anyone arrested, or None","text"]]}]]}],
  attest:"The information given is true and complete to the best of my knowledge. My failure or refusal to provide the requested information or sign this form constitutes good cause not to verify my home."},
 {key:"hmbgc",perPerson:true,stage:"application",title:"Background checks for household members and frequent visitors",pdfTitle:"Household Member and Frequent Visitor Background Check Consent",short:"For each person 14 or older who lives with you or is a frequent visitor.",kind:"form",doc:"hmbgc",sign:"hm",private:true,when:A=>A.hm.length>0,basis:"rule",basisText:"Human Resources Code Chapter 42 and 26 TAC Chapter 745: background checks for each person 14 or older who lives in the home or is a frequent visitor",
  sections:[{t:"",who:"hm",f:[["Name","Full legal name","text",1],["OtherNames","Other names used, or None","text",1],["DOB","Date of birth","date",1],["Ssn","Social Security number (if they have one)","ssn",0],
   ["Dlnum","Driver's license or ID number (if they have one)","text",0],["DLState","State that issued it","select",0,STATES],["Cell","Phone number (required for anyone 18 or older)","tel",0,null,{adultReq:1}],["Email","Email address (required for anyone 18 or older)","email",0,null,{adultReq:1,help:"The state emails fingerprinting instructions to this address, so use one the person checks."}],["Sex","Sex","select",1,["Female","Male"]],["Race","Race","select",1,["American Indian or Alaska Native","Asian","Black or African American","Native Hawaiian or Other Pacific Islander","White","Other"]],["Hispanic","Hispanic or Latino","select",1,YN],
   ["Address","Current address (street, city, state and ZIP)","text",1],["TxCities","Other Texas cities they have lived in, or None","text",1],["OutOfState","Have they lived in another state in the last 5 years?","radio",1,YN],["OutStates","Which cities and states, and about when?","text",1,null,{show:"OutOfState=Yes"}],
   ["CriminalGate","Ever arrested, charged or convicted of an offense?","radio",1,YN],["CriminalExplain","Please explain","textarea",1,null,{show:"CriminalGate=Yes"}],
   ["IdGate","Do they have a driver's license or state ID?","radio",1,YN],["IdFile","Upload the front of their driver's license or state ID","file",1,null,{show:"IdGate=Yes"}],
   ["SsGate","Do they have a Social Security card?","radio",1,YN],["SsFile","Upload the front of their Social Security card","file",1,null,{show:"SsGate=Yes"}]]}],
  attest:"I give Benevolent House permission to request my criminal history and abuse and neglect history and to receive the results. (A parent signs for anyone under 18.) The information given is true and complete."},
 /* Dec 22, 2026 (Haddie): a place for each police department's service call request and results. Staff only; the family page never lists it. */
 {key:"lead_calls",stage:"application",title:"Police service call records",short:"Recorded by Benevolent House.",kind:"lead",staffOnly:true,noGate:true,basis:"rule",basisText:"26 TAC §749.901(c)(7)(A), when police have come to a home of theirs in the past two years. Benevolent House requests them for every family.",fields:[]},
 {key:"finance",stage:"application",title:"Financial statement",pdfTitle:"Financial Statement",short:"Your household's monthly income and expenses.",kind:"form",doc:"finance",sign:"cg",basis:"rule",basisText:"26 TAC §749.901(c): household income and expenses, verified, showing the family can meet its needs without foster care reimbursement",
  sections:[{t:"Monthly income",who:"hh",f:[
    ["hhIncome","Each source of income (take-home pay after taxes)","list",1,null,{cols:[["who","Whose income","text"],["source","Source (employer, Social Security, retirement, child support, other)","text"],["amount","Monthly amount","money"]]}]]},
   {t:"Monthly expenses",who:"hh",intro:"Close estimates are fine. Enter 0 for anything that does not apply.",f:[
    ["exHousing","Rent or mortgage","money",1],["exUtilities","Utilities (electric, gas, water, trash, internet, phone)","money",1],["exFood","Groceries and household supplies","money",1],
    ["exCar","Car payments","money",1],["exClothing","Clothing","money",1],["exPets","Pet care","money",1],["exEntertain","Entertainment","money",1],["exLegal","Court-ordered payments (child support, alimony, other)","money",1],["exGas","Gas and car maintenance","money",1],["exInsurance","Insurance (health, auto, home, life)","money",1],
    ["exDebt","Credit cards and loans","money",1],["exChildcare","Child care","money",1],["exMedical","Medical costs not covered by insurance","money",1],["exOther","Anything else","money",1]]},
   {t:"Insurance and financial history",who:"hh",f:[
    ["hhInsHealth","Health insurance company (or None)","text",1],["hhInsAuto","Auto insurance company (or None)","text",1],
    ["hhFinHistory","In the last seven years, have you had any of the following?","checks",1,["Bankruptcy","Foreclosure or eviction","Accounts in collections","Wage garnishment","None of these"]],
    ["hhFinExplain","Please explain each one, with dates and how it was resolved","textarea",1,null,{show:"hhFinHistory~Bankruptcy|Foreclosure or eviction|Accounts in collections|Wage garnishment"}]]}],
  attest:"This financial information is true and complete to the best of my knowledge. I understand that foster care reimbursement begins only after a child is placed in my home and is for the child's care."},
 {key:"up_id",stage:"application",title:"Photo ID",short:"A driver's license or state ID for each caregiver.",kind:"upload",multi:true,basis:"rule",basisText:"26 TAC §749.901(c): identity and age of each prospective caregiver",exp:{per:"Whose license or ID",date:"Expires on",label:"License or ID",ppl:"cg",none:"This ID has no expiration date"},help:"Take a clear photo of the front of each caregiver's driver's license or state ID, or upload a PDF. A license from another state is fine. If you get a new one later, you can add it here."},
 {key:"up_ssn",stage:"application",title:"Social Security card",short:"A copy of the card for each caregiver.",kind:"upload",multi:true,basis:"bh",basisText:"Used to verify identity for each caregiver's background checks",help:"Take a clear photo of the front of each caregiver's Social Security card, or upload a PDF. Benevolent House uses it to verify the information on your background checks. Only Benevolent House staff can see it. If a card is lost, you can <a href=\"https://www.ssa.gov/number-card/replace-card\" target=\"_blank\" rel=\"noopener\">request a replacement from Social Security</a>; upload it as soon as it arrives."},
 {key:"up_birth",stage:"application",title:"Birth certificate",short:"For each caregiver.",kind:"upload",multi:true,basis:"bh",basisText:"Used with your ID to verify identity and age for background checks",help:"Take a clear photo of each caregiver's birth certificate, or upload a PDF. A copy is fine; we do not need the original."},
 {key:"up_income",stage:"application",title:"Proof of income",short:"At least two proofs of income for each person who earns income.",kind:"upload",multi:true,basis:"rule",basisText:"26 TAC §749.901(c): documentation verifying the household's income",help:"For each person with income, upload <b>at least two</b> of these: <ul><li>pay stubs from the last 3 months</li><li>bank statements from the last 3 months</li><li>your most recent tax return</li></ul><b>If you choose bank statements,</b> we only need the page or pages that show your income being deposited, such as your paychecks. We do not need to see your other transactions, so you are welcome to leave those pages out, or cover the purchases on a page before you upload it. Other income, such as Social Security, disability or retirement, can be shown with an award letter or statement. You may also cover account numbers."},
 {key:"up_vehicle",stage:"application",when:A=>((A.M||{}).hhVehiclesGate||"Yes")==="Yes",title:"Auto insurance and registration",short:"For each vehicle that will carry children.",kind:"upload",multi:true,exp:{per:"Vehicle (year, make and model)",date:"Insurance expires on",label:"Auto insurance"},basis:"rule",basisText:"26 TAC Chapter 749 transportation rules: licensed drivers, insured and registered vehicles",help:"Upload your current insurance card and registration for each vehicle that will be used to transport children."},
 {key:"up_driving",stage:"application",title:"Driving records",short:"A 3-year record for each caregiver who will drive children.",kind:"upload",multi:true,basis:"bh",help:"Order your driving record online from the <a href=\"https://txapps.texas.gov/tolapp/txldrcdr/TXDPSLicenseeManager\" target=\"_blank\" rel=\"noopener\">Texas Department of Public Safety</a>. There are several record types, so be sure to choose the <b>3-Year History Record (Type 2)</b>, which costs $6. It takes about 10 minutes. You will need your license, your date of birth, the last 4 digits of your Social Security number, and the audit number printed on your license. Save it as a PDF and upload it here."},
 {key:"up_relationship",stage:"application",title:"Marriage and divorce papers",short:"Your marriage certificate and any divorce decrees.",kind:"upload",multi:true,basis:"rule",basisText:"26 TAC §749.901(c)(4): current and previous marriages",when:A=>/Married|Divorced|Widowed|Separated/.test(A.v("hhMarital")||"")||A.v("cg1PrevMarried")==="Yes"||(A.v("cg2PrevMarried")==="Yes"&&A.second!==false),help:"Upload your marriage certificate, if you are married, and the paper that ended each past marriage for either caregiver, such as the final divorce decree or a death certificate."},
 {key:"up_education",stage:"application",title:"Diploma or transcript",short:"For each caregiver, or let us know you would like to take our test.",kind:"upload",multi:true,basis:"bh",help:"Upload a diploma, GED certificate or transcript showing the highest level of education each caregiver has completed. If a caregiver did not finish high school or a GED, choose <b>I did not finish high school</b> below. Benevolent House will contact you to set up a test instead."},
 {key:"up_physical",stage:"application",title:"Physician's statement",short:"A health statement from your doctor for each caregiver.",kind:"upload",multi:true,basis:"bh",basisText:"Supports the health assessment in 26 TAC §749.901(c)(8)",help:"Ask your doctor for a signed statement, from a visit in the last 12 months, that you are physically able to care for children. <a href=\"/apply/forms/BH-Physician-Statement.pdf\" target=\"_blank\" rel=\"noopener\">Print our physician's statement form</a> to take with you, or upload a letter from your doctor."},
 {key:"up_affidavit",stage:"application",title:"Notarized affidavit",short:"Texas Form 2985, signed in front of a notary.",kind:"upload",multi:true,basis:"bh",basisText:"Texas HHSC Form 2985 (Human Resources Code §42.059), which Benevolent House asks of every caregiver",help:"<a href=\"https://fhb.hhs.texas.gov/forms/2000-2999/form-2985-affidavit-applicants-employment-a-licensed-operation-or-registered-child-care-home\" target=\"_blank\" rel=\"noopener\">Open Texas Form 2985</a>, print it, and sign it in front of a notary. Each caregiver signs their own. Benevolent House staff are notaries, so you are welcome to sign it with us at no cost. Upload the notarized copy here."},
 {key:"up_pets",stage:"application",when:A=>!kinOnly(A)||!!A.petSent,title:"Pet vaccination records",short:"Current rabies vaccination for each dog and cat.",kind:"upload",multi:true,exp:{per:"Pet's name",date:"Rabies vaccine due again on",label:"Rabies vaccination"},basis:"rule",basisText:"26 TAC §749.1011: pets vaccinated as required",help:"Upload current vaccination records from your veterinarian for each dog and cat in your home. If you have no pets, choose \"This does not apply to us\"."},
 /* Dec 24, 2026 (Ms. Orr): homeowner's or renter's insurance is not required (26 TAC Chapter 749), so no family is asked for it.
    The entry stays, never shown, so a copy sent before then keeps its name. */
 {key:"up_home_ins",when:()=>false,stage:"application",title:"Homeowner's or renter's insurance",short:"The page showing your current policy and dates.",kind:"upload",multi:true,exp:{per:"Insurance company",date:"Policy expires on",label:"Home insurance"},basis:"bh",help:"Upload the declarations page (the summary page) of your current homeowner's or renter's insurance policy. It shows your name, address and the policy dates. If you do not have homeowner's or renter's insurance, choose <b>We do not have this insurance</b> below."},
 /* ---------------- Initial walk-through ---------------- */
 {key:"up_floorplan",stage:"walkthrough",title:"Floor plan",short:"Each room with its size, where a placed child would sleep, and the emergency exits.",kind:"upload",multi:true,basis:"rule",basisText:"26 TAC Chapter 749: the home's emergency evacuation plan and sleeping arrangements",help:"Sketch each floor of your home and include: <ul><li>every room, labeled (bedroom, kitchen, bathroom and so on)</li><li>the size of each room in feet, for example 12 x 10</li><li>which bedroom or bedrooms a child placed with you would sleep in, whether through foster care, kinship care or adoption</li><li>the emergency exits: the doors and windows you would use to get out, and where your family meets outside</li></ul>A hand drawing photographed with your phone is fine."},
 {key:"up_photos",stage:"walkthrough",title:"Home photos",short:"The outside of your home, each room and the yard.",kind:"upload",multi:true,basis:"bh",help:"Take clear photos of the outside of your home from the front, the back and both sides. Then take a photo of each room, including bedrooms, bathrooms and the kitchen, plus the front and back yard. Include any pool, hot tub or nearby water, and where medications and chemicals are locked. If you keep firearms, include your locked gun safe or cabinet, closed."},
 {key:"up_family_photo",stage:"walkthrough",title:"Family photo",short:"One or more photos of your family.",kind:"upload",multi:true,basis:"bh",help:"Upload one or more photos of your household together. Everyday photos are perfect. We include a family photo with your home study."},
 {key:"up_fire",stage:"walkthrough",title:"Fire inspection",short:"From your city or county fire marshal.",kind:"upload",multi:true,basis:"bh",help:"Call your city or county fire marshal's office to ask for a foster home fire inspection. The fee varies by city. Upload the inspection report when you receive it."},
 {key:"visit_walk1",stage:"walkthrough",title:"Schedule your walk-through",short:"Pick times that work for you.",kind:"visit",visit:"walk1",basis:"rule",basisText:"26 TAC Chapter 749: the home is inspected for health and safety before verification"},
 {key:"homecheck",stage:"walkthrough",title:"Home readiness checklist",pdfTitle:"Home Readiness Checklist",short:"Walk through your home before we do.",kind:"form",doc:"homecheck",basis:"bh",basisText:"Prepares the family for the health and safety requirements of 26 TAC Chapter 749 and the Benevolent House walk-through",
  sections:[
   {t:"Safety equipment",who:"hh",f:[["hcSmokeAll","Working smoke detectors in the kitchen, in each bedroom, in the hallway outside the bedrooms, and on each floor","radio",1,R2],
    ["hcCOAll","Working carbon monoxide detector (needed if you have gas appliances, a propane heater, a fireplace, a wood stove or an attached garage)","radio",1,RN],
    ["hcExtOk","Fire extinguisher that works, is not expired, and is easy to reach","radio",1,R2],
    ["hcFirstAid","A stocked first aid kit","radio",1,R2]]},
   {t:"Medications and chemicals",who:"hh",f:[["hcMedsAll","All medications locked in a lockbox, including any kept in the refrigerator. This includes vitamins, supplements, eye drops, ointments and nasal sprays","radio",1,R2],
    ["hcMedsExp","No expired medications","radio",1,R2],
    ["hcPsych","Psychotropic medications double locked (a locked box inside a locked cabinet, for example)","radio",1,RN,{help:"Needed once a child in your care takes a psychotropic medication. Mark Ready if your setup is in place."}],
    ["hcChemAll","Cleaning supplies, detergents, chemicals, tools and sharp objects put away, out of children's reach","radio",1,R2],
    ["hcLatches","Safety latches on kitchen and bathroom cabinets that hold cleaning supplies or other unsafe items (if you are open to young children)","radio",1,RN]]},
   {t:"Kitchen and pantry",who:"hh",f:[["hcFoodExp","No expired food in the refrigerator, freezer or pantry","radio",1,R2],
    ["hcFoodCover","Food in the refrigerator covered or sealed, with no open bowls or loose food","radio",1,R2],
    ["hcFoodFloor","No food on the pantry floor. Keep all food at least 6 inches off the floor","radio",1,R2]]},
   {t:"Inside the home",who:"hh",f:[["hcRepairAll","Nothing broken: furniture, drawers, cabinet doors, windows, screens, steps, railings and light fixtures","radio",1,R2],
    ["hcBlinds","Blinds in good repair, with no broken, bent or missing slats, and cords out of children's reach","radio",1,RN],
    ["hcClean","Home clean and free of clutter that could trip, fall or block an exit","radio",1,R2],
    ["hcPests","No insects or rodents","radio",1,R2],
    ["hcBeds","A bed for each child, and bedrooms with a window or door to get out in an emergency","radio",1,R2],
    ["hcMattress","Mattress protectors on the beds foster children will use","radio",1,R2],
    ["hcOutletsAll","Outlets covered, and electrical cords and fans secured (if you are open to young children)","radio",1,RN],
    ["hcPinch","Latches or guards on drawers, doors and cabinets that could pinch small fingers (if you are open to young children)","radio",1,RN],
    ["hcGunsGate","Are there firearms in your home?","radio",1,YN],
    ["hcGuns","Firearms stored unloaded and locked, with ammunition locked separately","radio",1,R2,{show:"hcGunsGate=Yes"}]]},
   {t:"Outside the home",who:"hh",f:[["hcYardAll","Yard free of trash, junk, debris and standing water, with no tools left out","radio",1,R2],
    ["hcAnts","No ant piles or ant beds in the yard","radio",1,R2],
    ["hcTrash","Outside trash cans covered, with lids that close","radio",1,R2],
    ["hcCars","No vehicles that do not run, or other equipment children could get into or hurt themselves on","radio",1,RN],
    ["hcFence","Fence in good repair, with no broken or missing slats and gates that close","radio",1,RN],
    ["hcPlay","Swings, slides and play equipment in good repair: no rust, sharp edges or loose parts","radio",1,RN],
    ["hcPets","Pets vaccinated and friendly around children","radio",1,RN],
    ["hcTrampGate","Do you have a trampoline?","radio",1,YN],
    ["hcTrampOk","Trampoline in good repair, with no torn net, missing springs or rust, and pads covering the springs, hooks and frame","radio",1,R2,{show:"hcTrampGate=Yes"}],
    ["hcTrampLadder","Trampoline ladder removed whenever it is not in use","radio",1,RN,{show:"hcTrampGate=Yes"}],
    ["hcPoolGate","Do you have a pool or hot tub?","radio",1,YN],
    ["hcPoolBarrier","Pool has a barrier at least 4 feet high on all sides (an outside wall of the house can be one side)","radio",1,RN,{show:"hcPoolGate=Yes"}],
    ["hcPoolGates","Gates closed and locked when the pool or hot tub is not in use","radio",1,RN,{show:"hcPoolGate=Yes"}],
    ["hcPoolDoors","Every door from the house to the pool or hot tub has a door alarm, or a lock only an adult can open","radio",1,RN,{show:"hcPoolGate=Yes"}],
    ["hcPoolFloat","A flotation device you can throw, such as a ring buoy, is kept nearby","radio",1,R2,{show:"hcPoolGate=Yes"}],
    ["hcPoolWater","Water clear enough to see the bottom, and pool chemicals and equipment locked away from children","radio",1,R2,{show:"hcPoolGate=Yes"}],
    ["hcPoolLadder","Ladder removed from an above-ground pool when it is not in use","radio",1,RN,{show:"hcPoolGate=Yes"}]]},
   {t:"What is left",who:"hh",f:[["hcLeft","Anything you marked Needs work, and when you plan to have it done","textarea",0]]}],
  /* Dec 28, 2026: the first version of this checklist. Shown only for families who sent it before the list changed, so their answers stay next to the words they answered. */
  sectionsV1:[
   {t:"Safety equipment",who:"hh",f:[["hcSmoke","Working smoke detectors in each bedroom, in the hallway outside the bedrooms, and on each floor","radio",1,R2],
    ["hcCO","A working carbon monoxide detector (needed if you have gas appliances, a fireplace or an attached garage)","radio",1,RN],
    ["hcExt","A fire extinguisher that is charged and easy to reach near the kitchen","radio",1,R2],["hcFirstAid","A stocked first aid kit","radio",1,R2]]},
   {t:"Medications, chemicals and food",who:"hh",f:[["hcMeds","All medications locked in a lockbox, including any kept in the refrigerator","radio",1,R2],
    ["hcPsych","Psychotropic medications double locked (a locked box inside a locked cabinet, for example)","radio",1,RN,{help:"Needed once a child in your care takes a psychotropic medication. Mark Ready if your setup is in place."}],
    ["hcChem","Cleaning supplies, chemicals, tools and sharp objects stored out of children's reach","radio",1,R2],
    ["hcFood","Refrigerator and pantry clean, with no expired food and no food stored on the pantry floor","radio",1,R2]]},
   {t:"Inside the home",who:"hh",f:[["hcRepair","Nothing broken: drawers, cabinet doors, windows, screens, steps, railings and light fixtures all in good repair","radio",1,R2],
    ["hcClean","Home clean and free of clutter that could trip, fall or block an exit","radio",1,R2],
    ["hcBeds","A bed for each child, and bedrooms with a window or door to get out in an emergency","radio",1,R2],
    ["hcOutlets","Outlet covers and secured cords, blind cords and fans (if you are open to young children)","radio",1,RN],
    ["hcGunsGate","Are there firearms in your home?","radio",1,YN],
    ["hcGuns","Firearms stored unloaded and locked, with ammunition locked separately","radio",1,R2,{show:"hcGunsGate=Yes"}]]},
   {t:"Outside the home",who:"hh",f:[["hcYard","Yard free of trash, junk, piles of debris, standing water and ant beds","radio",1,R2],
    ["hcCars","No vehicles that do not run, or other equipment children could get into or hurt themselves on","radio",1,RN],
    ["hcFence","Fence in good repair, with no broken or missing slats and gates that close","radio",1,RN],
    ["hcPool","Pool or hot tub: enclosed on all sides by a barrier at least 4 feet high (a wall of the house can be one side), gates that close and latch, and a lifesaving device such as a ring buoy or reach pole nearby","radio",1,RN],
    ["hcTramp","Trampoline or play equipment in good repair: no torn nets or pads, missing springs, rust or sharp edges","radio",1,RN],
    ["hcPets","Pets vaccinated and friendly around children","radio",1,RN]]},
   {t:"What is left",who:"hh",f:[["hcLeft","Anything you marked Needs work, and when you plan to have it done","textarea",0]]}]},
 {key:"lead_walk1",stage:"walkthrough",title:"Initial walk-through and environmental health checklist",short:"Completed by Benevolent House.",kind:"lead",basis:"rule",basisText:"26 TAC Chapter 749 health and safety requirements for foster homes",
  fields:[["date","Date of the walk-through","date",1],["staff","Completed by","text",1],
   ["eh1","Home and grounds are clean and free of hazards","select",1,["Yes","No","Corrected"]],["eh2","Kitchen and food areas are clean; perishable food refrigerated","select",1,["Yes","No","Corrected"]],
   ["eh3","Safe drinking water, working sewage system, hot and cold running water","select",1,["Yes","No","Corrected"]],["eh4","At least one working toilet, sink and tub or shower inside; bathrooms clean and stocked","select",1,["Yes","No","Corrected"]],
   ["eh5","Garbage in covered containers and removed weekly; no insects or rodents","select",1,["Yes","No","Corrected"]],["eh6","Yard drained, free of trash; outdoor structures free of splinters","select",1,["Yes","No","Corrected"]],
   ["eh7","Ventilation adequate; open windows and doors screened","select",1,["Yes","No","Corrected"]],["eh8","Medications, chemicals and cleaning supplies out of children's reach","select",1,["Yes","No","Corrected"]],
   ["eh9","Safety outlet covers and secured fans where young children may be placed","select",1,["Yes","No","Corrected","Not applicable"]],["eh10","Floors and steps not slippery; glass doors marked at a child's eye level","select",1,["Yes","No","Corrected"]],
   ["eh11","Working smoke detectors; carbon monoxide detector where needed; fire extinguisher","select",1,["Yes","No","Corrected"]],
   ["notes","Items the family needs to correct, and other notes","textarea",0],["proof","Signed checklist or photos (optional)","file",0]]},
 /* ---------------- Training ---------------- */
 {key:"up_cpr",stage:"training",title:"CPR and First Aid",short:"A current card for each caregiver.",kind:"upload",multi:true,exp:{per:"Whose card",date:"Card expires on",label:"CPR and First Aid",ppl:"cg"},basis:"rule",basisText:"26 TAC Chapter 749: caregivers certified in first aid and infant, child and adult CPR",help:"Upload each caregiver's current CPR and First Aid card covering infants, children and adults. Benevolent House teaches CPR and First Aid for $40 per person, paid directly to the Benevolent House trainer; call us at (214) 774-4871 to join a class."},
 {key:"lead_training",stage:"training",title:"Pre-service training complete",short:"Confirmed by Benevolent House.",kind:"lead",basis:"rule",basisText:"26 TAC §749.803 and §749.805: pre-service training before verification",
  fields:[["date","Date confirmed","date",1],["notes","Notes","textarea",0]]},
 /* ---------------- Home study ---------------- */
 {key:"questionnaire",stage:"homestudy",title:"Home study questionnaire",pdfTitle:"Home Study Questionnaire",short:"Your family's story, in your own words.",kind:"form",doc:"questionnaire",sign:"cg",basis:"rule",basisText:"26 TAC §749.901(c) and §749.903: information the home assessment must cover",
  sections:[
   {t:"Your home and safety",who:"hh",f:[
    ["hhHomeType","Type of home","select",1,["Single-family house","Duplex or townhome","Apartment","Mobile or manufactured home","Other"]],["hhOwnRent","Do you own or rent?","select",1,["Own","Rent","Living with family","Other"]],
    ["hhBedrooms","Number of bedrooms","number",1],["hhBathrooms","Number of bathrooms","number",1],
    ["hhSleeping","Sleeping arrangements, one row per bedroom","list",1,null,{cols:[["room","Room","text"],["now","Who sleeps there now","text"],["beds","Beds","text"],["child","Would a placed child sleep here?","select",["Yes","No"]]]}],
    ["hhNeighborhood","Describe your home and neighborhood","textarea",1],
    ["hhPetsGate","Do you have pets or other animals?","radio",1,YN],
    ["hhPets","Pets and animals","list",1,null,{show:"hhPetsGate=Yes",cols:[["name","Name","text"],["type","Type and breed","text"],["age","Age","text"],["where","Indoor or outdoor","select",["Indoor","Outdoor","Both"]],["vax","Vaccinations current","select",["Yes","No"]],["kids","How they are with children","text"]]}],
    ["hhVehiclesGate","Will you drive children in your own vehicle?","radio",1,["Yes","No, we do not have a vehicle or do not drive"]],
    ["hhVehicles","Vehicles that will be used to transport children","list",1,null,{show:"hhVehiclesGate=Yes",cols:[["car","Year, make and model","text"],["insured","Insured","select",["Yes","No"]],["belts","Seat belt for every seat","select",["Yes","No"]]]}],
    ["hhSmoke","Does anyone in your home smoke or vape?","radio",1,YN],["hhSmokeWhere","Where, and how you keep it away from children, the inside of your home and your vehicles","textarea",1,null,{show:"hhSmoke=Yes"}],
    ["hhFirearmsGate","Are there firearms, ammunition or other weapons on your property?","radio",1,YN],
    ["hhFirearmsStorage","How are they stored so children cannot reach them?","textarea",1,null,{show:"hhFirearmsGate=Yes",help:"You do not need to tell us how many firearms you own or what kind. We only need to know they are stored safely, as the Texas Minimum Standards require."}],
    ["hhMedsStorage","How are medications stored so children cannot reach them?","textarea",1],
    ["hhChemStorage","How are cleaning supplies, chemicals and flammable items such as gasoline or propane stored?","textarea",1],
    ["hhWater","Do you have any of these on or near your property?","checks",1,["In-ground pool","Above-ground pool","Hot tub or spa","Pond, lake, river or creek","None of these"]],
    ["hhWaterSafety","Describe the safety measures for each one (fences, gates, alarms, covers)","textarea",1,null,{show:"hhWater~In-ground pool|Above-ground pool|Hot tub or spa|Pond, lake, river or creek"}]]},
   {t:"Your household",who:"hh",f:[
    ["hhDecisions","How do you make decisions and share responsibilities in your home?","textarea",1,null,{ask:"Who handles the money, meals, school and chores? Think of a recent big decision. How did you make it?"}],
    ["hhExtendedFamily","Tell us about your extended family, how they feel about you fostering or adopting, and how they will support you","textarea",1,null,{ask:"Who are you closest to? What did they say when you told them? Who lives nearby and can help?"}],
    ["hhHouseholdAttitudes","How do the others in your home, including your children, feel about fostering or adopting, and how will each one help?","textarea",1,null,{ask:"What has each person said about it? What are they excited or worried about? What will each one do to help?"}],
    ["hhMembersHealthGate","Does anyone else in your home have, or have they ever had, a physical health, mental health, alcohol or drug concern?","radio",1,YN],
    ["hhMembersHealth","Please explain","textarea",1,null,{show:"hhMembersHealthGate=Yes"}],
    ["hhSupport","Who supports you? Friends, church, community groups and others you can lean on","textarea",1,null,{ask:"Who would you call at 2 a.m.? Who could bring a meal, give a ride or sit with a child? Tell us their names and how you know them."}],
    ["hhReligion","What role does faith or spirituality play in your home, if any? How would you support a child whose beliefs are different from yours?","textarea",1],
    ["hhReligionMedical","Would any belief affect your willingness to get medical or mental health care for a child?","radio",1,YN],
    ["hhReligionMedicalExplain","Please explain, and how you would make sure the child still receives the care their support team directs","textarea",1,null,{show:"hhReligionMedical=Yes"}]]},
   {t:"Your story together",who:"hh",when:A=>A.second,intro:"Your home study tells your relationship as a story, so please write it like one. Places, dates and small moments all help. Answer these together. If you are applying with a relative or friend instead of a spouse or partner, tell us the story of that relationship.",f:[
    ["hhMet","How did you meet? Tell us when, where, and what drew you to each other","textarea",1,null,{ask:"When and where was it? Who spoke first? What did each of you notice about the other? What made you want to see each other again?"}],
    ["hhCourtship","How did your relationship grow from there? Walk us through it with dates, such as when you started dating, moved in together, got engaged and married","textarea",1,null,{ask:"Where did you go on early dates? When did you know this was the one? How did the proposal happen, and what was the wedding like? Skip any part that does not apply to you."}],
    ["hhTogetherNow","What does your relationship look like today? What do you enjoy doing together, and how do you stay close?","textarea",1,null,{ask:"What does a good evening or weekend look like for the two of you? What makes you laugh? What does each of you do that makes the other feel loved?"}],
    ["hhDisagree","Every couple disagrees. What do you disagree about most, and how do you work it out?","textarea",1,null,{ask:"Think of the last time. What was it about, what did each of you do, and how did you make up?"}],
    ["hhHardTime","What is the hardest thing you have been through together, and how did it change your relationship?","textarea",1,null,{ask:"What happened, and about when? How did each of you handle it? What did you learn about each other?"}],
    ["hhProtect","How will you support each other, and protect your time together, once a child joins your home?","textarea",1,null,{ask:"Who will you lean on when you are tired? How will you share the work? How will you make time for each other?"}]]},
   {t:"Your children who live outside your home",who:"hh",intro:"Anything you already told us is filled in. Please check it, and add each child's address, phone number and email. If you have no children who live somewhere else, answer No to both questions.",f:KIDS_OUT},
   {t:"Parenting",who:"hh",f:[
    ["hhParenting","What do you believe children need to grow and thrive?","textarea",1],
    ["hhExpectations","What will you expect of a child in your home, and how will you build their self-esteem? How would you adjust if a child is not ready for what you expect?","textarea",1],
    ["hhDiscipline","How do you guide behavior and set house rules? What do you do when a rule is broken, and how do you change that for a child's age and needs?","textarea",1,null,{ask:"Give a real example. What was the rule, what did the child do, and what did you do next?"}],
    ["hhTrauma","How might abuse, neglect, being taken advantage of, or being separated from family affect a child, and how would you respond?","textarea",1,null,{ask:"How might it show up at bedtime, at meals, at school or after a visit? What would you say and do?"}],
    ["hhBirthFamily","How do you feel about a child's birth family, and how would you support visits and reunification?","textarea",1,null,{ask:"How would you talk about the child's parents in front of the child? What would you do before and after a visit?"}],
    ["hhCulture","How would you honor a child's race, culture, language and background if they are different from yours?","textarea",1],
    ["hhSexEd","How would you teach body safety and answer a child's questions about their body and relationships, at their age level?","textarea",1],
    ["hhTeamwork","How will you work with the child's caseworker, therapist, school and Benevolent House?","textarea",1],
    ["hhReimburse","In your own words, how does foster care reimbursement work, and how will you cover a child's needs until the first payment arrives?","textarea",1,null,{none:1,help:"Reimbursement begins after a child is placed and helps pay for that child's care. It is not income for household bills. The first payment can come four to eight weeks after a child arrives. If you are applying only to adopt, write Not applicable."}]]},
   {t:"Children you hope to care for",who:"hh",f:[
    ["hhLevel","Needs you feel ready to care for","checks",1,["Children with typical needs","Children with emotional or behavioral needs","Children with medical needs","Children with developmental or intellectual disabilities","Pregnant or parenting teens","Not sure yet"]],
    ["hhConditions","Which behaviors or needs do you feel able to handle? Which do you not feel ready for, and why?","textarea",1]]},
   {t:"Your motivation",who:"cg",f:[["Inspired","What inspired you to foster or adopt?","textarea",1,null,{ask:"Was there a moment, a person or a child that started it? What do you hope to give, and what do you hope to gain?"}],["Ready","How long have you considered it, and what makes you feel ready now?","textarea",1],
    ["HomeHope","What kind of home do you hope to give a child?","textarea",1],["Permanency","How do you feel about reunification, adoption and a child's long-term future?","textarea",1]]},
   {t:"Your story",who:"cg",f:[["Looks","If someone were meeting you for the first time, what would they see?","textarea",1,null,{ask:"Your height and build, your hair and eye color, how you usually dress, your smile, glasses or tattoos, and anything else people notice.",min:12}],
    ["Self","What kind of person are you?","textarea",1,null,{ask:"What are your best qualities? What would your closest friend say about you? What makes you laugh, and what gets under your skin? What are you working on?"}],
    ["Parents","Your parents, or the adults who raised you","list",1,null,{cols:[["name","Name","text"],["relation","Relationship","text"],["living","Living","select",["Yes","No"]],["city","City and state","text",null,{optIf:"living=No"}],["contact","How often you are in contact","text",null,{optIf:"living=No"}]]}],
    ["ParentsValues","What values or habits from how you were raised shape how you parent today?","textarea",1],
    ["Childhood","Describe your childhood","textarea",1,null,{ask:"Who was in your home, and where did you live? What was a normal day like? What is a favorite memory, and what was hard? How did you get along with each parent?"}],
    ["Disciplined","How were you disciplined as a child? How did you feel about it then, and how do you see it now?","textarea",1,null,{ask:"What did your parents do when you broke a rule? Give an example. What would you repeat, and what would you never do?"}],
    ["Siblings","Your brothers and sisters (or None)","textarea",1],
    ["Stress","How do you manage stress?","textarea",1,null,{ask:"Think of a hard week. How could people tell you were stressed, and what helped?"}],["Anger","How do you handle anger or frustration?","textarea",1,null,{ask:"What makes you angry? What do you do in the moment, and what do you do afterward?"}]]},
   {t:"Your health",who:"cg",intro:"Health conditions rarely stop a family from fostering. We ask so we can plan support if you need it.",f:[
    ["MedGate","Do you have any diagnosed medical conditions, past or present?","radio",1,YN],
    ["MedConditions","Medical conditions","list",1,null,{show:"MedGate=Yes",cols:[["condition","Condition","text"],["year","Year diagnosed","text"],["status","Status","select",["Managed","Resolved","Ongoing treatment"]],["limits","Does it limit your care of children?","select",["No","Yes"]]]}],
    ["MHGate","Have you ever been diagnosed with a mental health condition, or gone to counseling or therapy?","radio",1,YN],
    ["MHHistory","Mental health and counseling","list",1,null,{show:"MHGate=Yes",cols:[["reason","Condition or reason","text"],["dates","Dates","text"],["status","Status","select",["Resolved","Ongoing","As needed"]]]}],
    ["MedsGate","Do any medications you take affect your ability to care for children, for example by making you drowsy?","radio",1,YN],
    ["MedsExplain","Please explain","textarea",1,null,{show:"MedsGate=Yes"}],
    ["Wellbeing","How do you care for your physical, mental and emotional health today?","textarea",1]]},
   {t:"Relationships",who:"cg",f:[
    ["CurrentRelationship","What is strong in your relationship, and what would you like to work on? If you are single, tell us about your life and whether you are dating anyone","textarea",1,null,{help:"Each caregiver answers this one personally.",ask:"What does your partner do that you are grateful for? What do you wish were easier between you?"}],
    ["PrevGate","Have you had any previous marriages or long-term relationships?","radio",1,YN],
    ["Previous","Previous marriages and long-term relationships","list",1,null,{show:"PrevGate=Yes",cols:[["name","Former partner's name","text"],["type","Type","select",["Marriage","Long-term relationship","Lived together"]],["years","Years together","text"],["ended","How it ended","text"],["now","Children together, and how you get along now","text",null,{opt:1}]]}],
    ["PrevLearned","What did you learn from those relationships?","textarea",1,null,{show:"PrevGate=Yes"}]]},
   {t:"Life experiences",who:"cg",intro:"These questions are personal. What matters most is how you have healed and grown.",f:[
    ["TraumaGate","Have you ever experienced abuse, neglect or another trauma, yourself or through someone close to you?","radio",1,YN],
    ["TraumaStory","How did it affect you, and what has helped you heal? How might it shape the way you care for a child who has been hurt?","textarea",1,null,{show:"TraumaGate=Yes"}],
    ["SubstanceGate","Have you ever used, or been affected by someone else's use of, alcohol or drugs in a way that mattered in your life?","radio",1,YN],
    ["SubstanceStory","Please describe it and how it was resolved","textarea",1,null,{show:"SubstanceGate=Yes"}],
    ["Alcohol","Your alcohol use today","select",1,["None","Occasional (a few times a month or less)","Weekly","Daily"]],
    ["Loss","Describe a time you experienced separation or loss, and how you got through it","textarea",1,null,{ask:"Who or what did you lose, and about when? Who or what helped you through it? How are you today?"}],
    ["ChildExperience","What experience do you have caring for children?","textarea",1,null,{ask:"What ages, whose children, and for how long? What did you do for them? What did you enjoy, and what was hard?"}]]},
   {t:"Your own views",who:"cg",when:A=>A.second,intro:"You answered the parenting questions together. Now each of you answers these on your own. It is fine if your answers are different.",f:[
   ["OwnHurt","How do you feel about caring for a child who has been abused, neglected or separated from their family?","textarea",1,null,{ask:"What comes to mind first? What would be hardest for you? What would you bring to that child?"}],
   ["OwnBirth","How do you personally feel about a child's birth parents, and about the child visiting them or going home?","textarea",1,null,{ask:"What would be easy for you? What would be hard? How would you talk with the child about them?"}],
   ["OwnDiscipline","How do you personally guide and correct a child? How is that different from your partner?","textarea",1,null,{ask:"Which of you is stricter? What does each of you do first when a child does not listen? What do you do when you disagree about it?"}],
   ["OwnRole","What will your part be in caring for a child each day?","textarea",1,null,{ask:"Mornings, meals, school, rides, appointments and bedtime: which will be yours? How does your work schedule fit?"}],
   ["OwnLimits","Which behaviors or needs would be hardest for you, and who would you turn to?","textarea",1,null,{ask:"Be honest. This helps us find the right child for your home. What would push your patience, and what would you do?"}]]},
  {t:"You and your children",who:"cg",f:[
    ["KidsStory","Tell us about your relationship with each of your children, including grown children and any who live somewhere else","textarea",1,null,{help:"If you have no children, write None.",ask:"Name each child. What are they like, and what do you do together? What is going well, and what has been hard? How might it affect a child placed with you?",none:1}],
    ["DisciplineChange","What would you change about the way you discipline, so that it fits the Benevolent House Discipline Policy?","textarea",1,null,{help:"Children in care may never be spanked or physically disciplined in any way. <a href=\"/files/BH-Discipline-Policy.pdf\" target=\"_blank\" rel=\"noopener\">Read the Discipline Policy</a>, then tell us what is new to you."}]]},
   {t:"Everyday skills",who:"cg",f:[
    ["Skills","Caring for a child takes reading, writing and math, such as reading medicine labels, keeping records and helping with homework. Are you comfortable doing these?","radio",1,["Yes","Yes, with some help","No"]],
    ["SkillsHelp","Who can help you right away when you need it, and how do you reach them?","textarea",1,null,{show:"Skills=Yes, with some help|No"}]]},
   {t:"If you hope to adopt",who:"hh",when:adopting,intro:"Texas asks a few more questions of families who hope to adopt.",f:[
    ["hhBudget","How do you plan your spending and pay your bills?","textarea",1],
    ["hhChildInsurance","What medical insurance would cover a child you adopt?","text",1],
    ["hhDevelopment","What do you know about how children grow and learn at the ages you hope to adopt?","textarea",1],
    ["hhResources","What help in your community could you use for a child who has been hurt, such as counseling, support groups or your church?","textarea",1],
    ["hhSiblingContact","How would you support a child's ties to brothers and sisters, and possible contact with their birth family, after adoption?","textarea",1]]},
   {t:"If you hope to adopt: about you",who:"cg",when:adopting,f:[
    ["JobHistory","What jobs did you have before your current one, and about when?","textarea",1],
    ["Infertility","If infertility is part of your story, how do you feel about it today, and about raising a child not born to you?","textarea",1,null,{help:"If it is not part of your story, write Does not apply."}]]},
   {t:"Last question",who:"hh",f:[["hhMore","Is there anything else you would like us to know about your family?","textarea",0]]}],
  attest:"These answers are true and complete to the best of my knowledge, and I answered my own section personally."},
 {key:"plan",stage:"homestudy",title:"Household plan",pdfTitle:"Household Plan: Daily Life, Child Care and Emergencies",short:"Your routine, child care, schools, doctors and emergency plan.",kind:"form",doc:"plan",sign:"cg",basis:"rule",basisText:"26 TAC §749.901(c)(12), child care plans, and §749.1009, emergency plans",
  sections:[
   {t:"A typical week",who:"hh",f:[["hhSchedule","Who is home with children during a typical week? Include each caregiver's work days and hours","textarea",1],
    ["hhWeekday","Describe a typical weekday from wake-up to bedtime","textarea",1],["hhWeekend","Describe a typical weekend","textarea",1]]},
   {t:"Child care and backup caregivers",who:"hh",intro:"Only adults approved by Benevolent House, with a background check on file, may babysit or provide respite for a child in your care.",f:[
    ["hhChildCarePlan","What is your plan for child care while you work or have other commitments?","textarea",1],
    ["hhLicensedCare","Have you found a licensed child care provider?","select",1,["Yes","Still looking","Not needed, a caregiver is home"]],["hhLicensedName","Name of the provider","text",1,null,{show:"hhLicensedCare=Yes"}],
    ["hhEmergency","Adults you would like approved as babysitters or backup caregivers","list",0,null,{cols:[["name","Full name","text"],["relation","Relationship","text"],["phone","Phone","tel"],["city","City","text"]]}],
    ["hhGuardian","If something happened to you, who would raise your children, including any child you adopt?","text",1],
    ["hhCrisis","Who would help if you became ill, lost your transportation, or had a death in the family?","textarea",1]]},
   {t:"Schools and doctors",who:"hh",f:[
    ["hhSchools","Schools a placed child would attend","list",1,null,{cols:[["level","Level","select",["Child care or pre-K","Elementary","Middle","High school"]],["name","School","text"],["district","District","text"]]}],
    ["hhDoctors","Two doctors near you who accept STAR Health (Medicaid for children in foster care)","list",1,null,{cols:[["name","Doctor or clinic","text"],["city","City","text"],["phone","Phone","tel"]]}],
    ["hhDentists","Two dentists near you who accept STAR Health","list",1,null,{cols:[["name","Dentist or clinic","text"],["city","City","text"],["phone","Phone","tel"]]}]]},
   {t:"Emergency and disaster plan",who:"hh",f:[
    ["epExits","How would everyone get out of your home in a fire? Name two ways out of each bedroom","textarea",1],
    ["epMeetNear","Meeting place outside, near your home","text",1],["epMeetFar","Meeting place away from your neighborhood","text",1],
    ["epShelter","Safest place inside your home during a tornado or severe storm","text",1],
    ["epRelocate","Where would you stay if you had to leave your home? (name and address)","text",1],
    ["epUtilities","Where are your gas, water and electric shutoffs?","text",1],
    ["epExtinguisher","Where is your fire extinguisher?","text",1],["epFirstAid","Where is your first aid kit?","text",1],
    ["epSpecialNeeds","How would you get a baby, or a child who needs help moving, seeing or hearing, to safety? How would you bring each child's medications and medical equipment?","textarea",1],
    ["epVehicle","What would you do if your car broke down or was in an accident with children aboard?","textarea",1],
    ["epContact","An emergency contact outside your home (name and phone)","text",1]]}],
  attest:"This plan describes how our household will care for children and respond in an emergency. We will keep it current, post our emergency plan in our home, and practice it as Benevolent House requires."},
 {key:"references",stage:"homestudy",title:"References",short:"1 family and 2 community references, sent by email.",kind:"invites",sub:"reference",doc:"references",basis:"rule",basisText:"26 TAC §749.903(a)(5): references for the home assessment"},
 {key:"household_q",stage:"homestudy",title:"Household member questionnaires",short:"Each person who lives with you has their own, by email or with your help, at any age.",kind:"invites",sub:"household",doc:"household_q",when:A=>hhPeople(A).length>0,basis:"rule",basisText:"26 TAC §749.903: information about each household member for the home assessment"},
 {key:"adult_q",stage:"homestudy",title:"Questionnaires for your children who live elsewhere",short:"Each child answers their own, by email or with you, at any age.",kind:"invites",sub:"adult_child",doc:"adult_q",when:A=>adultKids(A).length+minorKids(A).length>0,basis:"rule",basisText:"26 TAC §749.903: information from children outside the home for the home assessment"},
 {key:"lead_bgc",stage:"homestudy",title:"Background checks cleared",short:"Recorded by Benevolent House for every person 14 and older.",kind:"lead",basis:"rule",basisText:"Human Resources Code Chapter 42 and 26 TAC Chapter 745",
  fields:[["requested","Date requested in CLASS","date",1],["cleared","Date every result was eligible","date",0],["notes","People checked and any notes","textarea",0],["proof","Eligibility letters and FBI results","file",0]]},
 {key:"lead_refs",stage:"homestudy",title:"References received",short:"Recorded by Benevolent House.",kind:"lead",basis:"rule",basisText:"26 TAC §749.903(a)(5)",
  fields:[["date","Date the last reference was received","date",1],["notes","Notes","textarea",0],["proof","Reference forms","file",0]]},
 {key:"lead_homestudy",stage:"homestudy",title:"Home study interviews and home assessment",short:"Completed by Benevolent House.",kind:"lead",basis:"rule",basisText:"26 TAC §749.901, §749.903 and §749.905: home assessment, interviews and household member interviews",
  fields:[["interviews","Dates of the interviews","text",1],["written","Date the home assessment was completed","date",0],["proof","Home assessment and screening guide","file",0]]},
 /* ---------------- Final walk-through ---------------- */
 {key:"agreements",stage:"final",title:"Caregiver agreements",pdfTitle:"Caregiver Agreements",short:"Read each agreement and sign once.",kind:"form",doc:"agreements",sign:"cg",agree:true,basis:"rule",basisText:"26 TAC §749.121 rights and responsibilities, discipline, confidentiality and emergency planning acknowledgments",
  sections:[{t:"How to reach you",who:"hh",intro:"We filled these in from your application. Change them if needed.",f:[["agText","Best cell number for text messages","tel",1],["agEmail","Best email for Benevolent House messages","email",1]]}],
  attest:"I have read each section above, I understand it, and I agree to it. I have received the Benevolent House caregiver policies, and I know they are available on my portal home page."},
 {key:"dd",stage:"final",title:"Reimbursement: direct deposit",pdfTitle:"Direct Deposit Authorization",short:"How you would like to be paid. Have a voided check or your bank's direct deposit form ready to upload.",kind:"form",doc:"dd",sign:"cg1",private:true,basis:"bh",
  sections:[{t:"",who:"hh",f:[["choice","How would you like to be paid?","radio",1,["Direct deposit to my bank account","Paper check"]],
   ["bank","Bank or credit union","text",1,null,{show:"choice=Direct deposit to my bank account"}],["acctType","Account type","select",1,["Checking","Savings"],{show:"choice=Direct deposit to my bank account"}],
   ["routing","Routing number (9 digits)","digits",1,null,{show:"choice=Direct deposit to my bank account"}],["account","Account number","digits",1,null,{show:"choice=Direct deposit to my bank account"}],
   ["proof","Upload a voided check, or your bank's direct deposit form or letter, showing your name and account number","file",1,null,{show:"choice=Direct deposit to my bank account"}]]}],
  attest:"I authorize Benevolent House to deposit my reimbursement into this account, and to correct any deposit made in error."},
 {key:"visit_final",stage:"final",title:"Schedule your final walk-through",short:"Pick times that work for you.",kind:"visit",visit:"final",basis:"rule",basisText:"26 TAC Chapter 749: the home meets the health and safety requirements before verification"},
 {key:"lead_final",stage:"final",title:"Final walk-through",short:"Completed by Benevolent House.",kind:"lead",basis:"rule",basisText:"26 TAC Chapter 749: the home meets the health and safety requirements before verification",
  fields:[["date","Date of the final walk-through","date",1],["staff","Completed by","text",1],["notes","Notes","textarea",0],["proof","Signed checklist or photos (optional)","file",0]]},
 {key:"lead_verify",stage:"final",title:"Verification",short:"Your home is verified.",kind:"lead",basis:"rule",basisText:"Verification of the foster home; the rights and responsibilities statement is signed by the foster parents and the agency at verification (26 TAC §749.121)",
  fields:[["date","Verification date","date",1],["capacity","Capacity and ages on the certificate","text",1],["countersign","Rights and responsibilities signed for Benevolent House by (name and date)","text",1],["proof","Verification certificate and the countersigned agreements","file",0]]}
];
/* Private fields never leave the browser except inside the signed PDF. */
const PRIVATE_FIELD=k=>/(Ssn|Dlnum|^routing$|^account$)$/.test(k);
/* the people each questionnaire is for, taken from the application */
function age(dob){if(!dob)return null;const d=new Date(dob+"T12:00:00"),n=new Date();let a=n.getFullYear()-d.getFullYear();if(n<new Date(n.getFullYear(),d.getMonth(),d.getDate()))a--;return a}
/* Dec 18, 2026: a family whose application came over from Binti confirms who lives in the home today, so household
   background checks and questionnaires are never dropped. The same keys feed the rest of the checklist. */
(function(){const app=ITEMS.find(i=>i.key==="application");const sec=app&&(app.sections||[]).find(x=>/Everyone else in your home/.test(x.t||""));if(!sec)return;
 ITEMS.splice(ITEMS.indexOf(app)+1,0,{key:"household_today",stage:"application",title:"Your household today",pdfTitle:"Household Today",short:"Confirm who lives in your home now.",kind:"form",doc:"household_today",
  when:A=>(A.M||{}).carried_over==="Binti",basis:"rule",basisText:"26 TAC §749.901(c): everyone who lives in the home, and adult children outside it",sections:[sec,
   /* Dec 26, 2026 (Ms. Orr): a kinship family from Binti was never asked how many children */
   {t:"The children you are caring for",who:"hh",when:A=>!!(A.rec&&A.rec.kinship),intro:"You are applying to care for a child or children you already know. Tell us about them, whether or not they live with you now.",f:[
    ["hhKinCount","How many children from your family or circle live with you now, or would come to live with you?","select",1,["1","2","3","4","5","6","7","8"]],
    ["hhKinWho","Their first names, ages and how you know them","textarea",1,null]]}]});
 DOCS.household_today=A=>`<p class="lede">Your application came over from Binti, so most of it is already done. Please confirm who lives in your home <b>today</b>, including anyone who has moved in or out since you started. Everyone 14 or older will get a background check form, and every person gets a short questionnaire.</p>`})();
KIDS_OUT.push(...ITEMS.find(i=>i.key==="application").sections.flatMap(x=>x.f).filter(f=>/^hh(Adult|Minor)Kids(Gate)?$/.test(f[0])));
function hhPeople(A){const M=A.M||{};return (M.hhOthersGate==="Yes"&&Array.isArray(M.hhMembers)?M.hhMembers:[]).filter(r=>r&&r.name).map(r=>({name:r.name.trim(),age:age(r.dob),relation:r.relation==="Other"?(r.other||"Other"):(r.relation||""),email:r.email||""}))}
function adultKids(A){const M=A.M||{};return (M.hhAdultKidsGate==="Yes"&&Array.isArray(M.hhAdultKids)?M.hhAdultKids:[]).filter(r=>r&&r.name&&!/^No/.test(r.contact||"")).map(r=>({name:r.name.trim(),age:age(r.dob),relation:r.relation==="Other"?(r.other||"Other"):(r.relation||""),email:r.email||"",phone:/\d{7}/.test(String(r.phone||"").replace(/\D/g,""))?r.phone:"",street:r.street||"",city:r.city||""}))}
const KIDK=["hhAdultKidsGate","hhAdultKids","hhMinorKidsGate","hhMinorKids"];
function mergeRows(rows){const m={},best={};ITEMS.forEach(i=>{const r=rows[i.key],d=r&&r.data;if(!d)return;
  const near=r.reviewed_at&&r.updated_at&&Math.abs(new Date(r.updated_at)-new Date(r.reviewed_at))<5000,t=new Date((near?r.submitted_at:r.updated_at)||r.submitted_at||0).getTime()||0;   /* an approval is not an edit */
  Object.keys(d).forEach(k=>{if(KIDK.includes(k)||(/Gate$/.test(k)&&d[k]===""&&m[k]))return;m[k]=d[k]});
  ["hhAdultKids","hhMinorKids"].forEach(k=>{if(d[k+"Gate"]&&(!best[k]||t>=best[k])){best[k]=t;m[k+"Gate"]=d[k+"Gate"];m[k]=d[k]||[]}})});return m}
const nmk=x=>String(x||"").trim().toLowerCase();
function inviteFor(p,V,P){const a=V.find(v=>nmk(v.name)===nmk(p.name));if(a)return a;return p.email?V.find(v=>nmk(v.email)===nmk(p.email)&&!P.some(q=>nmk(q.name)===nmk(v.name))):undefined}
/* Dec 31, 2026 (Ms. Orr): story questions. A short answer gets a gentle nudge, and staff see which ones are still short. There is no forced word count, because that only brings filler */
const wordsIn=v=>{const w=String(v||"").toLowerCase().match(/[a-z0-9\u00c0-\u024f']+/g)||[];return w.length>8&&new Set(w).size<w.length*.3?0:w.length};
const shortStory=(f,v)=>{const x=f[5]||{};if(f[2]!=="textarea"||!x.ask||!String(v||"").trim())return false;if(x.none&&/^\s*(none|n\/?a|not applicable|does not apply)\.?\s*$/i.test(v))return false;return wordsIn(v)<(x.min||25)};
/* Dec 31, 2026 (Ms. Orr): a written questionnaire for everyone. Children under 18 who live somewhere else have one too; a parent may help */
function minorKids(A){const M=A.M||{};return (M.hhMinorKidsGate==="Yes"&&Array.isArray(M.hhMinorKids)?M.hhMinorKids:[]).filter(r=>r&&r.name&&!/^No/.test(r.contact||"")).map(r=>({name:r.name.trim(),age:age(r.dob),relation:r.relation==="Other"?(r.other||"Other"):(r.relation||""),email:r.email||"",phone:/\d{7}/.test(String(r.phone||"").replace(/\D/g,""))?r.phone:"",where:r.where||"",kind:"minor_child"}))}
const peopleFor=(it,A)=>it.sub==="household"?hhPeople(A):adultKids(A).concat(minorKids(A)),kindsOf=it=>it.sub==="adult_child"?["adult_child","minor_child"]:[it.sub];
window.AP={minorKids,peopleFor,kindsOf,wordsIn,shortStory,mergeRows,inviteFor,KIDK,adopting,kinOnly,hhPeople,adultKids,ITEMS,STAGES,OPEN_STAGES,DOCS,AGREEMENTS,OFFICE,ONCALL,esc,stageIndex,PRIVATE_FIELD,YN,
 /* the questions that go with a saved form: a family who sent an earlier version keeps seeing that version. staff=true ignores the status */
 forRow:(it,r,staff)=>{const d=r&&r.data;if(it.key==="questionnaire"&&d&&["submitted","approved","signing"].includes(r.status)&&!("hhReimburse" in d))return Object.assign({},it,{old:true,sections:it.sections.map(z=>Object.assign({},z,{f:z.f.filter(f=>!Q_NEW.test(f[0])).map(f=>Q_OLD[f[0]]?[f[0],Q_OLD[f[0]]].concat(f.slice(2)):f)})).filter(z=>z.f.length)});return it.sectionsV1&&d&&d.hcSmoke&&!d.hcSmokeAll&&(staff||["submitted","approved","signing"].includes(r.status))?Object.assign({},it,{sections:it.sectionsV1}):it},
 familyItems:A=>ITEMS.filter(i=>i.kind!=="lead"&&(!i.when||i.when(A))),
 required:A=>ITEMS.filter(i=>!i.when||i.when(A)),
 basisLabel:i=>i.basis==="rule"?"Required by Texas rule":i.basis==="law"?"Required by law":"Benevolent House requirement",
 stageName:s=>(STAGES.find(x=>x[0]===s)||[s,s])[1]};
})();