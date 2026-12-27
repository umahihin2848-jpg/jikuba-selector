/* Research-only MAH02 overlay. Node offline. P3-76 and P3-75 keep ownership of
   existing pre-race declarations and identity. No changes to official model. */
'use strict';
const crypto=require('node:crypto');
function create(Forward,Settlement){
 const schema='rsa-mah02-shadow-v1', models=['A','B','C'];
 const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x),'utf8').digest('hex');
 const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const fail=x=>{throw Error(x)};
 const assert=(x,m)=>{if(!x)fail(m)};
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 const time=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&Number.isFinite(Date.parse(x))?Date.parse(x):NaN;
 const tokyoDate=x=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x)).replace(/-/g,'');
 const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 const normalize=Settlement.normHorse;
 const avg=x=>x.reduce((a,b)=>a+b,0)/x.length;
 function roster(manifest){
   const f=manifest.forecast.input;
   assert(f.roster.confirmed===true,'confirmed roster required');
   const m=new Map(),names=new Set();
   for(const line of String(f.roster.text).split(/\r?\n/).filter(x=>x.trim())){
     const a=line.normalize('NFKC').match(/^\s*(\d{1,2})[\s,，、]+(.+?)\s*$/);
     assert(a,'invalid roster line'); const n=Number(a[1]),h=normalize(a[2]);
     assert(n>=1&&n<=18&&h&&!m.has(n)&&!names.has(h),'duplicate/invalid roster');
     m.set(n,h);names.add(h);
   }
   assert(m.size===Number(f.race.field)&&m.size>=12&&m.size<=18,'field count mismatch');
   return m;
 }
 function validateLock(lock){
   assert(lock&&lock.schema==='rsa-mah02-lock-v1'&&hex(lock.configSha256)&&hex(lock.baselineInputSpecSha256)&&hex(lock.scheduleSha256),'bad lock');
   assert(Number.isFinite(time(lock.lockedAt))&&Object.keys(lock.modelSha256||{}).sort().join(',')==='A,B,C'&&models.every(k=>hex(lock.modelSha256[k])),'missing model locks');
 }
 function validate(manifest,sidecar,lock){
   validateLock(lock);
   const v=Forward.validateManifest(manifest);assert(v.ok,v.error||'invalid manifest');
   assert(manifest.forecastSha256===hash(manifest.forecast),'P3-76 original hash mismatch');
   const p=sidecar?.payload;
   assert(sidecar?.schema===schema&&p&&hex(sidecar.payloadSha256)&&sidecar.payloadSha256===hash(p),'shadow hash mismatch');
   assert(p.researchOnly===true&&p.productionImpact===false&&p.raceKey===manifest.raceKey&&p.forecastSha256===manifest.forecastSha256,'wrong manifest/race binding');
   assert(p.lockSha256===hash(lock),'lock mismatch');
   const start=time(p.scheduledStartAt),capt=time(p.capturedAt),base=time(manifest.captureAtDevice);
   assert([start,capt,base].every(Number.isFinite)&&time(lock.lockedAt)<=base&&base<=capt&&capt<start,'timestamps not ordered strictly pre-start');
   assert(tokyoDate(start)===p.raceKey.slice(0,8),'wrong race day');
   assert(p.raceKey.slice(0,8)>='20270101','backfilled 2026 excluded from prospective protocol');
   assert(p.inputAsOf===p.capturedAt&&Array.isArray(p.sources)&&p.sources.length>0,'missing source/as-of');
   for(const s of p.sources)assert(hex(s.sha256)&&Number.isFinite(time(s.availableAt))&&time(s.availableAt)<=capt,'source after capture or missing hash');
   assert(Array.isArray(p.runners),'runners missing');
   const r=roster(manifest);assert(p.runners.length===r.size,'forecast field count mismatch');
   const seen=new Set();
   for(const h of p.runners){
     assert(Number.isInteger(h.no)&&r.get(h.no)===normalize(h.name)&&!seen.has(h.no),'forecast roster mismatch');
     seen.add(h.no);
     assert(typeof h.bReady==='boolean'&&typeof h.cReady==='boolean'&&(!h.cReady||h.bReady),'bad readiness');
     assert(Object.keys(h.models||{}).sort().join(',')==='A,B,C','exactly A/B/C required');
     for(const k of models){const x=h.models[k];assert(x&&finite(x.pTop3)&&x.pTop3>=0&&x.pTop3<=1&&finite(x.lciSeconds),'invalid numeric forecast');}
     const eq=(a,b)=>h.models[a].pTop3===h.models[b].pTop3&&h.models[a].lciSeconds===h.models[b].lciSeconds;
     assert(h.bReady?h.bFallback==='none':h.bFallback==='A'&&eq('B','A'),'B fallback inconsistent');
     assert(h.cReady?h.cFallback==='none':h.cFallback==='B'&&eq('C','B'),'C fallback inconsistent');
   }
   for(const k of models)assert(Math.abs(p.runners.reduce((s,h)=>s+h.models[k].pTop3,0)-3)<=.03,'probabilities not normalized to 3 places: '+k);
   return {p,r,v};
 }
 function makeSidecar(manifest,payload,lock){const s={schema,payload,payloadSha256:hash(payload)};validate(manifest,s,lock);return s}
 // No independent signature verification is implied by device time or hash.
 // External timestamp receipt/provenance is deliberately not auto-certified by this code.
 function scoreOne(manifest,sidecar,lock,results,teacher){
   const {p,r,v}=validate(manifest,sidecar,lock);
   const found=Settlement.identifyRace(manifest.forecast,results);
   assert(found.status==='matched'&&found.matched.key===p.raceKey,'result identity mismatch');
   const rr=found.matched;
   const grades={'3勝':'67',L:'115',OP:'131',G3:'163',G2:'179',G1:'195'};
   assert(grades[v.forecast.grade]===rr.gradeCode&&!['2','3'].includes(rr.course)&&rr.errors.length===0,'grade/course/error validation');
   assert(rr.field===r.size&&rr.horses.size===r.size,'results incomplete or scratch');
   assert(teacher?.raceKey===p.raceKey&&teacher.confirmed===true&&Array.isArray(teacher.runners)&&teacher.runners.length===r.size,'closing teacher missing/incomplete');
   const t=new Map(),ranks=new Set(),pops=new Set();
   for(const h of teacher.runners){
     const y=rr.horses.get(h.no);
     assert(y&&r.get(h.no)===normalize(h.name)&&normalize(y.name)===normalize(h.name)&&!t.has(h.no),'teacher roster mismatch');
     assert(Number.isInteger(y.rank)&&y.rank>=1&&y.rank<=r.size&&!ranks.has(y.rank)&&['','0','00'].includes(String(y.abnormal??'')),'abnormal/unranked/tied results held');
     assert(finite(h.last3f)&&h.last3f>=25&&h.last3f<=65,'invalid closing seconds');
     assert(Number.isInteger(h.finalPopularity)&&h.finalPopularity>=1&&h.finalPopularity<=r.size&&!pops.has(h.finalPopularity),'invalid popularity');
     ranks.add(y.rank);pops.add(h.finalPopularity);t.set(h.no,{...h,y:+(y.rank<=3)});
   }
   const z=[...t.values()].map(h=>h.last3f).sort((a,b)=>a-b),mid=Math.floor(z.length/2),median=z.length%2?z[mid]:(z[mid-1]+z[mid])/2;
   const holes=[...t.values()].filter(h=>h.y&&h.finalPopularity>=6).length;
   const s={raceKey:p.raceKey,day:p.raceKey.slice(0,8),n:r.size,holes,metrics:{},cal:{},fallback:{B:0,C:0}};
   for(const h of p.runners){s.fallback.B+=!h.bReady;s.fallback.C+=!h.cReady}
   for(const k of models){
     const preds=p.runners.map(h=>({no:h.no,...h.models[k],t:t.get(h.no)}));
     const picked=[...preds].sort((a,b)=>b.pTop3-a.pTop3||a.no-b.no).slice(0,5);
     s.metrics[k]={mae:avg(preds.map(h=>Math.abs(h.lciSeconds-(median-h.t.last3f)))),brier:avg(preds.map(h=>(h.pTop3-h.t.y)**2)),holes:picked.filter(h=>h.t.y&&h.t.finalPopularity>=6).length};
     s.cal[k]=Array.from({length:10},()=>({n:0,p:0,y:0}));
     for(const h of preds){const b=s.cal[k][Math.min(9,Math.floor(h.pTop3*10))];b.n++;b.p+=h.pTop3;b.y+=h.t.y}
   }
   return s;
 }
 function ece(rows,k){const b=Array.from({length:10},()=>({n:0,p:0,y:0}));for(const r of rows)r.cal[k].forEach((x,i)=>{for(const f of ['n','p','y'])b[i][f]+=x[f]});return b.reduce((a,x)=>a+Math.abs(x.p-x.y),0)/b.reduce((a,x)=>a+x.n,0)}
 function paired(rows,from,to,metric){
   const days=Object.values(Object.groupBy?Object.groupBy(rows,r=>r.day):rows.reduce((a,r)=>((a[r.day]??=[]).push(r),a),{}));
   let seed=20261227;const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
   const diff=r=>r.metrics[to][metric]-r.metrics[from][metric],d=days.map(g=>({sum:g.reduce((a,r)=>a+diff(r),0),n:g.length}));
   if(days.length<2)return{delta:avg(rows.map(diff)),ci95:null};
   const samples=[];for(let i=0;i<2000;i++){let sum=0,n=0;for(let j=0;j<d.length;j++){const x=d[Math.floor(rand()*d.length)];sum+=x.sum;n+=x.n}samples.push(sum/n)}
   samples.sort((a,b)=>a-b);return{delta:avg(rows.map(diff)),ci95:[samples[49],samples[1949]]}
 }
 function evaluateBatch(schedule,cases,lock,results,teachers){
   validateLock(lock);assert(Array.isArray(schedule)&&schedule.every(k=>/^\d{12}$/.test(k))&&new Set(schedule).size===schedule.length,'schedule must be unique');
   assert(hash(schedule)===lock.scheduleSha256,'schedule hash mismatch');
   const rows=[],held=[],groups=new Map();
   for(const c of cases){const k=c.manifest?.raceKey;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c)}
   for(const k of schedule){
     const g=groups.get(k)||[];if(g.length!==1){held.push({raceKey:k,reason:g.length?'duplicate case':'missing case'});continue}
     try{rows.push(scoreOne(g[0].manifest,g[0].sidecar,lock,results,teachers.get(k)))}catch(e){held.push({raceKey:k,reason:e.message})}
   }
   const report={researchOnly:true,productionImpact:false,independentlyVerifiedRaces:0,reviewRequired:true,adopt:false,schedule:schedule.length,scored:rows.length,held:held.length,unscheduledCases:cases.filter(c=>!schedule.includes(c.manifest?.raceKey)).length,coverage:schedule.length?rows.length/schedule.length:0,days:new Set(rows.map(r=>r.day)).size,heldReasons:held.reduce((a,x)=>(a[x.reason]=(a[x.reason]||0)+1,a),{}),metrics:null,comparisons:null};
   if(!rows.length)return report;
   const holes=rows.reduce((a,r)=>a+r.holes,0),n=rows.reduce((a,r)=>a+r.n,0);
   report.metrics=Object.fromEntries(models.map(k=>[k,{mae:avg(rows.map(r=>r.metrics[k].mae)),brier:avg(rows.map(r=>r.metrics[k].brier)),ece:ece(rows,k),holeRecall:holes?rows.reduce((a,r)=>a+r.metrics[k].holes,0)/holes:null}]));
   report.fallback={B:rows.reduce((a,r)=>a+r.fallback.B,0)/n,C:rows.reduce((a,r)=>a+r.fallback.C,0)/n};
   report.comparisons={};for(const [a,b] of [['A','B'],['B','C'],['A','C']]){
     const ma=paired(rows,a,b,'mae'),br=paired(rows,a,b,'brier'),m=report.metrics;
     const enough=rows.length>=200&&report.days>=20&&report.coverage>=.9;
     const criteria=enough&&ma.ci95?.[1]<0&&br.ci95?.[1]<0&&ma.delta<=-.01*m[a].mae&&br.delta<=-.01*m[a].brier&&m[b].ece<=m[a].ece+.01&&holes>0&&m[b].holeRecall>=m[a].holeRecall;
     report.comparisons[b+'-'+a]={mae:ma,brier:br,localNumericalGate:!!criteria,productionGate:false};
   }
   return report;
 }
 return {hash,validate,makeSidecar,scoreOne,evaluateBatch};
}
module.exports={create};
