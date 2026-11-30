const {chromium,webkit}=require("playwright"),assert=require("node:assert/strict"),path=require("node:path");
(async()=>{const engine=process.env.HIDB_BROWSER==="webkit"?webkit:chromium,b=await engine.launch({headless:true});try{
 const context=await b.newContext(),p=await context.newPage(),url="http://127.0.0.1:8080/hidb41-isolated.html";
 await context.route(url,r=>r.fulfill({contentType:"text/html",body:"<!doctype html><html><body></body></html>"}));
 const boot=async()=>{await p.goto(url);for(const f of ["hidb-nongraded-research-v1.js","hidb-nongraded-record-v1.js"])await p.addScriptTag({path:path.join(__dirname,"..",f)});};
 await boot();
 const result=await p.evaluate(async()=>{const R=window.RSAHIDBNonGradedRecordV1,C=window.RSAHIDBNonGradedV1;
 const hs=Array.from({length:12},(_,i)=>({no:i+1,name:"テスト"+i,v1_rank:i+1,m3_rank:i+1,odds:2+i*6,v1_score:12-i,m3_score:i}));
 const x=C.compute({grade:"OP",field:12,surface:"芝",name:"テストS",ability:{ready:true,activeModel:"v1",rows:hs.map(h=>({no:h.no,name:h.name,abilityRank:h.v1_rank}))},finish:{ready:true,rows:hs.map(h=>({no:h.no,name:h.name,finishRank:h.m3_rank}))},odds:hs.map(h=>h.no+" "+h.odds).join("\n")});
 const s={version:x.version,generation:1,race:{date:"2027-01-04",venue:"中山",name:"テストS",grade:"OP",surface:"芝",distance:2000,field_size:12},going:"良",status:x.status,tier:x.tier,axis:+x.axis.no,structure:x.structure,calibrated:x.calibrated,horses:hs};
 const rec=R.capture(s,{raceId:"2027010406010111",time:"15:00",checked:true},new Date("2027-01-04T05:00:00Z"));let dup=false;
 if((await R.all()).length!==0)throw Error("not empty");
 await R.add(rec);try{await R.add({...rec,axis:2})}catch(e){dup=true}return {dup,records:await R.all(),db:R.dbName};});
 assert(result.dup);assert.equal(result.records.length,1);assert.equal(result.records[0].axis,1);assert.notEqual(result.db,"rsa-hidb-forward-v1");
 await boot();assert.deepEqual(await p.evaluate(()=>window.RSAHIDBNonGradedRecordV1.all()),result.records);
 console.log("PASS isolated real IndexedDB: add, duplicate reject, original preserved, reload",process.env.HIDB_BROWSER||"chromium");
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
