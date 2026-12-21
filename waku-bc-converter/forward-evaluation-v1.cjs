/* Offline prospective evaluation, read-only. No training or bet selection. */
"use strict";
const req=(v,m)=>{if(!v)throw Error(m)},finite=Number.isFinite,mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null,norm=v=>String(v??"").normalize("NFKC").trim();
function market(horses){const w=horses.map(h=>1/h.odds),sum=w.reduce((s,v)=>s+v,0),p=w.map(x=>x/sum),top3=p.map(()=>0);for(let i=0;i<p.length;i++)for(let j=0;j<p.length;j++)if(j!==i)for(let k=0;k<p.length;k++)if(k!==i&&k!==j){const q=p[i]*p[j]/(1-p[i])*p[k]/(1-p[i]-p[j]);top3[i]+=q;top3[j]+=q;top3[k]+=q;}req(top3.every(x=>finite(x)&&x>=0&&x<=1+1e-10)&&Math.abs(top3.reduce((s,x)=>s+x,0)-3)<1e-8,"market probability");return top3;}
function auc(score,y){let win=0,n=0;for(let i=0;i<y.length;i++)if(y[i])for(let j=0;j<y.length;j++)if(!y[j]){win+=score[i]>score[j]?1:score[i]===score[j]?.5:0;n++;}return win/n;}
function loss(p,y){p=Math.min(1-1e-12,Math.max(1e-12,p));return -(y*Math.log(p)+(1-y)*Math.log1p(-p));}

// Replay the existing browser cores in an isolated, DOM-free root.
// No coefficient copies, no new fit. Never repair an inconsistent record.
function loadReplay(read){
 const root={};
 for(const file of ["axis8-primary-v1.js","hidb-nongraded-research-v1.js","annual-scope-2027-v1.js"])new Function("window",read(file))(root);
 req(root.RSAAxis8Core?.V==="axis8-primary-20261125-v1"&&root.RSAHIDBNonGradedV1?.V==="hidb-axis8-v1-nongraded-research-20261130"&&typeof root.RSAAnnualScope2027?.check==="function","unsupported replay core");
 return root;
}
function defaultReplay(){const fs=require("node:fs"),path=require("node:path");return loadReplay(file=>fs.readFileSync(path.join(__dirname,file),"utf8"));}
const venues={"01":"札幌","02":"函館","03":"福島","04":"新潟","05":"東京","06":"中山","07":"中京","08":"京都","09":"阪神","10":"小倉"};
function verifyRecord(x,graded,replay){
 const r=x.race,id=r.race_id,h=x.horses;
 req(typeof id==="string"&&venues[id.slice(8,10)]===r.venue&&Number(id.slice(-2))>=1&&Number(id.slice(-2))<=12,"race ID/venue/R mismatch");
 req(typeof r.name==="string"&&norm(r.name)&&Number.isInteger(r.distance)&&r.distance>(graded?0:600),"race metadata invalid");
 const a=Date.parse(x.captured_at),b=Date.parse(x.scheduled_at);
 req(typeof x.captured_at==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x.captured_at)&&new Date(a).toISOString()===x.captured_at&&typeof x.scheduled_at==="string"&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:00\+09:00$/.test(x.scheduled_at)&&new Date(b+9*3600000).toISOString().slice(0,19)===x.scheduled_at.slice(0,19)&&new Date(a+9*3600000).toISOString().slice(0,10)===r.date,"not same-day JST pre-race capture");
 req(x.id===(graded?"hidb-":"hidb-ng-")+id+"-"+x.captured_at&&Number.isInteger(x.generation)&&x.generation>0&&x.runtime?.number_mapping_confirmed===true,"capture metadata invalid");
 // Formal 2027 scope as of 2026-12-10; distance expansion is research only.
 if(graded){
  req(replay.RSAAnnualScope2027.check(r.date,r.name,r.grade).ok===true,"annual scope mismatch");
  req(!(["ダ","ダート"].includes(r.surface)&&r.distance>=1800),"formal distance scope mismatch");
  req(x.runtime.bridge==="hidb-forward-bridge-v1.0"&&x.runtime.axis8===x.version&&x.runtime.annual_scope==="2027-fixed","graded runtime mismatch");
 }else req(x.runtime.scope==="nongraded-research"&&x.runtime.ability==="v1","research runtime mismatch");
 const key=graded?"c_rank":"v1_rank",scoreKey=graded?"c_score":"v1_score";
 req(h.every(v=>typeof v.name==="string"&&finite(v[scoreKey])&&finite(v.m3_score)),"missing saved score");
 const core=graded?replay.RSAAxis8Core:replay.RSAHIDBNonGradedV1;
 const computed=core.compute({grade:r.grade,field:r.field_size,surface:r.surface,name:r.name,ability:{ready:true,activeModel:graded?"C":"v1",rows:h.map(v=>({no:v.no,name:v.name,abilityRank:v[key]}))},finish:{ready:true,rows:h.map(v=>({no:v.no,name:v.name,finishRank:v.m3_rank}))},odds:h.map(v=>v.no+" "+v.odds).join("\n")});
 req(computed?.ready&&computed.version===x.version&&Number(computed.axis?.no)===x.axis&&computed.structure===x.structure&&computed.tier===x.tier&&computed.status===x.status&&x.calibrated.every((p,i)=>Math.abs(p-computed.calibrated[i])<=1e-10),"frozen axis replay mismatch");
}

