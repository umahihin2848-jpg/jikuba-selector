'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const root=process.env.RSA_CORE_DIR||path.resolve(__dirname,'../..');
const S=require(path.join(root,'p3-75-settlement-core-v1.js')),F=require(path.join(root,'p3-76-forward-core-v1.js'));
const E=require('./shadow.cjs').create(F,S);
const SHA='1'.repeat(64);
function fixture(){
 const key='202701050611',names=Array.from({length:12},(_,i)=>'合成馬'+(i+1));
 const f={schema:'rsa-p374-buy-skip-research-snapshot-v1',researchOnly:true,productionImpact:false,input:{race:{date:'2027-01-05',venue:'中山',name:'合成レース',grade:'G3',field:12,raceNumber:11},roster:{confirmed:true,text:names.map((x,i)=>(i+1)+' '+x).join('\n')}},decision:{status:'skip',productionImpact:false,automaticPurchase:false,calibratedEV:false}};
 const m=F.build(f,{raceNumber:11,declaration:'skipped',attestedPreRace:true,predictionSha256:E.hash(f),captureAtDevice:'2027-01-05T13:00:00+09:00',bets:[]});
 const lock={schema:'rsa-mah02-lock-v1',configSha256:SHA,baselineInputSpecSha256:SHA,scheduleSha256:E.hash([key]),lockedAt:'2026-12-31T00:00:00+09:00',modelSha256:{A:SHA,B:SHA,C:SHA}};
 const p={researchOnly:true,productionImpact:false,raceKey:key,forecastSha256:m.forecastSha256,lockSha256:E.hash(lock),scheduledStartAt:'2027-01-05T15:30:00+09:00',capturedAt:'2027-01-05T13:05:00+09:00',inputAsOf:'2027-01-05T13:05:00+09:00',sources:[{sha256:SHA,availableAt:'2027-01-05T12:00:00+09:00'}],runners:names.map((name,i)=>({no:i+1,name,bReady:i!==11,cReady:false,bFallback:i!==11?'none':'A',cFallback:'B',models:{A:{pTop3:.25,lciSeconds:0},B:{pTop3:.25,lciSeconds:0},C:{pTop3:.25,lciSeconds:0}}}))};
 const result={key,date:'20270105',venue:'中山',number:11,name:'合成レース',field:12,course:'1',gradeCode:'163',errors:[],horses:new Map(names.map((name,i)=>[i+1,{no:i+1,name,rank:i+1,abnormal:'0'}]))};
 const t={raceKey:key,confirmed:true,runners:names.map((name,i)=>({no:i+1,name,last3f:34+i/10,finalPopularity:12-i}))};
 return {key,m,lock,p,result,t};
}
const seal=(x)=>E.makeSidecar(x.m,x.p,x.lock);
test('P3-76 identity, exact teacher, and LCI sidecar',()=>{const x=fixture(),s=seal(x),r=E.scoreOne(x.m,s,x.lock,new Map([[x.key,x.result]]),x.t);assert.equal(r.n,12);assert.equal(r.holes,3);assert.ok(Math.abs(r.metrics.A.brier-.1875)<1e-8);assert.ok(Math.abs(r.metrics.A.mae-.3)<1e-8);assert.deepEqual(r.fallback,{B:1,C:12})});
test('same day after start rejected',()=>{const x=fixture();x.p.capturedAt=x.p.scheduledStartAt;x.p.inputAsOf=x.p.capturedAt;assert.throws(()=>seal(x),/timestamps/)});
test('future source rejected',()=>{const x=fixture();x.p.sources[0].availableAt='2027-01-05T14:00:00+09:00';assert.throws(()=>seal(x),/source after/)});
test('tamper original or sidecar rejected',()=>{const x=fixture(),s=seal(x);s.payload.runners[0].models.A.lciSeconds=10;assert.throws(()=>E.validate(x.m,s,x.lock),/shadow hash/);const y=fixture(),u=seal(y);y.m.forecast.decision.status='hold';assert.throws(()=>E.validate(y.m,u,y.lock),/original hash/)});
test('not ready must exactly fall back',()=>{const x=fixture();x.p.runners[11].models.B.lciSeconds=1;assert.throws(()=>seal(x),/B fallback/)});
test('bad probabilities and roster refused',()=>{const x=fixture();x.p.runners[0].models.A.pTop3=.4;assert.throws(()=>seal(x),/probabilities/);const y=fixture();y.p.runners[0].name='合成別馬';assert.throws(()=>seal(y),/roster mismatch/)});
test('scratch, bad teacher and ties held',()=>{const x=fixture(),s=seal(x),rr=new Map([[x.key,x.result]]);x.t.runners.pop();assert.throws(()=>E.scoreOne(x.m,s,x.lock,rr,x.t),/teacher/);const y=fixture();y.result.horses.get(2).rank=1;assert.throws(()=>E.scoreOne(y.m,seal(y),y.lock,new Map([[y.key,y.result]]),y.t),/tied/);const z=fixture();z.result.horses.delete(12);assert.throws(()=>E.scoreOne(z.m,seal(z),z.lock,new Map([[z.key,z.result]]),z.t),/scratch/)});
test('duplicate and missing cases retained, cannot auto adopt',()=>{const x=fixture(),schedule=[x.key,'202701050610'];x.lock.scheduleSha256=E.hash(schedule);x.p.lockSha256=E.hash(x.lock);const cases=[{manifest:x.m,sidecar:seal(x)}],rr=new Map([[x.key,x.result]]),tt=new Map([[x.key,x.t]]);let r=E.evaluateBatch(schedule,cases,x.lock,rr,tt);assert.equal(r.scored,1);assert.equal(r.held,1);assert.equal(r.independentlyVerifiedRaces,0);assert.equal(r.adopt,false);assert.equal(r.comparisons['B-A'].productionGate,false);assert.throws(()=>E.evaluateBatch([x.key],cases,x.lock,rr,tt),/schedule hash/);r=E.evaluateBatch(schedule,cases.concat(cases),x.lock,rr,tt);assert.equal(r.scored,0);assert.equal(r.held,2)});
