'use strict';
// Run: node waku-bc-converter/tests/hidb-backup-v1.test.cjs
async function testBackup(read){
 const src=read("tests/hidb-forward-bridge-v1.test.cjs");
 const fixture=new Function("read",src.slice(src.indexOf("const test="),src.indexOf("const r=test("))+"\nreturn test(read);")(read);
 const root={};new Function("window",read("annual-scope-2027-v1.js"))(root);
 const code=read("hidb-forward-bridge-v1.js");
 new Function("window",code.replace("if(!D)return;","root.test={validateBackup,restorePlan,restoreAtomic};return;"))(root);
 const {validateBackup,restorePlan,restoreAtomic}=root.test,now=new Date("2027-02-01T00:00:00Z"),copy=x=>JSON.parse(JSON.stringify(x));
 const a=fixture.candidate,b=copy(fixture.skipped);b.race.race_id="2027010406010112";b.id="hidb-"+b.race.race_id+"-"+b.captured_at;
 const doc=(...records)=>({schema:"hidb-forward-v1",records}),valid=x=>validateBackup(x,now),passed=[];
 const check=(b,m)=>{if(!b)throw Error(m||"assertion failed")},ok=(n,f)=>{f();passed.push(n)},bad=(n,f)=>ok(n,()=>{let rejected=false;try{f()}catch{rejected=true}check(rejected,n)});
 const mutate=(f)=>{const x=copy(a);f(x);return doc(x)};
 ok("candidate and skip",()=>check(valid(doc(a,b)).length===2));
 ok("actual dirt label",()=>check(valid(mutate(x=>x.race.surface="ダート")).length===1));
 bad("wrong schema",()=>valid({schema:"other",records:[a]}));
 bad("empty",()=>valid(doc()));
 bad("oversize record count",()=>valid(doc(...Array(118).fill(a))));
 bad("duplicate IDs",()=>valid(doc(a,a)));
 bad("wrong race venue",()=>valid(mutate(x=>x.race.venue="東京")));
 bad("outside annual scope",()=>valid(mutate(x=>x.race.name="対象外")));
 bad("missing horse",()=>valid(mutate(x=>x.horses.pop())));
 bad("duplicate rank",()=>valid(mutate(x=>x.horses[1].c_rank=1)));
 bad("wrong odds type",()=>valid(mutate(x=>x.horses[0].odds="1.2")));
 bad("post-start timestamp",()=>valid(mutate(x=>{x.captured_at="2027-01-04T07:00:00.000Z";x.id="hidb-"+x.race.race_id+"-"+x.captured_at})));
 bad("future timestamp",()=>validateBackup(doc(a),new Date("2027-01-03T00:00:00Z")));
 bad("missing confirmation",()=>valid(mutate(x=>x.roster_checked=false)));
 bad("snapshot mismatch",()=>valid(mutate(x=>x.runtime.partner_snapshot.generation=99)));
 bad("invalid calibrated probability",()=>valid(mutate(x=>x.calibrated[0]=2)));
 ok("new record plan",()=>check(restorePlan([a,b],[]).fresh.length===2));
 ok("duplicate with reordered properties",()=>check(restorePlan([a],[Object.fromEntries(Object.entries(a).reverse())]).same.length===1));
 ok("conflict plan",()=>{const x=copy(a);x.horses[0].odds=2;check(restorePlan([a,b],[x]).conflicts.length===1)});
 // Deterministic transaction model: staged writes commit only on completion.
 // This is not an actual browser IndexedDB implementation.
 let persisted=[],failWrite=false,closed=0;
 root.indexedDB={open(){const q={};Promise.resolve().then(()=>{q.result={close(){closed++},transaction(){
  const staged=copy(persisted);let aborted=false;
  const t={error:null,abort(){if(aborted)return;aborted=true;Promise.resolve().then(()=>t.onabort?.())},objectStore(){return {
   getAll(){const r={result:copy(staged)};Promise.resolve().then(()=>{r.onsuccess?.();Promise.resolve().then(()=>{if(!aborted){persisted=staged;t.oncomplete?.()}})});return r},
   add(p){if(failWrite&&staged.length===1){t.error=Error("injected write failure");t.abort();return {}}staged.push(copy(p));return {}}
  }} };return t}};q.onsuccess?.()});return q}};
 const asyncOk=async(n,f)=>{await f();passed.push(n)};
 const reject=async(f)=>{let rejected=false;try{await f()}catch{rejected=true}check(rejected)};
 await asyncOk("atomic add",async()=>{const z=await restoreAtomic([a,b]);check(z.added===2&&persisted.length===2)});
 await asyncOk("repeat restore",async()=>{const z=await restoreAtomic([a,b]);check(z.added===0&&z.skipped===2&&persisted.length===2)});
 await asyncOk("conflict preserves existing and blocks fresh",async()=>{persisted=[copy(a)];const x=copy(a);x.horses[0].odds=2;const before=JSON.stringify(persisted);await reject(()=>restoreAtomic([b,x]));check(JSON.stringify(persisted)===before)});
 await asyncOk("write abort rolls back batch",async()=>{persisted=[];failWrite=true;await reject(()=>restoreAtomic([a,b]));check(persisted.length===0);failWrite=false});
 await asyncOk("database connections closed",async()=>check(closed===4));
 return {previous:fixture.passed,passed};
}
if(typeof require==="function"&&typeof module!=="undefined"&&require.main===module){
 const fs=require("node:fs"),path=require("node:path");
 testBackup(p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8")).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1});
}
