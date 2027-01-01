/* Benevolent House: questionnaires sent by private link (references, household members, adult children outside the home).
   Fields use the same shape as ap-items.js: [key, label, type, required, options, {show, help}] */
(function(){
const YN=["Yes","No"];
const RATE=["Excellent","Good","Fair","Poor"];
function who(c){return c&&c.who?c.who:"the applicants"}

/* Dec 31, 2026 (Ms. Orr): one written questionnaire for everyone in the home and for children under 18 who live somewhere else. A parent may help a
   younger child and answers for a baby or toddler. Earlier answers keep their keys: hmYoung decides which questions show. */
const BABY="A baby or toddler under 3 (a parent answers)",KID="A child 10 or younger (a parent may help)",BIG="Someone 11 or older";
function kid(at){const away=at==="away",any="hmYoung="+KID+"|"+BIG,S=x=>({show:"hmYoung="+x}),H=(x,h)=>({show:"hmYoung="+x,help:h});
 return{title:away?"Questionnaire for a child who lives elsewhere":"Household member questionnaire",time:"about 10 minutes",sign:false,
 intro:c=>`<p>${c.esc(who(c))} ${c.two?"have":"has"} applied with Benevolent House to become ${c.care}. ${away?"Each of their children who lives somewhere else":"Everyone who lives in the home"} has a written questionnaire as part of the home study, at any age.</p><p>There are no right or wrong answers. A parent or another adult may help a younger child, and answers for a baby or toddler. After we read the answers, we follow up with a phone call.</p><p><b>If you are answering on your own, your answers are private.</b> Only Benevolent House staff see them.</p>`,
 sections:c=>[
  {t:"About you",f:[["hmYoung","Who is this questionnaire about?","radio",1,[BABY,KID,BIG]],["hmName","Full name","text",1],["hmDob","Date of birth","date",1],["hmRelation","Relationship to the applicants","text",1],
   ["hmPlace","Name of the school, child care or job","text",1,null,{help:"If there is not one, write None."}],["hmSchool","Grade in school, or job title","text",1,null,{help:"If neither fits, write None."}]].concat(away?[["hmLivesWith","Who do you live with?","text",1],["hmPhone","Best phone number for our follow-up call","tel",1,null,{help:"For a child, give the number of the adult they live with."}]]:[["hmPhone","Best phone number for our follow-up call","tel",1,null,{help:"For a child, a parent's number is fine."}]],[
   ["hmLooks","If someone were meeting you for the first time, what would they see?","textarea",1,null,{help:"Height, hair and eye color, what you like to wear, and anything else people notice. A parent can answer this for a younger child."}],
   ["hmSelf","What are you like as a person?","textarea",1,null,{help:"What makes you laugh? What are you good at? What would your best friend say about you? For a baby or toddler, a parent describes their personality."}],
   ["hmInterests","Hobbies, interests and favorite things","textarea",1]])},
  {t:"School and health",f:[
   ["hmSchoolHow","How is school, child care or work going?","textarea",1,null,H(any,"What do you like? What is hard? Do you get any extra help, such as tutoring, special education or a 504 plan?")],
   ["hmHealth","Tell us about your health, including physical, mental and emotional health","textarea",1,null,H(BIG,"List any condition, medicine, counseling or allergies, and how it affects your day. If there is nothing to share, say you are healthy and take no medicine.")],
   ["hmKidHealth","Do you have any health problems or allergies, or take any medicine?","textarea",1,null,H(KID,"A parent can answer this. Include counseling, glasses or anything a doctor is watching.")],
   ["hmBabyHealth","How is this child's health and development?","textarea",1,null,H(BABY,"Include any condition, medicine, allergies or therapy, and how they are growing and learning.")],
   ["hmBabyDay","What is a normal day like for this child?","textarea",1,null,H(BABY,"Sleep, meals, play, and who takes care of them.")]]},
  {t:"Your family",f:[
   ["hmFeel",away?"How do you feel about them fostering or adopting a child?":"How do you feel about the decision to foster or adopt? Are you supportive of children joining your home?","textarea",1,null,S(BIG)],
   ["hmClose","How would you describe your relationship with the people who are applying?","textarea",1,null,H(BIG,"What do you do together? What do you talk about? What happens when you disagree?")],
   ["hmRules",away?"How are rules and discipline handled when you are with them? What happens when someone breaks a rule?":"How are rules and discipline handled in your home? What happens when someone breaks a rule?","textarea",1,null,S(BIG)],
   ["hmRole",away?"What is your role in the family? What would you do with a foster or adopted child when you visit?":"What is your role in the home? How will you help with children who join it?","textarea",1,null,H(BIG,away?"How often do you visit, and how do you stay in touch? Are you a big brother or sister?":"Chores, cooking, driving, babysitting, or being a big brother or sister.")]]
   .concat(away?[]:[["hmSafety","Do you know the safety rules for storing medications, cleaning supplies and other hazards?","radio",1,YN,S(BIG)]],[
   ["hmDiscipline","What would you do if a child "+(away?"there":"in your home")+" was upset or having a hard time?","textarea",1,null,S(BIG)],
   ["hmKidFeel",away?"How do you feel about a new child living at their house?":"How do you feel about new children coming to live at your house?","textarea",1,null,S(KID)],
   ["hmKidParents",away?"What are they good at when they take care of you?":"What are the grown-ups at your house good at when they take care of kids?","textarea",1,null,S(KID)],
   ["hmKidFun",away?"What do you like to do when you are together? How often do you see them?":"What do you like to do with the grown-ups at your house?","textarea",1,null,S(KID)],
   ["hmKidShare",away?"How could you help a new child feel welcome?":"How do you help at home? How could you help a new child, or share your toys and space?","textarea",1,null,S(KID)],
   ["hmKidRules",away?"What are the rules at their house? What happens if someone breaks one?":"What are the rules at your house? What happens if someone breaks one?","textarea",1,null,S(KID)],
   ["hmKidWorry","Do you have any questions or worries about foster care or adoption?","textarea",1,null,S(KID)],
   ["hmBabyAdjust",away?"How does this child do on visits, and how might they adjust to another child there?":"How might this child adjust to another child joining the home, and how will you help?","textarea",1,null,S(BABY)],
   ["hmMore","Anything else you would like Benevolent House to know?","textarea",0]])}],
 attest:"The answers above are true to the best of my knowledge."}}

const Q={
 reference:{title:"Reference",time:"about 10 to 15 minutes",sign:true,
  intro:c=>`<p>${c.esc(who(c))} ${c.two?"have":"has"} applied with Benevolent House to become ${c.care}, and listed you as a reference. Your honest answers help us get to know them and are an important part of their home study.</p><p><b>Your answers are confidential.</b> The applicants do not see them. Only Benevolent House staff do.</p>`,
  sections:c=>[
   {t:"About you",f:[["refName","Your full name","text",1],["refPhone","Your phone number","tel",1],["refCity","Your city and state","text",1],
    ["refRelType","How do you know them?","select",1,["Family member","Friend","Neighbor","Coworker or supervisor","Faith community","Other"]],
    ["refHowKnow","Tell us a little about how you know them","textarea",1,null,{help:"For example: my sister, a coworker at the same company for 6 years, a neighbor for 10 years, or a member of the same church."}],
    ["refYears","How long have you known them?","text",1],
    ["refContact","How often are you in contact?","select",1,["Daily","Weekly","A few times a month","Monthly","A few times a year","Rarely"]],
    ["refSettings","Where do you usually spend time together?","checks",1,["Their home","My home","Work","Church or faith community","Social events","Community activities","By phone or online","Other"]]]},
   {t:"Character",f:[["refPersonality","How would you rate their overall character?","radio",1,RATE],
    ["refQualities","Which qualities describe them? Choose all that apply.","checks",1,["Patient","Kind","Dependable","Honest","Flexible","Calm under pressure","A good listener","Good sense of humor","Organized","Respectful of others"]],
    ["refDescribe","In your own words, describe their personality","textarea",1],
    ["refStress","How do they handle stress, frustration or disagreements?","textarea",1,null,{help:"An example helps, if you can think of one."}],
    ["refDecision","How do you feel about their decision to care for children?","radio",1,["Very supportive","Supportive","Unsure","I have concerns"]],
    ["refDecisionWhy","Please share your thoughts or concerns","textarea",1,null,{show:"refDecision=Unsure|I have concerns"}]]},
   {t:"With children",f:[["refSeenKids","Have you seen them with children?","radio",1,YN],
    ["refKidsHow","Describe how they are with children","textarea",1,null,{show:"refSeenKids=Yes"}],
    ["refNurture","How would you rate their ability to nurture a child?","radio",1,RATE.concat(["Not sure"]),{show:"refSeenKids=Yes"}],
    ["refDiscipline","What ways of guiding behavior have you seen them use? Choose all that apply.","checks",1,["Talking it through","Praise and encouragement","Redirection","Time-out or time-in","Loss of privileges","Yelling","Spanking or other physical discipline","I have not seen this"],{show:"refSeenKids=Yes"}]]},
   {t:"Home and stability",f:[["refVisited","Have you visited their home?","radio",1,YN],
    ["refHome","How would you describe their home? Choose all that apply.","checks",1,["Clean","Safe","Welcoming","Organized","Cluttered","Unsafe"],{show:"refVisited=Yes"}],
    ["refStability","Do you have any concerns in these areas? Choose all that apply.","checks",1,["No concerns","Finances","Health","Relationships","Alcohol or drug use","Anger or temper","Mental health","Housing","Other"]],
    ["refStabilityWhy","Please explain what you know, and how they have handled it","textarea",1,null,{show:"refStability~Finances|Health|Relationships|Alcohol or drug use|Anger or temper|Mental health|Housing|Other"}]]},
   {t:"Your recommendation",f:[["refRecommend","Would you recommend them to care for children?","radio",1,["Yes, without reservation","Yes, with some reservations","No"]],
    ["refRecommendWhy","Please explain your reservations","textarea",1,null,{show:"refRecommend=Yes, with some reservations|No"}],
    ["refAges","Which ages do you think they would be best with? Choose all that apply.","checks",1,["Babies and toddlers","Preschool, 3 to 5","School age, 6 to 12","Teens, 13 to 17","Young adults, 18 to 21","Not sure"]],
    ["refMore","Anything else you would like us to know?","textarea",0]]}],
  attest:"I certify that the information I have given is true and accurate to the best of my knowledge. I understand it is confidential and used only to evaluate the applicants for foster care or adoption."},

 adult_child:{title:"Adult child questionnaire",time:"about 15 minutes",sign:true,
  intro:c=>`<p>${c.esc(who(c))} ${c.two?"have":"has"} applied with Benevolent House to become ${c.care}. Texas asks us to hear from adult children who live outside the home as part of every home study.</p><p><b>Your answers are confidential.</b> The applicants do not see them. Only Benevolent House staff do.</p>`,
  sections:c=>[
   {t:"About you",f:[["acName","Your full name","text",1],["acPhone","Your phone number","tel",1],["acStreet","Your street address","text",1],["acCity","Your city, state and ZIP","text",1],["acEmail","Your email","text",0],
    ["acWork","Are you in school or working? Tell us where, and your grade, major or job","text",1],
    ["acRelation","Your relationship to them","text",1,null,{help:"For example: son, daughter, stepdaughter."}],
    ["acClose","How would you describe your relationship with them today?","radio",1,["Very close","Close","Somewhat distant","Distant or strained"]],
    ["acContact","How often are you in contact?","select",1,["Daily","Weekly","A few times a month","Monthly","A few times a year","Rarely"]]]},
   {t:"Character",f:[["acCharacter","Describe their character and temperament","textarea",1,null,{help:"Share a story or an example that shows what they are like."}],["acStrengths","What are their strongest qualities?","textarea",1],
    ["acStress","How do they handle stress, frustration or disagreements?","textarea",1],
    ["acAnger","Have you seen them have trouble managing anger, or act aggressively?","radio",1,YN],["acAngerWhy","Please describe","textarea",1,null,{show:"acAnger=Yes"}]]},
   {t:"Parenting",f:[["acParenting","Describe how they raised you and any brothers or sisters","textarea",1,null,{help:"What was a normal day like? What is a favorite memory? What was hard?"}],
    ["acDiscipline","How did they guide behavior and discipline?","textarea",1],
    ["acPhysical","Did they use spanking or other physical discipline?","radio",1,YN],["acPhysicalWhy","Please describe","textarea",1,null,{show:"acPhysical=Yes"}],
    ["acNeeds","Can they meet a child's physical, emotional, educational and developmental needs?","radio",1,["Yes","No","Not sure"]],["acNeedsWhy","Please explain","textarea",1]]},
   {t:"Home and relationships",f:[["acHome","Describe their home","textarea",1],
    ["acCouple","If they are married or in a relationship, how would you describe that relationship?","textarea",0],
    ["acConflict","Have you known of family violence, verbal abuse or ongoing conflict in their home?","radio",1,YN],["acConflictWhy","Please describe","textarea",1,null,{show:"acConflict=Yes"}],
    ["acFamily","How do they get along with other family members?","textarea",1]]},
   {t:"Health and well-being",f:[["acAlcohol","Do they drink alcohol?","radio",1,["Never","Occasionally","Regularly","Not sure"]],["acAlcoholWhy","How often and how much?","textarea",1,null,{show:"acAlcohol=Occasionally|Regularly"}],
    ["acDrugs","Do they use illegal drugs or misuse prescriptions?","radio",1,["Yes","No","Not sure"]],["acDrugsWhy","Please describe","textarea",1,null,{show:"acDrugs=Yes|Not sure"}],
    ["acSubConcern","Have you ever been concerned about their alcohol or drug use?","radio",1,YN],["acSubConcernWhy","Please describe","textarea",1,null,{show:"acSubConcern=Yes"}],
    ["acHealth","Do they have any physical or mental health concerns that could affect caring for a child?","radio",1,["Yes","No","Not sure"]],["acHealthWhy","Please describe","textarea",1,null,{show:"acHealth=Yes|Not sure"}]]},
   {t:"Background",intro:"These questions are a required part of every home study.",f:[
    ["acPolice","To your knowledge, have they ever been arrested, charged or convicted of a crime?","radio",1,["Yes","No","Not sure"]],["acPoliceWhy","Please describe","textarea",1,null,{show:"acPolice=Yes|Not sure"}],
    ["acCps","To your knowledge, have they ever been part of a Child Protective Services investigation?","radio",1,["Yes","No","Not sure"]],["acCpsWhy","Please describe","textarea",1,null,{show:"acCps=Yes|Not sure"}],
    ["acMoney","How would you describe how they handle money?","radio",1,["Very responsible","Responsible","Some concerns","Serious concerns"]],["acMoneyWhy","Please describe","textarea",1,null,{show:"acMoney=Some concerns|Serious concerns"}]]},
   {t:"Your recommendation",f:[["acFeel","How do you feel about children joining their home?","textarea",1],
    ["acRole","What part will you play in the life of a child who joins them?","textarea",1,null,{help:"Visits, holidays, babysitting, phone calls, or being a big brother or sister."}],
    ["acOwnHealth","Is there anything about your own health you would like us to know?","textarea",0],
    ["acTrust","Would you trust them to care for your own children?","radio",1,["Yes","No","Not sure","I do not have children"]],
    ["acRecommend","Do you recommend them to care for children?","radio",1,["Yes, without reservation","Yes, with some reservations","No"]],
    ["acRecommendWhy","Please explain","textarea",1],["acMore","Anything else you would like us to know?","textarea",0]]}],
  attest:"I certify that the information I have given is true and accurate to the best of my knowledge. I understand it is confidential and used only for the home study."},

 household:kid("home"),
 minor_child:kid("away")
};
window.APQ=Q;
})();
