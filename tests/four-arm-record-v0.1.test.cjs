"use strict";
function test(C,F,replay){
 let count=0;const ck=(b,m)=>{if(!b)throw Error(m);count++},reject=(f,m)=>{let x=false;try{f()}catch{ x=true }ck(x,m)};
 const id="2027010406010111",h=Array.from({length:12},(_,i)=>({no:i+1,name:"試験馬"+(i+1),odds:i?20+i:1.2})),r={race_id:id,date:"2027-01-04",venue:"中山",name:"中山金杯",grade:"G3",surface:"芝",distance:2000,field_size:12,scheduled_at:"2027-01-04T15:40:00+09:00"},now=Date.parse("2027-01-04T06:39:00.000Z"),cutoff="2027-01-04T06:25:00.000Z",cap="2027-01-04T06:30:00.000Z";
 function hidb(hh=h){const hs=hh.map((v,i)=>({...v,c_rank:i+1,m3_rank:i+1,c_score:i,m3_score:i})),z=replay.RSAAxis8Core.compute({grade:r.grade,field:12,surface:r.surface,name:r.name,ability:{ready:true,activeModel:"C",rows:hs.map(v=>({no:v.no,name:v.name,abilityRank:v.c_rank}))},finish:{ready:true,rows:hs.map(v=>({no:v.no,name:v.name,finishRank:v.m3_rank}))},odds:hs.map(v=>v.no+" "+v.odds).join("\n")});return {schema:"hidb-forward-v1",kind:"prediction",version:z.version,race:Object.fromEntries(Object.entries(r).filter(([k])=>k!=="scheduled_at")),id:"hidb-"+id+"-"+cap,captured_at:cap,scheduled_at:r.scheduled_at,schedule_checked:true,roster_checked:true,generation:1,axis:Number(z.axis.no),tier:z.tier,status:z.status,structure:z.structure,calibrated:z.calibrated,horses:hs,runtime:{number_mapping_confirmed:true,bridge:"hidb-forward-bridge-v1.0",axis8:z.version,annual_scope:"2027-fixed"}};}
 const x={race:r,common:{snapshot_id:"synthetic",cutoff,odds_at:cutoff,odds_source:"試験",schedule_source:"試験",attested:true,horses:h},B:{status:"valid",snapshot_id:"synthetic",completed_at:cap,input_attested:true,hidb:hidb()},C:{status:"valid",snapshot_id:"synthetic",completed_at:cap,model:"synthetic",prompt_id:"draft-test",prompt_status:"prototype_unfrozen",raw_response:"合成記録",independent_attested:true,input_attested:true,sources:[{source:"試験",available_at:cutoff,collected_at:cutoff}],horses:h,probabilities:h.map(v=>({no:v.no,name:v.name,p1:1/12,p2:2/12,p3:3/12})),axis:2},D:{status:"hold",reason:"学習不足"}};
 const doc=records=>({version:C.V,mode:"draft_only",records}),run=(records=[x],t=now)=>C.validate(doc(records),F,replay,t),patch=(k,v)=>({...x,[k]:{...x[k],...v}});
 let y=run().rows[0];ck(y.A.favorite===1&&y.B.reference_axis===1&&y.C.axis===2&&y.C.reference_p3===.25,"same axis comparison");ck(y.D.reference_p3===null&&!y.eligible_for_scoring,"D hold and draft blocked");
 ck(run([]).records===0,"empty");ck(run([{...x,C:{status:"missing",reason:"not collected"}}]).rows[0].C.reference_p3===null,"missing no imputation");ck(run([{...x,B:{status:"hold",reason:"no roster"}}]).rows[0].A.reference_p3===null,"no axis no probability");
 const bad=[
 ["late odds",patch("common",{odds_at:"2027-01-04T06:26:00.000Z"})],
 ["cutoff",patch("common",{cutoff:"2027-01-04T06:24:00.000Z"})],
 ["source missing",patch("common",{odds_source:""})],
 ["bad odds",patch("common",{horses:h.map((v,i)=>i?v:{...v,odds:0})})],
 ["venue",patch("race",{venue:"東京"})],["outside",patch("race",{name:"架空"})],
 ["wrong B input",patch("B",{snapshot_id:"other"})],
 ["B tamper",patch("B",{hidb:{...x.B.hidb,axis:2}})],
 ["B odds",patch("B",{hidb:{...x.B.hidb,horses:x.B.hidb.horses.map((v,i)=>i?v:{...v,odds:2})}})],
 ["B late",patch("B",{completed_at:"2027-01-04T06:40:00.000Z"})],
 ["C late",patch("C",{completed_at:"2027-01-04T06:40:00.000Z"})],
 ["C before cutoff",patch("C",{completed_at:"2027-01-04T06:24:00.000Z"})],
 ["C input",patch("C",{snapshot_id:"other"})],
 ["C no independence",patch("C",{independent_attested:false})],
 ["C not frozen",patch("C",{prompt_status:"frozen"})],
 ["C odds",patch("C",{horses:h.map((v,i)=>i?v:{...v,odds:3})})],
 ["C late evidence",patch("C",{sources:[{source:"late",available_at:cutoff,collected_at:"2027-01-04T06:26:00.000Z"}]})],
 ["C probability sum",patch("C",{probabilities:x.C.probabilities.map((p,i)=>i?p:{...p,p3:.4})})],
 ["C probability order",patch("C",{probabilities:x.C.probabilities.map((p,i)=>i?p:{...p,p1:.5})})],
 ["C incomplete",patch("C",{probabilities:x.C.probabilities.slice(1)})],
 ["C wrong name",patch("C",{probabilities:x.C.probabilities.map((p,i)=>i?p:{...p,name:"違う"})})],
 ["C probability string",patch("C",{probabilities:x.C.probabilities.map((p,i)=>i?p:{...p,p1:"0.083333"})})],
 ["C no raw",patch("C",{raw_response:""})],
 ["C axis out",patch("C",{axis:13})],
 ["D fake probability",{...x,D:{status:"hold",reason:"not fit",p3:.6}}],
 ["D fake valid",{...x,D:{status:"valid"}}],
 ["outcome",{...x,outcome:[1,2,3]}],
 ["nested outcome",patch("B",{hidb:{...x.B.hidb,outcome:{top3:[1,2,3]}}})],
 ["missing with score",{...x,C:{status:"missing",reason:"unknown",probabilities:[]}}]
 ];
 for(const [label,v] of bad)reject(()=>run([v]),label);
 reject(()=>run([x,x]),"duplicate");reject(()=>run([x],Date.parse("2027-01-04T06:20:00.000Z")),"future capture");
 const h2=h.map((v,i)=>i===1?{...v,odds:1.2}:v),tie={...x,common:{...x.common,horses:h2},B:{status:"hold",reason:"odds tie"},C:{...x.C,horses:h2}};
 ck(run([tie]).rows[0].A.favorite===null,"market tie not arbitrarily selected");
 return count;
}
module.exports={test};
if(require.main===module){const fs=require("node:fs"),path=require("node:path"),C=require("../research/four-arm-record-v0.1.cjs"),F=require("../waku-bc-converter/forward-evaluation-v1.cjs"),replay=F.loadReplay(p=>fs.readFileSync(path.join(__dirname,"../waku-bc-converter",p),"utf8"));console.log("four arm draft PASS",test(C,F,replay));}
