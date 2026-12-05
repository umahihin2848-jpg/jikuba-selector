/* Phase 5: offline prospective protocol. Never modifies production models. */
"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const I=require("./qualitative-integration-v1.cjs"),w={};
new Function("window",fs.readFileSync(path.join(__dirname,"../waku-bc-converter/qualitative-evaluation-v1.js"),"utf8"))(w);
const E=w.RSAQualitativeEvaluationV1,V="qualitative-future-20261205-v1",NBOOT=2000;
const day=t=>new Date(t+9*3600000).toISOString().slice(0,10),next=d=>new Date(Date.parse(d+"T00:00:00Z")+86400000).toISOString().slice(0,10);
const validDay=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
const fail=m=>{throw Error(m)},hash=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const key=r=>JSON.stringify([r.baseline.scope,r.race.grade,r.baseline.status,r.baseline.version,r.analysis.model]);
const clip=p=>Math.max(1e-6,Math.min(1-1e-6,p)),logit=p=>Math.log(clip(p)/(1-clip(p))),sig=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
function row(r,o){return {day:r.race.raceDate,p:r.baseline.calibrated[2],y:Number(o.top.includes(r.baseline.reference_axis)),features:I.FACTORS.flatMap(factor=>{const f=r.analysis.findings.find(f=>f.no===r.baseline.reference_axis&&f.factor===factor);return [Number(f?.direction==="プラス"),Number(f?.direction==="マイナス"),Number(!f)]})}}
function counts(rows){return {n:rows.length,days:new Set(rows.map(x=>x.day)).size,positive:rows.filter(x=>x.y===1).length,negative:rows.filter(x=>x.y===0).length}}
function enough(c,train){return c.n>=I.CONFIG[train?"minTrain":"minTest"]&&c.days>=I.CONFIG[train?"minTrainDays":"minTestDays"]&&Math.min(c.positive,c.negative)>=I.CONFIG[train?"minTrainClass":"minTestClass"]}
function grouped(rs,os){const by=new Map(os.map(o=>[o.key,o])),g=new Map();for(const r of rs){const o=by.get(r.key);if(!o)continue;const k=key(r);if(!g.has(k))g.set(k,[]);g.get(k).push(row(r,o))}return g}
function freeze(recordText,resultText,end,now=Date.now()){
 const start=next(day(now));
 if(!validDay(end)||Date.parse(end)-Date.parse(start)<30*86400000)fail("評価終了日（含まない）は開始日から30日以上先に固定してください");
 const rs=E.records(recordText),os=E.outcomes(resultText,rs,now);
 if(rs.some(r=>r.race.raceDate>=day(now)||Date.parse(r.cutoff)>=now||Date.parse(r.recorded_at)>=now))fail("凍結日以前の完了レースだけを学習してください");
 if(!rs.length||os.length!==rs.length)fail("学習記録が空または結果未照合。全件の結果を確認してください");
 const models=[...grouped(rs,os)].map(([group,rows])=>{
 const c=counts(rows),indices=I.featureIndices(rows);
 if(!enough(c,true)||!indices.length)return {group,status:"HOLD",counts:c,reason:"学習件数・開催日・特徴量不足"};
 try{const b=I.fit(rows,[]),a=I.fit(rows,indices);return {group,status:"FROZEN_RESEARCH",counts:c,recal:{indices:[],coefficients:b.coefficients},aug:{indices,coefficients:a.coefficients}}}
 catch(e){return {group,status:"HOLD",counts:c,reason:e.message}}
 });
 if(!models.some(m=>m.status==="FROZEN_RESEARCH"))fail("固定可能なモデルなし（全グループHOLD）");
 const artifact={version:V,config:I.CONFIG,created_at:new Date(now).toISOString(),start,end_exclusive:end,clock_trust:"local_unverified",training_sha256:hash({rs,os}),training_keys:rs.map(r=>r.key).sort(),models};
 return {...artifact,sha256:hash(artifact)};
}
function verify(a){
 if(!a||a.version!==V||typeof a.sha256!=="string")fail("凍結ファイルの版が不正");
 const {sha256,...body}=a;
 if(hash(body)!==sha256)fail("凍結ファイルの整合性不一致");
 const t=Date.parse(a.created_at);
 if(!Number.isFinite(t)||a.start!==next(day(t))||!validDay(a.end_exclusive)||Date.parse(a.end_exclusive)-Date.parse(a.start)<30*86400000||JSON.stringify(a.config)!==JSON.stringify(I.CONFIG)||!Array.isArray(a.training_keys)||!Array.isArray(a.models)||!a.models.some(m=>m.status==="FROZEN_RESEARCH")||new Set(a.models.map(m=>m.group)).size!==a.models.length)fail("凍結設定不正");
 for(const m of a.models){
 if(m.status==="HOLD")continue;
 if(m.status!=="FROZEN_RESEARCH"||!enough(m.counts,true)||!Array.isArray(m.recal?.indices)||m.recal.indices.length||!Array.isArray(m.aug?.indices)||!m.aug.indices.length)fail("凍結モデル不正");
 for(const b of [m.recal,m.aug])if(b.indices.some(i=>!Number.isInteger(i)||i<0||i>=I.FACTORS.length*3)||new Set(b.indices).size!==b.indices.length||!Array.isArray(b.coefficients)||b.coefficients.length!==b.indices.length+2||b.coefficients.some(x=>!Number.isFinite(x)))fail("凍結係数不正");
 }
 return a;
}
function predict(r,m){const x=[1,logit(r.p),...m.indices.map(i=>r.features[i])];return sig(logit(r.p)+x.reduce((s,v,i)=>s+v*m.coefficients[i],0))}
const loss=(p,y)=>{const q=Math.max(1e-12,Math.min(1-1e-12,p));return -(y?Math.log(q):Math.log1p(-q))};
function paired(rows,m){
 const blocks=new Map();
 for(const r of rows){
 const b=predict(r,m.recal),c=predict(r,m.aug),a=r.p;
 const d=[(r.y-c)**2-(r.y-a)**2,loss(c,r.y)-loss(a,r.y),(r.y-c)**2-(r.y-b)**2,loss(c,r.y)-loss(b,r.y)];
 const q=blocks.get(r.day)||[0,0,0,0,0];q[0]++;d.forEach((v,i)=>q[i+1]+=v);blocks.set(r.day,q)
 }
 const g=[...blocks.values()],total=g.reduce((acc,x)=>acc.map((v,i)=>v+x[i]),[0,0,0,0,0]),samples=Array.from({length:4},()=>[]);
 let state=20261205;
 const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 for(let k=0;k<NBOOT;k++){const s=[0,0,0,0,0];for(let i=0;i<g.length;i++){const b=g[Math.floor(rand()*g.length)];for(let j=0;j<5;j++)s[j]+=b[j]}for(let j=0;j<4;j++)samples[j].push(s[j+1]/s[0])}
 return Object.fromEntries(["brier_C_minus_A","logloss_C_minus_A","brier_C_minus_B","logloss_C_minus_B"].map((name,i)=>{const a=samples[i].sort((x,y)=>x-y);return [name,{delta:total[i+1]/total[0],ci95:[a[Math.floor(.025*(NBOOT-1))],a[Math.ceil(.975*(NBOOT-1))]]}]}));
}
function evaluate(artifact,recordText,resultText,now=Date.now()){
 const a=verify(artifact);
 if(day(now)<a.end_exclusive)fail("事前固定した検証期間が終了するまで評価しません");
 const all=E.records(recordText),train=new Set(a.training_keys),rs=all.filter(r=>r.race.raceDate>=a.start&&r.race.raceDate<a.end_exclusive);
 if(rs.some(r=>train.has(r.key)||Date.parse(r.created_at)<Date.parse(a.created_at)||Date.parse(r.recorded_at)<Date.parse(a.created_at)))fail("凍結前の記録または学習レースが検証に混入");
 const os=E.outcomes(resultText,rs,now),g=grouped(rs,os);
 const report=a.models.map(m=>{
 const n=rs.filter(r=>key(r)===m.group).length,rows=g.get(m.group)||[],c=counts(rows),base={group:JSON.parse(m.group),recorded:n,matched:c.n,counts:c};
 if(m.status==="HOLD"||n!==c.n||!enough(c,false))return {...base,status:"HOLD",reason:m.status==="HOLD"?"学習時に保留":n!==c.n?"未照合の記録あり":"検証件数・開催日・好走/非好走件数不足"};
 return {...base,status:"PROSPECTIVE_RESEARCH_ONLY",baseline:I.metrics(rows,r=>r.p),recalibrated:I.metrics(rows,r=>predict(r,m.recal)),augmented:I.metrics(rows,r=>predict(r,m.aug)),paired_delta:paired(rows,m)};
 });
 const known=new Set(a.models.map(m=>m.group));
 return {version:V,artifact_sha256:a.sha256,start:a.start,end_exclusive:a.end_exclusive,recorded:rs.length,matched:os.length,excluded_outside_window:all.length-rs.length,unmodeled:rs.filter(r=>!known.has(key(r))).length,groups:report,bootstrap:{unit:"開催日",replicates:NBOOT,seed:20261205},notice:"負の差はCの予測誤差が小さい方向。区間は開催日単位の探索的ブートストラップで多重比較未補正。記録の完全性・公式結果・時刻の第三者認証なし。ハッシュは改変検出用で時刻証明ではない。採用判定・回収率評価・本番反映なし。"};
}
module.exports=Object.freeze({freeze,verify,evaluate,paired});
if(require.main===module){try{
 const [, ,mode,...args]=process.argv;
 if(mode==="freeze"&&args.length===4){const [r,o,end,out]=args,a=freeze(fs.readFileSync(r,"utf8"),fs.readFileSync(o,"utf8"),end);fs.writeFileSync(out,JSON.stringify(a,null,2)+"\n",{flag:"wx"});process.stdout.write("Research artifact saved: "+a.sha256+"\n")}
 else if(mode==="evaluate"&&args.length===3){const [a,r,o]=args;process.stdout.write(JSON.stringify(evaluate(JSON.parse(fs.readFileSync(a,"utf8")),fs.readFileSync(r,"utf8"),fs.readFileSync(o,"utf8")),null,2)+"\n")}
 else fail("Usage: freeze records.json results.txt END_EXCLUSIVE frozen.json | evaluate frozen.json records.json future-results.txt");
 }catch(e){process.stderr.write(e.message+"\n");process.exitCode=1}}
