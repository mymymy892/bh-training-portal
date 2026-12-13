// Uses the portal's own questions, checks and summary layout, so a file copy always matches the portal.
//   node forms.mjs questions ITEM.json             every question that can apply, with what the portal already knows
//   node forms.mjs ready ITEM.json ANSWERS.json     adds the portal's known facts, counts what is left; prints the answers to save
//   node forms.mjs html ITEM.json                   the summary for build.py, from item.doc (the finalized answers) when set, else item.data
// ITEM.json is the reply to "get".
import fs from 'fs';import vm from 'vm';import path from 'path';import{fileURLToPath}from'url';
const[,,cmd,itemF,ansF]=process.argv,J=JSON.parse(fs.readFileSync(itemF,'utf8')),w=J.item,here=path.dirname(fileURLToPath(import.meta.url));
let s=fs.readFileSync(path.join(here,'../../admin/paperwork.js'),'utf8').replace(/\}\)\(\);\s*$/,'globalThis.PW={QS,prefill,problems,docHtml,shown,load:(a,b,d)=>{PLS=a;FAM=b;ROWS=d}};})();');
const g={console,URLSearchParams,Intl,Date,setTimeout,location:{origin:''},SIGS:{},toast(){},document:{addEventListener(){},querySelector(){return null}},addEventListener(){}};g.window=g;g.globalThis=g;
g.esc=x=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
g.homesList=()=>[{home:w.home_label,standing:'Closed',initial:(J.caregivers.find(x=>x.initial_verified)||{}).initial_verified,people:J.caregivers}];
const R={eq:()=>R,select:()=>R,then:f=>f({data:J.records||[]})};g.BHC={client:()=>({from:()=>R})};
vm.createContext(g);vm.runInContext(s,g);const P=g.PW;P.load(J.placements_in_home,J.address?[{...J.address,home_label:w.home_label}]:[],(J.related||[]).map(x=>({...x,placement_id:w.placement_id})));
const list=()=>P.QS[w.kind](w).map(([h,q])=>({section:h,questions:q.filter(f=>f.t!=='file').map(f=>({key:f.k,type:f.t,question:f.q,hint:f.hint,options:f.o,columns:f.cols,explain_if:f.why,explain_key:f.why&&f.k+'_x',explain_question:f.whyq,required:!!f.req,min_chars:f.min,only_when:f.show&&f.show.toString()}))}));
if(cmd==='questions')console.log(JSON.stringify({known:await P.prefill(w),questions:list()},null,1));
else if(cmd==='html')process.stdout.write(P.docHtml({...w,provided_on:w.provided_on},w.doc||w.data,true)); // the finalized answers once the writer has handed them in
else if(cmd==='ready'){const a=JSON.parse(fs.readFileSync(ansF,'utf8')),keys=new Set(['kids','_from']),opt={};for(const x of list())for(const q of x.questions){keys.add(q.key);if(q.explain_key)keys.add(q.explain_key);opt[q.key]=q}
 const bad=[];for(const[k,v]of Object.entries(a)){if(!keys.has(k))bad.push('unknown key '+k);const q=opt[k];if(!q)continue;if(q.type==='sel'&&!q.options.includes(v))bad.push(k+': not one of the choices');if(q.type==='yn'&&!['Yes','No'].includes(v))bad.push(k+': Yes or No');if(q.type==='checks'&&(!Array.isArray(v)||v.some(x=>!q.options.includes(x))))bad.push(k+': not one of the choices');if(q.type==='table'&&(!Array.isArray(v)||v.some(r=>!Array.isArray(r)||r.length!==q.columns.length)))bad.push(k+': wrong columns');if(q.type==='date'&&!/^\d{4}-\d\d-\d\d$/.test(v))bad.push(k+': use YYYY-MM-DD');if(!(a._from||{})[k]&&k!=='kids')bad.push(k+': say where it came from in _from')}
 if(/[\u2013\u2014]/.test(JSON.stringify(a)))bad.push('long dash');if(bad.length){console.error(bad.join('\n'));process.exit(1)}
 const d=await P.prefill({...w,data:a});d._from=a._from||{};const left=P.problems(w,d);d._left=Object.keys(left).length;fs.writeFileSync(ansF.replace(/\.json$/,'')+'.ready.json',JSON.stringify(d));console.log('left for staff:',JSON.stringify(left,null,1))}
