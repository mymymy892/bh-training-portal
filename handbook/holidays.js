/* Benevolent House office days. The 12 holidays and the weekend rule come from the Employee Handbook (Effective December 2026).
   The office also closes at noon on December 23 and December 31, unless that date is a weekend or already a closed day.
   Changes for a single date come from office_days, which leadership edits on the Handbook and Days Off page.
   Shared by that page, the portal home and the Staff Dashboard. All dates are "YYYY-MM-DD" text, so time zones cannot shift a day. */
(function(){
const p2=n=>String(n).padStart(2,"0");
const iso=d=>d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate());
const parse=s=>{const p=String(s).slice(0,10).split("-").map(Number);return new Date(p[0],p[1]-1,p[2],12)};
const add=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const dow=s=>parse(s).getDay();const weekend=s=>dow(s)===0||dow(s)===6;
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const nth=(y,m,wd,n)=>{const f=new Date(y,m-1,1,12).getDay();return y+"-"+p2(m)+"-"+p2(1+((wd-f+7)%7)+(n-1)*7)};
const last=(y,m,wd)=>{const n=new Date(y,m,0,12);return y+"-"+p2(m)+"-"+p2(n.getDate()-((n.getDay()-wd+7)%7))};
function easter(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),q=h+l-7*m+114;return y+"-"+p2(Math.floor(q/31))+"-"+p2(q%31+1)}
/* the handbook's list for one year, on the calendar day itself */
function rules(y){const th=nth(y,11,4,4);return[
 [y+"-01-01","New Year's Day"],[nth(y,1,1,3),"Martin Luther King Jr. Day"],[nth(y,2,1,3),"Presidents' Day"],[add(easter(y),-2),"Good Friday"],
 [last(y,5,1),"Memorial Day"],[y+"-07-04","Independence Day"],[nth(y,9,1,1),"Labor Day"],[nth(y,10,1,2),"Columbus Day"],
 [th,"Thanksgiving Day"],[add(th,1),"Day after Thanksgiving"],[y+"-12-24","Christmas Eve"],[y+"-12-25","Christmas Day"]]}
/* Saturday holidays close the Friday before; Sunday holidays close the Monday after */
const observed=s=>dow(s)===6?add(s,-1):dow(s)===0?add(s,1):s;
/* every weekday the office is closed, or closes at noon (half), from a through b, in date order */
function closed(a,b,rows){const m={};
 for(let y=+a.slice(0,4)-1;y<=+b.slice(0,4)+1;y++)rules(y).forEach(([d,n])=>{const o=observed(d);if(m[o])m[o].name+=" and "+n+(o!==d?" (observed)":"");else m[o]={day:o,name:n+(o!==d?" (observed)":""),extra:false,observed:o!==d}});
 for(let y=+a.slice(0,4);y<=+b.slice(0,4);y++)if(y>=2026)["-12-23","-12-31"].forEach(t=>{const d=y+t;if(!weekend(d)&&!m[d])m[d]={day:d,name:"Closes at noon",half:true,extra:false}});
 (rows||[]).forEach(r=>{const d=String(r.day).slice(0,10);if(weekend(d))return;if(r.hours==="open")delete m[d];else m[d]={day:d,name:r.label,extra:true,half:r.hours==="half"}});
 return Object.values(m).filter(x=>x.day>=a&&x.day<=b).sort((x,y)=>x.day<y.day?-1:1)}
/* join closed days that touch (weekends in between count) into one break, with the day the office opens again */
function breaks(list){const out=[];list.forEach(x=>{const g=out[out.length-1];if(g&&g.back===x.day){g.days.push(x)}else out.push({days:[x]});
  const h=out[out.length-1];let b=add(x.day,1);while(weekend(b))b=add(b,1);h.back=b;h.first=h.days[0].day;h.last=x.day});return out}
/* rows is what leadership added; name a break by its best known day */
function title(g){const n=g.days.map(d=>d.name).join(" ");
 if(/Christmas/.test(n))return "Christmas";if(/Thanksgiving/.test(n))return "Thanksgiving";if(/New Year/.test(n))return "New Year's";return g.days[0].name}
const M=["January","February","March","April","May","June","July","August","September","October","November","December"],W=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const ord=n=>n+(n%100>10&&n%100<14?"th":["th","st","nd","rd"][n%10]||"th");
const long=s=>{const d=parse(s);return W[d.getDay()]+", "+M[d.getMonth()]+" "+ord(d.getDate())};
const short=s=>{const d=parse(s);return W[d.getDay()].slice(0,3)+", "+M[d.getMonth()].slice(0,3)+" "+d.getDate()};
/* "closes at noon Wednesday, December 23rd and is closed Thursday, December 24th to Friday, December 25th" */
function says(g,after){const R=[];g.days.filter(d=>!after||d.day>after).forEach(d=>{const r=R[R.length-1];let n=r&&add(r.b,1);while(n&&weekend(n))n=add(n,1);
  if(r&&!d.half&&!r.half&&n===d.day)r.b=d.day;else R.push({a:d.day,b:d.day,half:!!d.half})});
 const t=R.map(r=>r.half?"closes at noon "+long(r.a):"is closed "+long(r.a)+(r.b!==r.a?" to "+long(r.b):""));
 return t.length>1?t.slice(0,-1).join(", ")+" and "+t[t.length-1]:t[0]||""}
const noonPassed=()=>+new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",hour:"2-digit",hourCycle:"h23"}).format(new Date())>=12;
function status(rows,now){now=now||today();const L=breaks(closed(add(now,-14),add(now,400),rows));
 const cur=L.find(g=>g.first<=now&&g.back>now)||null;return{now,cur,next:L.find(g=>g.first>now)||null,upcoming:L.filter(g=>g.back>now)}}
/* one short line for the portal home and the dashboard: shown during a break and in the two weeks before one */
function line(rows,now){const s=status(rows,now);const g=s.cur||(s.next&&s.next.first<=add(s.now,14)?s.next:null);if(!g)return "";
 const t=g.days.find(d=>d.day===s.now);
 if(s.cur&&t&&t.half){const r=says(g,s.now);return `The office ${noonPassed()?"closed":"closes"} at noon today.${r?` It ${r}.`:""} It opens again ${long(g.back)}.`}
 return s.cur?`The office is closed today. It opens again ${long(g.back)}.`:`The office ${says(g)}. It opens again ${long(g.back)}.`}
async function load(client){const{data,error}=await client.from("office_days").select("day,hours,label").order("day");if(error)throw error;return data||[]}
/* fill a placeholder on another page with that line and a link here; stays empty when nothing is near or it cannot load */
let cache=null;
async function show(client,id,href){try{cache=cache||load(client);const t=line(await cache),el=document.getElementById(id);if(!el||!t)return;
 el.innerHTML="";const p=document.createElement("p");p.style.cssText="margin:0 0 14px;padding:11px 16px;background:#F1E8DD;border-radius:10px";p.textContent=t+" ";const a=document.createElement("a");a.href=href;a.textContent="Days off and handbook";p.appendChild(a);el.appendChild(p)}catch(e){cache=null}}
window.HOL={show,iso,parse,add,weekend,today,closed,breaks,title,long,short,says,noonPassed,status,line,load,months:M,rules,observed};
})();
