const fs=require('node:fs'),path=require('node:path'),test=require('node:test');
function verify(C){
 const a=(ok,m)=>{if(!ok)throw Error(m)},bad=(fn,m)=>{let f=false;try{fn()}catch{f=true}a(f,m)};
 const n=12,now=Date.parse("2026-12-06T18:00+09:00"),r={version:"qualitative-evidence-20261205-v1",request_id:"a",race:{raceDate:"2026-12-06",venue:"中京",raceName:"架空",fieldSize:"12",grade:"G1",surface:"ダート"},cutoff:"2026-12-06T15:30:00+09:00",created_at:"2026-12-06T05:00:00Z",recorded_at:"2026-12-06T05:30:00Z",source_attested:true,roster:Array.from({length:n},(_,i)=>({no:i+1,name:"馬"+(i+1)})),baseline:{scope:"graded",version:"fixed",tier:"A",status:"candidate",reference_axis:1,calibrated:[.2,.4,.6]},evidence:[{id:1,source:"資料",detail:"観察",available_at:"2026-12-06T12:00+09:00"}],analysis:{model:"test",findings:[{no:1,factor:"前走不利",direction:"プラス",confidence:"中",reason:"観察",evidence_ids:[1]}]}};
 const read=x=>C.records(JSON.stringify(x)),rs=read([r]),line="2026-12-06 | 中京 | 架空 | 12 | 1 | 馬1 | 2 | 馬2 | 3 | 馬3 | 2026-12-06T16:00+09:00 | 公式資料 | 確認済";
 const result=s=>C.outcomes(s,rs,now),v=C.evaluate(rs,result(line));
 a(v.recorded===1&&v.matched===1&&v.unmatched===0,"coverage");
 a(v.groups[0].baseline.hit===1&&Math.abs(v.groups[0].baseline.brier-.16)<1e-10,"brier");
 a(Math.abs(v.groups[0].baseline.logloss+Math.log(.6))<1e-10,"logloss");
 a(v.groups[0].factors[0].rows[0].n===1&&v.groups[0].factors[1].rows[3].n===1,"unknown not neutral");
 a(Math.abs(v.groups[0].factors[0].rows[0].residual-.4)<1e-10,"residual");
 a(C.evaluate(rs,[]).unmatched===1&&C.evaluate(rs,[]).groups.length===0,"missing");
 bad(()=>read([r,r]),"duplicates");
 bad(()=>read([{...r,recorded_at:"2026-12-06T16:00+09:00"}]),"late");
 bad(()=>read([{...r,evidence:[{...r.evidence[0],available_at:"2026-12-06T14:30+09:00"}]}]),"future evidence");
 bad(()=>read([{...r,baseline:{...r.baseline,calibrated:[.8,.4,.6]}}]),"incoherent");
 bad(()=>result(line.replace("12 | 1","11 | 1")),"scratch");
 bad(()=>result(line.replace("馬1 | 2","違う馬 | 2")),"identity");
 bad(()=>result(line.replace("16:00","15:00")),"pre-race result");
 bad(()=>result(line.replace("16:00","19:00")),"future result");
 bad(()=>result(line.replace("確認済","未確認")),"unattested");
 bad(()=>result(line+"\n"+line),"duplicate result");
 bad(()=>result(line.replace("3 | 馬3","2 | 馬2")),"duplicate top");
 a(C.wilson(1,1)[0]>0&&C.wilson(1,1)[1]<=1,"interval");
 const r2={...r,request_id:"b",race:{...r.race,raceName:"架空2"},baseline:{...r.baseline,status:"skip",tier:"C"}};
 const r3=read([r,r2]),v2=C.evaluate(r3,C.outcomes(line+"\n"+line.replace("架空 |","架空2 |"),r3,now));a(v2.groups.length===2,"skip separate");
 return 19;
}
test('qualitative results validation and descriptive metrics',()=>{const w={};new Function('window',fs.readFileSync(path.join(__dirname,'../waku-bc-converter/qualitative-evaluation-v1.js'),'utf8'))(w);verify(w.RSAQualitativeEvaluationV1)});
