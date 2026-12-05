const fs=require('node:fs');const path=require('node:path');const test=require('node:test');
function verify(C,E){
 const assert=(ok,msg)=>{if(!ok)throw Error(msg)},bad=(fn,msg)=>{let failed=false;try{fn()}catch{failed=true}assert(failed,msg)};
 const race={raceDate:"2026-12-06",venue:"中京",raceName:"架空レース",surface:"ダート",distance:"1800"},now=Date.parse("2026-12-06T13:00+09:00"),cutoff=Date.parse("2026-12-06T15:30+09:00");
 const sample={factor:"前走不利",horse:"架空馬",kind:"レース映像",overlap:"追加情報候補",observed:"2026-11-29T15:00+09:00",available:"2026-12-06T12:00+09:00",source:"公式映像",reference:"東京11R 直線残り200m",fact:"進路が狭くなり一度手綱を引いた",otherRace:true};
 const b=C.build(sample,race,now,cutoff),ev=E.evidence(b.line,now,cutoff,race);
 assert(ev[0].collection.factor===sample.factor&&ev[0].detail===sample.fact,"structured roundtrip");
 assert(ev[0].collection.overlap==="追加情報候補","overlap provenance");
 assert(C.append("",b.line)===b.line,"append");
 bad(()=>C.append(b.line,b.line),"duplicate");
 bad(()=>C.append(Array(50).fill("x").join("\n"),b.line),"limit");
 bad(()=>E.evidence(b.line,now,cutoff,{...race,raceName:"別レース"}),"stale race");
 bad(()=>C.build({...sample,available:"2026-12-06T14:00+09:00"},race,now,cutoff),"future evidence");
 bad(()=>C.build({...sample,observed:"2026-12-06T11:00+09:00"},race,now,cutoff),"same day previous race");
 bad(()=>C.build({...sample,otherRace:false},race,now,cutoff),"attest");
 bad(()=>C.build({...sample,horse:"全体"},race,now,cutoff),"horse required");
 bad(()=>C.build({...sample,fact:""},race,now,cutoff),"missing fact");
 bad(()=>C.build({...sample,source:"a|b"},race,now,cutoff),"separator");
 bad(()=>C.build({...sample,overlap:"新情報確定"},race,now,cutoff),"overlap unverified");
 bad(()=>C.build({...sample,factor:"当日馬場"},race,now,cutoff),"same-day requirement");
 assert(C.build({...sample,factor:"当日馬場",horse:"全体",observed:"2026-12-06T11:00+09:00"},race,now,cutoff).metadata.horse==="全体","track evidence");
 bad(()=>C.build(sample,race,cutoff,cutoff),"closed");
 assert(!E.evidence("2026-12-06T12:00+09:00 | source | fact",now,cutoff,race)[0].collection,"legacy");
 return 17;
}
test('structured evidence validation and compatibility',()=>{const w={};for(const f of ['qualitative-collector-v1.js','qualitative-evidence-v1.js'])new Function('window',fs.readFileSync(path.join(__dirname,'../waku-bc-converter',f),'utf8'))(w);verify(w.RSAQualitativeCollectorV1,w.RSAQualitativeEvidenceV1)});