function evaluate(predictions,results,replay=defaultReplay()){
 const schema=predictions?.schema,graded=schema==="hidb-forward-v1",ng=schema==="hidb-nongraded-forward-v1";req(graded||ng,"unsupported prediction schema");req(Array.isArray(predictions.records)&&Array.isArray(results),"records/results arrays required");
 const resultMap=new Map(),seen=new Set(),rows=[],pending=[];for(const r of results){req(/^\d{16}$/.test(r?.race_id)&&!resultMap.has(r.race_id),"duplicate/invalid result ID");resultMap.set(r.race_id,r);}
 for(const x of predictions.records){
  req(x&&typeof x==="object","prediction invalid");const r=x.race,id=r?.race_id,n=r?.field_size,h=x.horses;req(x.schema===schema&&x.kind==="prediction"&&x.version===(graded?"axis8-primary-20261125-v1":"hidb-axis8-v1-nongraded-research-20261130"),"wrong model version");req(/^\d{16}$/.test(id)&&!seen.has(id)&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&id.slice(0,8)===r.date.replace(/-/g,"")&&(!graded||r.date.startsWith("2027-")),"invalid/duplicate race ID");seen.add(id);
  const a=Date.parse(x.captured_at),b=Date.parse(x.scheduled_at);req(finite(a)&&finite(b)&&a<b&&x.scheduled_at.startsWith(r.date+"T")&&x.schedule_checked===true&&x.roster_checked===true,"not a valid pre-race record");
  req((graded?["G1","G2","G3"]:["OP","L","3勝"]).includes(r.grade)&&["芝","ダート","ダ"].includes(r.surface)&&Number.isInteger(n)&&n>=12&&n<=18&&Array.isArray(h)&&h.length===n&&h.every((v,i)=>v.no===i+1&&norm(v.name)&&finite(v.odds)&&v.odds>=1)&&new Set(h.map(v=>norm(v.name))).size===n,"roster invalid");
  const key=graded?"c_rank":"v1_rank";for(const k of [key,"m3_rank"])req(h.map(v=>v[k]).sort((a,b)=>a-b).every((v,i)=>v===i+1),"rank invalid");
  req(Number.isInteger(x.axis)&&x.axis>=1&&x.axis<=n&&["S","A","B","C"].includes(x.tier)&&x.status===(x.tier==="C"?"skip":"candidate")&&Array.isArray(x.calibrated)&&x.calibrated.length===3&&x.calibrated.every((v,i)=>finite(v)&&v>=0&&v<=1&&(!i||v>=x.calibrated[i-1])),"axis invalid");
  verifyRecord(x,graded,replay);
  const o=resultMap.get(id);if(!o){pending.push(id);continue;}
  req(o.verified===true&&typeof o.source==="string"&&o.source.trim()&&o.no_dead_heat===true&&o.no_scratches===true,"result verification/dead heat/scratch unresolved");
  req(Array.isArray(o.roster)&&o.roster.length===n&&h.every(v=>o.roster.some(z=>z.no===v.no&&norm(z.name)===norm(v.name))),"result roster mismatch");
  req(Array.isArray(o.top3)&&o.top3.length===3&&new Set(o.top3).size===3&&o.top3.every(i=>Number.isInteger(i)&&i>=1&&i<=n),"result podium invalid");
  const y=h.map(v=>+o.top3.includes(v.no)),m=market(h),i=x.axis-1,p=x.calibrated[2],axisY=y[i];rows.push({race_id:id,tier:x.tier,status:x.status,market_auc:auc(m,y),ability_rank_auc:auc(h.map(v=>-v[key]),y),m3_rank_auc:auc(h.map(v=>-v.m3_rank),y),axis_top3:axisY,axis_calibrated_brier:(p-axisY)**2,axis_market_brier:(m[i]-axisY)**2,axis_calibrated_logloss:loss(p,axisY),axis_market_logloss:loss(m[i],axisY)});
 }
 function summary(r){const out={races:r.length};for(const k of ["market_auc","ability_rank_auc","m3_rank_auc","axis_top3","axis_calibrated_brier","axis_market_brier","axis_calibrated_logloss","axis_market_logloss"])out[k]=mean(r.map(x=>x[k]));out.ability_minus_market_auc=mean(r.map(x=>x.ability_rank_auc-x.market_auc));out.m3_minus_market_auc=mean(r.map(x=>x.m3_rank_auc-x.market_auc));out.axis_brier_delta=mean(r.map(x=>x.axis_calibrated_brier-x.axis_market_brier));out.axis_logloss_delta=mean(r.map(x=>x.axis_calibrated_logloss-x.axis_market_logloss));return out;}
 return {schema,validation:"same-day-jst-and-axis-replay-v1",records:predictions.records.length,matched:rows.length,pending,unused_results:[...resultMap.keys()].filter(id=>!seen.has(id)),all:summary(rows),candidate:summary(rows.filter(x=>x.status==="candidate")),skip:summary(rows.filter(x=>x.status==="skip")),rows,limitations:["Equal race weighting; within-race AUC is not probability calibration.","Market top3 is a Plackett-Luce reference from saved win odds, not actual place-market probability.","No full-field independent M3 probabilities or HIDB features in existing records; no probability reconstruction from rank alone.","User-entered source and timestamp are not independently authenticated; replay checks saved ranks/odds and axis outputs, not original TARGET data or provenance.","Formal 2027 scope is checked as of 2026-12-10; a future policy or model change requires explicit version review.","Descriptive results only; no confidence intervals, ROI, or optimization."]};
}
if(typeof module!=="undefined")module.exports={evaluate,market,auc,loadReplay};if(typeof require==="function"&&require.main===module){const fs=require("node:fs");const [a,b]=process.argv.slice(2);req(a&&b,"usage: node forward-evaluation-v1.cjs predictions.json verified-results.json");console.log(JSON.stringify(evaluate(JSON.parse(fs.readFileSync(a,"utf8")),JSON.parse(fs.readFileSync(b,"utf8"))),null,2));}
