function test(read){
 const w={};for(const p of ["hidb-nongraded-research-v1.js","hidb-nongraded-record-v1.js"])new Function("window",read(p))(w);
 const C=w.RSAHIDBNonGradedV1,R=w.RSAHIDBNonGradedRecordV1;
 const now=new Date("2027-01-04T05:00:00Z"),opt={raceId:"2027010406010111",time:"15:00",checked:true};
 const fixture=(grade,skip=false)=>{const n=12,hs=Array.from({length:n},(_,i)=>({no:i+1,name:"テスト馬"+(i+1),v1_rank:skip?12-i:i+1,m3_rank:skip?12-i:i+1,odds:2+i*6,v1_score:skip?i+1:12-i,m3_score:skip?12-i:i+1}));const x=C.compute({grade,field:n,surface:"芝",name:"テストS",ability:{ready:true,activeModel:"v1",rows:hs.map(h=>({no:h.no,name:h.name,abilityRank:h.v1_rank}))},finish:{ready:true,rows:hs.map(h=>({no:h.no,name:h.name,finishRank:h.m3_rank}))},odds:hs.map(h=>h.no+" "+h.odds).join("\n")});return {version:x.version,generation:1,race:{date:"2027-01-04",venue:"中山",name:"テストS",grade,surface:"芝",distance:2000,field_size:n},going:"良",status:x.status,tier:x.tier,axis:+x.axis.no,structure:x.structure,calibrated:x.calibrated,horses:hs}};
 let count=0;const ck=(v,label)=>{if(!v)throw Error(label);count++},fail=(fn,label)=>{let ok=false;try{fn()}catch(e){ok=true}ck(ok,label)};
 for(const g of ["OP","L","3勝"]){const p=R.capture(fixture(g),opt,now);ck(p.schema===R.schema&&p.race.grade===g&&p.status==="candidate","scope");ck(p.horses.length===12&&p.runtime.ability==="v1","roster");}
 ck(R.capture(fixture("OP",true),opt,now).status==="skip","skip");
 ck(R.dbName!=="rsa-hidb-forward-v1","DB isolation");
 const s=fixture("OP");
 fail(()=>R.capture(s,{...opt,checked:false},now),"confirmation");
 fail(()=>R.capture(s,{...opt,raceId:"2027010405010111"},now),"venue");
 fail(()=>R.capture(s,opt,new Date("2027-01-04T06:00:00Z")),"poststart");
 fail(()=>R.capture(s,opt,new Date("2027-01-03T05:00:00Z")),"different day");
 fail(()=>R.capture({...s,race:{...s.race,grade:"G2"}},opt,now),"graded");
 fail(()=>R.capture({...s,calibrated:[.1,.2,.99]},opt,now),"prob tamper");
 fail(()=>R.capture({...s,axis:2},opt,now),"axis");
 fail(()=>R.capture({...s,horses:s.horses.map((h,i)=>({...h,v1_rank:i===1?1:h.v1_rank}))},opt,now),"rank");
 fail(()=>R.capture({...s,horses:s.horses.map((h,i)=>({...h,m3_score:i===1?null:h.m3_score}))},opt,now),"score");
 fail(()=>R.capture(null,opt,now),"stale");
 return {count,fixtures:["OP","L","3勝"].map(g=>R.capture(fixture(g),opt,now))};
}
if(typeof require==="function"){const fs=require("node:fs"),path=require("node:path");const r=test(p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8"));console.log("Phase41 PASS",r.count);if(process.env.HIDB41_FIXTURE)fs.writeFileSync(process.env.HIDB41_FIXTURE,JSON.stringify(r.fixtures));}
