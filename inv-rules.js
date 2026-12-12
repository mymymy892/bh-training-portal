/* Benevolent House: belongings inventory schedule. Shared by the family page and the Staff Dashboard.
   Rule: DFPS 24-Hour Residential Child Care Requirements, Section 4620 Clothing and Personal Items: inventory at admission,
   updated quarterly and at discharge, signed and dated by the Child (if able) and the provider, sent with the CPS
   Caseworker at discharge. Verified Kinship Homes: admission and discharge only (January 2026).
   Quarters are the same as TST-FC (Ms. Orr, December 11, 2026): due by the last day of January, April, July and October.
   Period keys stay YYYY-Qn, where Qn is the quarter ending in that year: Q1 November to January, Q2 February to April, Q3 May to July, Q4 August to October. */
(function(){
 const D=s=>{if(!s)return null;const d=new Date(String(s).slice(0,10)+"T12:00:00");return isNaN(d)?null:d};
 const add=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
 const qOf=d=>Math.floor(((d.getMonth()+2)%12)/3)+1,qYear=d=>d.getFullYear()+(d.getMonth()>=10?1:0);
 const qEnd=(y,q)=>new Date(y,(q-1)*3+1,0,12),qStart=(y,q)=>new Date(y,(q-1)*3-2,1,12);
 const eod=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate(),23,59,59);
 /* Portal tracking: admission and discharge inventories for placements and discharges from December 1, 2026; quarterly updates
    starting with the quarter ending January 31, 2027. Earlier inventories were kept on paper. */
 window.INV_START=new Date(2027,0,1,12);window.INV_ADM_START=new Date(2026,11,1,12);
 window.INV_KIND_LABEL={admission:"Admission inventory",quarterly:"Quarterly update",discharge:"Discharge inventory"};
 window.INV_QLABEL=per=>{const m=/^(\d{4})-Q([1-4])$/.exec(per||"");if(!m)return per||"";const y=+m[1];return +m[2]===1?"November "+(y-1)+" to January "+y:["","February to April","May to July","August to October"][+m[2]-1]+" "+y};
 /* Returns the inventories this placement needs up to today, oldest first:
    [{kind, period, label, due, done (inventory or null), state: done|late|open}] */
 window.INV_SCHEDULE=function(p,invs,today,opts){
  opts=opts||{};
  today=today||new Date();
  const placed=D(p.placement_date);if(!placed)return[];
  const have=(k,per)=>(invs||[]).find(i=>i.kind===k&&(i.period||"")===(per||""))||null;
  const out=[];const push=(kind,period,due,label)=>{const d=have(kind,period);
   out.push({kind,period,due,label,done:d,state:d?"done":(due&&eod(due)<today?"late":"open")})};
  const byVisit=p.seven_day_at?new Date(p.seven_day_at):add(placed,7);
  push("admission","",byVisit,"Admission inventory");
  const adm=out[0];if(!adm.done&&(opts.admissionDone||placed<window.INV_ADM_START)){adm.state="onfile";adm.onfile=opts.admissionDone?"done":"before"}
  const end=D(p.discharge_date)||today;
  if(!p.kinship_home){
   let y=qYear(placed),q=qOf(placed);
   for(let k=0;k<60;k++){q++;if(q>4){q=1;y++}
    const qs=qStart(y,q);if(qs>end||(p.discharge_date&&qEnd(y,q)>=end))break;
    if(qEnd(y,q)<window.INV_START)continue;
    push("quarterly",y+"-Q"+q,qEnd(y,q),"Quarterly update, "+window.INV_QLABEL(y+"-Q"+q))}
  }
  if(p.discharge_date){push("discharge","",D(p.discharge_date),"Discharge inventory");const dx=out[out.length-1];if(!dx.done&&D(p.discharge_date)<window.INV_ADM_START){dx.state="onfile";dx.onfile="before"}}
  return out};
 window.INV_ITEM_KINDS=["Clothing","Shoes","Personal item","Toy or game","Electronics","Medical item","Keepsake","Money or gift card","Document","Other"];
 window.INV_CONDITIONS=["New","Good","Fair","Worn"];
})();
