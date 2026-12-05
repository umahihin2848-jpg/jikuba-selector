/* Phase 4: offline research only. Frozen baseline + regularized logistic correction.
   Fixed chronological split and predeclared features. Never writes model or app state. */
"use strict";
const fs=require("node:fs"),path=require("node:path");
const w={};
new Function("window",fs.readFileSync(path.join(__dirname,"../waku-bc-converter/qualitative-evaluation-v1.js"),"utf8"))(w);
const E=w.RSAQualitativeEvaluationV1;
const FACTORS=Object.freeze(["前走不利","当日馬場","対戦レベル","ラップ適性","展開・進路"]);
const CONFIG=Object.freeze({trainFraction:.7,minTrain:200,minTest:100,minTrainDays:30,minTestDays:15,minTrainClass:30,minTestClass:15,minFeatureOn:20,minFeatureOff:20,penalty:10});
const VERSION="qualitative-integration-20261205-v1";
const logit=p=>{const q=Math.max(1e-6,Math.min(1-1e-6,p));return Math.log(q/(1-q))};
const sigmoid=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
const softplus=z=>Math.max(z,0)+Math.log1p(Math.exp(-Math.abs(z)));
function row(r,o){
 const b=r.baseline,features=[];
 for(const factor of FACTORS){const f=r.analysis.findings.find(f=>f.no===b.reference_axis&&f.factor===factor);features.push(Number(f?.direction==="プラス"),Number(f?.direction==="マイナス"),Number(!f))}
 return {day:r.race.raceDate,p:b.calibrated[2],y:Number(o.top.includes(b.reference_axis)),features};
}
function split(a){
 const days=[...new Set(a.map(x=>x.day))].sort(),k=Math.floor(days.length*CONFIG.trainFraction),boundary=days[k]??null;
 const train=a.filter(x=>boundary&&x.day<boundary),test=a.filter(x=>boundary&&x.day>=boundary);
 return {boundary,train,test,trainDays:k,testDays:days.length-k};
}
function eligible(s){
 const reasons=[],count=(a,y)=>a.filter(x=>x.y===y).length;
 if(s.train.length<CONFIG.minTrain||s.test.length<CONFIG.minTest)reasons.push("件数不足");
 if(s.trainDays<CONFIG.minTrainDays||s.testDays<CONFIG.minTestDays)reasons.push("開催日数不足");
 if([0,1].some(y=>count(s.train,y)<CONFIG.minTrainClass||count(s.test,y)<CONFIG.minTestClass))reasons.push("好走・非好走件数不足");
 return reasons;
}
function featureIndices(train){
 return Array.from({length:FACTORS.length*3},(_,i)=>i).filter(i=>{const on=train.reduce((s,x)=>s+x.features[i],0);return on>=CONFIG.minFeatureOn&&train.length-on>=CONFIG.minFeatureOff});
}
function design(r,indices){return [1,logit(r.p),...indices.map(i=>r.features[i])]}
function dot(a,b){return a.reduce((s,x,i)=>s+x*b[i],0)}
function fit(train,indices){
 // Offset retains original logit; both recalibration and augmented model receive same
 // intercept/slope flexibility, ridge strength and optimization procedure.
 const X=train.map(r=>design(r,indices)),offset=train.map(r=>logit(r.p)),y=train.map(r=>r.y),d=X[0].length,b=Array(d).fill(0);
 const loss=v=>X.reduce((s,x,i)=>{const z=offset[i]+dot(x,v);return s+softplus(z)-y[i]*z},0)+CONFIG.penalty*dot(v,v)/2;
 let converged=false;
 for(let it=0;it<1000;it++){
  const g=b.map(v=>CONFIG.penalty*v),diag=b.map(()=>CONFIG.penalty);
  for(let i=0;i<X.length;i++){const p=sigmoid(offset[i]+dot(X[i],b)),e=p-y[i];for(let j=0;j<d;j++){g[j]+=X[i][j]*e;diag[j]+=X[i][j]**2*p*(1-p)}}
  if(Math.max(...g.map(Math.abs))<1e-5){converged=true;break}
  const step=g.map((v,j)=>-v/diag[j]),old=loss(b),derivative=dot(g,step);let rate=1,accepted=false;
  for(let k=0;k<40;k++){const next=b.map((v,j)=>v+rate*step[j]);if(loss(next)<=old+1e-4*rate*derivative){b.splice(0,d,...next);accepted=true;break}rate/=2}
  if(!accepted)break;
 }
 if(!converged||b.some(v=>!Number.isFinite(v)))throw Error("最適化未収束");
 return {indices:indices.slice(),coefficients:b,predict:r=>sigmoid(logit(r.p)+dot(design(r,indices),b))};
}
function metrics(rows,predict){
 const v=E.stats(rows.map(r=>({y:r.y,p:predict(r)})));
 return {n:v.n,brier:v.brier,logloss:v.logloss,observed:v.observed,expected:v.expected};
}
function evaluateGroup(a){
 const s=split(a),base={n:a.length,boundary:s.boundary,train:s.train.length,test:s.test.length,trainDays:s.trainDays,testDays:s.testDays};
 const reasons=eligible(s);if(reasons.length)return {...base,status:"HOLD",reasons};
 const indices=featureIndices(s.train);if(!indices.length)return {...base,status:"HOLD",reasons:["学習期間内で変動のある定性特徴量が不足"]};
 try{
 const rec=fit(s.train,[]),aug=fit(s.train,indices),baseline=metrics(s.test,r=>r.p),recalibrated=metrics(s.test,rec.predict),augmented=metrics(s.test,aug.predict);
 return {...base,status:"EXPLORATORY_ONLY",features:indices.map(i=>FACTORS[Math.floor(i/3)]+":"+["プラス","マイナス","不明"][i%3]),baseline,recalibrated,augmented,delta_vs_baseline:{brier:augmented.brier-baseline.brier,logloss:augmented.logloss-baseline.logloss},delta_vs_recalibrated:{brier:augmented.brier-recalibrated.brier,logloss:augmented.logloss-recalibrated.logloss},note:"記述的な時間順ホールドアウト。採用判定・係数公開・確率補正は行わない。"};
 }catch(e){return {...base,status:"HOLD",reasons:[e.message]}}
}
function run(recordText,resultText,now=Date.now()){
 const rs=E.records(recordText),os=E.outcomes(resultText,rs,now),by=new Map(os.map(o=>[o.key,o])),groups=new Map();
 for(const r of rs){const o=by.get(r.key);if(!o)continue;const b=r.baseline;
 // Group by scope, grade, selection status, baseline version, AI model; no pooling.
 const key=JSON.stringify([b.scope,r.race.grade,b.status,b.version,r.analysis.model]);
 if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row(r,o))}
 return {version:VERSION,config:CONFIG,recorded:rs.length,matched:os.length,unmatched:rs.length-os.length,groups:[...groups].map(([k,a])=>{const [scope,grade,status,baseline_version,ai_model]=JSON.parse(k);return {scope,grade,selection_status:status,baseline_version,ai_model,...evaluateGroup(a)}}),disclaimer:"研究のみ。時刻・公式結果は自己確認。閾値は暫定的な最低運用条件で、検出力を保証しない。未照合・欠測・多重比較・日付内依存あり。未使用の将来データで独立再検証が必要。"};
}
module.exports=Object.freeze({CONFIG,FACTORS,split,eligible,featureIndices,fit,metrics,evaluateGroup,run});
if(require.main===module){try{if(process.argv.length!==4)throw Error("Usage: node research/qualitative-integration-v1.cjs records.json results.txt");process.stdout.write(JSON.stringify(run(fs.readFileSync(process.argv[2],"utf8"),fs.readFileSync(process.argv[3],"utf8")),null,2)+"\n")}catch(e){process.stderr.write(e.message+"\n");process.exitCode=1}}
