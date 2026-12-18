/* Benevolent House time off rules, from the Employee Handbook (Effective December 2026).
   Shared by the staff Time Off page and the Staff Dashboard. Everything is figured from the official start date.
   - Vacation (full-time): first year 40 hours, usable after 90 days; years 2 through 5, 80 hours; after 5 years, 120 hours.
     Earned monthly over the calendar year, beginning with the first full month of employment. No carryover.
   - Sick leave (full-time): 40 hours each calendar year beginning January 1, prorated in the first calendar year.
   - Bereavement: up to 3 days per death of an immediate family member. Jury duty: paid up to 10 days a year.
   - Part-time employees do not earn paid vacation or sick leave. */
(function(){
const DAY=8;
const KINDS={vacation:"Vacation",sick:"Sick leave",bereavement:"Bereavement",jury:"Jury duty",unpaid:"Unpaid time off"};
const iso=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const parse=s=>{const p=String(s).slice(0,10).split("-").map(Number);return new Date(p[0],p[1]-1,p[2])};
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const long=d=>d.toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"});
const r1=n=>Math.round(n*10)/10;
function fullYears(start,at){let y=at.getFullYear()-start.getFullYear();const a=new Date(at.getFullYear(),start.getMonth(),start.getDate());if(at<a)y--;return Math.max(0,y)}
function annualFor(ys){return ys<1?40:ys<5?80:120}
/* first full month: the month that starts on or after the start date */
function firstFullMonth(start){return start.getDate()===1?new Date(start.getFullYear(),start.getMonth(),1):new Date(start.getFullYear(),start.getMonth()+1,1)}
/* weekdays between two dates, inclusive, times 8 hours */
function weekdayHours(a,b){let n=0;for(let d=parse(a);d<=parse(b);d=addDays(d,1)){const w=d.getDay();if(w>0&&w<6)n++}return n*DAY}

function balances(emp,rows,today){
 today=today||new Date();today=new Date(today.getFullYear(),today.getMonth(),today.getDate());
 const out={ready:false,notes:[]};
 if(!emp||!emp.start_date){out.notes.push("Your start date has not been entered yet, so your time off cannot be figured. Benevolent House will add it.");return out}
 const start=parse(emp.start_date);out.start=start;out.ready=true;out.fullTime=emp.full_time!==false;
 const Y=today.getFullYear(),y0=new Date(Y,0,1),y1=new Date(Y,11,31);
 const inYear=r=>r.status!=="denied"&&r.status!=="cancelled"&&parse(r.first_day)>=y0&&parse(r.first_day)<=y1;
 const sum=(k,st)=>r1((rows||[]).filter(r=>r.kind===k&&inYear(r)&&(!st||st.includes(r.status))).reduce((n,r)=>n+Number(r.hours||0),0));
 out.used={};Object.keys(KINDS).forEach(k=>out.used[k]={approved:sum(k,["approved"]),pending:sum(k,["pending"])});
 out.year=Y;out.serviceYears=fullYears(start,today);
 if(!out.fullTime){out.notes.push("Paid vacation and sick leave are for full-time employees. You may still request unpaid time off.");return out}
 /* vacation earned so far this year: one twelfth of the yearly amount at the start of each month worked */
 const ffm=firstFullMonth(start);let earned=0,yearTotal=0;
 for(let m=0;m<12;m++){const ms=new Date(Y,m,1);if(ms<ffm)continue;const amt=annualFor(fullYears(start,ms))/12;yearTotal+=amt;if(ms<=today)earned+=amt}
 out.vacation={annual:annualFor(out.serviceYears),earned:r1(earned),yearTotal:r1(yearTotal)};
 const usable=addDays(start,90);out.vacation.usableFrom=usable;
 const taken=out.used.vacation.approved+out.used.vacation.pending;
 out.vacation.available=today<usable?0:Math.max(0,r1(earned-taken));
 if(today<usable)out.notes.push("Vacation can be used starting "+long(usable)+" (after your first 90 days).");
 else if(today<ffm)out.notes.push("Vacation starts adding up on "+long(ffm)+", your first full month.");
 const nextAnn=[1,5].map(n=>new Date(start.getFullYear()+n,start.getMonth(),start.getDate())).find(d=>d>today);
 if(nextAnn)out.notes.push("On "+long(nextAnn)+" your vacation goes up to "+annualFor(fullYears(start,nextAnn))+" hours a year.");
 /* sick leave: 40 hours a calendar year, prorated by month in the first calendar year */
 let sick=40;if(start>y0){sick=start.getFullYear()===Y?Math.round(40*(12-start.getMonth())/12):0}
 out.sick={yearly:sick,available:Math.max(0,r1(sick-out.used.sick.approved-out.used.sick.pending))};
 out.jury={yearly:80,available:Math.max(0,r1(80-out.used.jury.approved-out.used.jury.pending))};
 return out}

window.TO={KINDS,DAY,balances,weekdayHours,iso,parse,long,r1};
})();
