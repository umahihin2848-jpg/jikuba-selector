const fs=require('node:fs');const path=require('node:path');const test=require('node:test');
function testCore(C){
 const assert=(x,m)=>{if(!x)throw Error(m)}, throws=(fn,m)=>{let b=false;try{fn()}catch{b=true}assert(b,m)};
 const now=Date.parse("2026-12-05T13:00:00+09:00"),cutoff=Date.parse("2026-12-05T15:00:00+09:00"),ev=C.evidence("2026-12-05T12:00+09:00 | 公式資料 | 直線で進路を失った",now,cutoff);
 assert(ev.length===1&&ev[0].id===1,"evidence");
 throws(()=>C.evidence("2026-12-05T14:00+09:00 | src | future",now,cutoff),"future");
 throws(()=>C.evidence("2026-12-05T12:00 | src | timezone missing",now,cutoff),"timezone");
 throws(()=>C.evidence("2026-12-05T12:00+09:00 || detail",now,cutoff),"source");
 const d={request_id:"id",race:{raceDate:"2026-12-05"},cutoff:"2026-12-05T15:00:00+09:00",roster:[{no:1,name:"架空馬"}],baseline:{odds:99,secret:"DO_NOT_INCLUDE"},evidence:ev},f={no:1,factor:"前走不利",direction:"プラス",confidence:"低",reason:"進路を失った",evidence_ids:[1]},x={request_id:"id",model:"test",findings:[f]};
 assert(C.validate(JSON.stringify(x),d).findings.length===1,"valid");
 assert(C.validate(JSON.stringify({...x,findings:[]}),d).findings.length===0,"unknown");
 for(const [patch,label] of [[{no:2},"horse"],[{evidence_ids:[2]},"unknown source"],[{evidence_ids:[]},"missing source"],[{direction:"勝率+5%"},"no probability"],[{factor:"other"},"factor"],[{confidence:"確実"},"confidence"]])throws(()=>C.validate(JSON.stringify({...x,findings:[{...f,...patch}]}),d),label);
 throws(()=>C.validate(JSON.stringify({...x,request_id:"other"}),d),"stale request");
 throws(()=>C.validate(JSON.stringify({...x,findings:[f,f]}),d),"duplicate");
 assert(!C.prompt(d).includes("DO_NOT_INCLUDE"),"baseline blind");
 assert(C.prompt(d).includes("架空馬"),"roster prompt");
 return 16;
}
test('qualitative evidence rejects leakage and invalid sources; prompt is blinded',()=>{const w={};new Function('window',fs.readFileSync(path.join(__dirname,'../waku-bc-converter/qualitative-evidence-v1.js'),'utf8'))(w);testCore(w.RSAQualitativeEvidenceV1)});
