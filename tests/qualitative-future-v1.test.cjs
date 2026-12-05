"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),C=require("../research/qualitative-future-v1.cjs");
function fixture(start,days,perDay=5){
 const rs=[],os=[];
 for(let i=0;i<days*perDay;i++){
 const d=new Date(Date.parse(start)+Math.floor(i/perDay)*86400000).toISOString().slice(0,10),name="架空"+(i%perDay),plus=i%2===0,hit=((i*7919)%997)/997<(plus?.8:.2);
 const roster=Array.from({length:12},(_,j)=>({no:j+1,name:"馬"+(j+1)}));
 rs.push({version:"qualitative-evidence-20261205-v1",request_id:d+"-"+name,race:{raceDate:d,venue:"中京",raceName:name,fieldSize:"12",grade:"G1",surface:"ダート"},cutoff:d+"T15:30:00+09:00",created_at:d+"T05:00:00Z",recorded_at:d+"T05:30:00Z",source_attested:true,roster,baseline:{scope:"graded",version:"fixed",tier:"A",status:"candidate",reference_axis:1,calibrated:[.2,.3,.5]},evidence:[{id:1,source:"資料",detail:"観察",available_at:d+"T12:00+09:00"}],analysis:{model:"test",findings:[{no:1,factor:"前走不利",direction:plus?"プラス":"マイナス",confidence:"中",reason:"観察",evidence_ids:[1]}]}});
 os.push([d,"中京",name,12,hit?1:4,hit?"馬1":"馬4",2,"馬2",3,"馬3",d+"T16:00+09:00","資料","確認済"].join(" | "));
 }
 return {records:JSON.stringify(rs),results:os.join("\n"),rs,os};
}
const lock=Date.parse("2026-12-05T20:00+09:00"),end="2027-02-01",after=Date.parse("2027-02-01T00:01+09:00");
test("training cutoff, fixed window, insufficient data and digest",()=>{
 const t=fixture("2026-01-01",60),a=C.freeze(t.records,t.results,end,lock);
 assert.equal(a.start,"2026-12-06");assert.equal(a.models[0].status,"FROZEN_RESEARCH");assert.equal(C.verify(a).sha256,a.sha256);
 assert.throws(()=>C.verify({...a,end_exclusive:"2027-03-01"}),/整合性/);
 assert.throws(()=>C.freeze(t.records,t.results,"2026-12-10",lock),/30日/);
 assert.throws(()=>C.freeze(t.records,t.os.slice(1).join("\n"),end,lock),/未照合/);
 const x=fixture("2026-12-05",1);assert.throws(()=>C.freeze(x.records,x.results,end,lock),/凍結日/);
 const small=fixture("2026-01-01",5);assert.throws(()=>C.freeze(small.records,small.results,end,lock),/HOLD/);
});
test("only future records, paired intervals, deterministic report and no training reuse",()=>{
 const t=fixture("2026-01-01",60),a=C.freeze(t.records,t.results,end,lock),f=fixture("2026-12-06",30);
 assert.throws(()=>C.evaluate(a,f.records,f.results,lock),/終了/);
 const all=JSON.stringify([...t.rs,...f.rs]),v=C.evaluate(a,all,f.results,after),g=v.groups[0];
 assert.equal(v.recorded,150);assert.equal(v.excluded_outside_window,300);assert.equal(g.status,"PROSPECTIVE_RESEARCH_ONLY");
 assert(g.paired_delta.logloss_C_minus_B.delta<0);assert.equal(g.paired_delta.logloss_C_minus_B.ci95.length,2);
 assert.deepEqual(v,C.evaluate(a,all,f.results,after));
 const early=structuredClone(f.rs);early[0].created_at="2026-12-05T00:00:00Z";early[0].evidence[0].available_at="2026-12-04T12:00+09:00";
 assert.throws(()=>C.evaluate(a,JSON.stringify(early),f.results,after),/凍結前/);
 assert.equal(C.evaluate(a,f.records,f.os.slice(1).join("\n"),after).groups[0].status,"HOLD");
 const small=fixture("2026-12-06",4);assert.equal(C.evaluate(a,small.records,small.results,after).groups[0].status,"HOLD");
});
