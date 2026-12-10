"use strict";
function test(A,C){
 let n=0;const ck=(b,m)=>{if(!b)throw Error(m);n++},reject=(f,m)=>{let x=false;try{f()}catch{ x=true }ck(x,m)};
 const now=Date.parse("2027-01-04T12:00:00+09:00"),after=Date.parse("2027-01-05T12:00:00+09:00"),empty={version:C.V,records:[]},pred={schema:"hidb-forward-v1",records:[]},input={date:"2027-01-04",name:"中山金杯",kind:"pre_skip",reason:"試験",cutoff:"2027-01-04T15:40:00+09:00",attested:true};
 const rep=(p=pred,d=empty,t=now)=>C.report(p,d,A,t);
 ck(rep().registry_total===117,"annual count");ck(rep().counts.today_unconfirmed===2,"today not missing");ck(rep().counts.registry_pending===1,"pending classification");ck(rep(pred,empty,after).counts.missing===2,"past day absence");
 const d=C.register(empty,input,A,now);ck(rep(pred,d,after).counts.pre_skip===1,"pre-skip retained");ck(rep(pred,d,after).counts.missing===1,"one missing");ck(rep(pred,d,after).elapsed_saved_prediction_records===0,"manual not prediction");
 reject(()=>C.register(d,input,A,now),"no overwrite");reject(()=>C.register(empty,input,A,after),"no after cutoff");reject(()=>C.register(empty,input,A,now-86400000),"no prior day");reject(()=>C.register(empty,{...input,attested:false},A,now),"attestation");reject(()=>C.register(empty,{...input,cutoff:"2027-01-04T15:40:00Z"},A,now),"JST");reject(()=>C.register(empty,{...input,name:"架空"},A,now),"not registered");reject(()=>C.register(empty,{...input,kind:"final_skip"},A,now),"no manually fabricated final");
 const id="2027010406010111",cap="2027-01-04T04:00:00.000Z",x={schema:pred.schema,kind:"prediction",version:"axis8-primary-20261125-v1",race:{date:input.date,name:input.name,venue:"中山",grade:"G3",surface:"芝",distance:2000,field_size:12,race_id:id},id:"hidb-"+id+"-"+cap,captured_at:cap,scheduled_at:input.cutoff,schedule_checked:true,roster_checked:true,runtime:{number_mapping_confirmed:true},axis:1,tier:"A",status:"candidate",horses:Array.from({length:12},(_,i)=>({no:i+1,name:"試験馬"+i,odds:2+i}))};
 const p=x=>({schema:pred.schema,records:[x]});
 ck(rep(p(x),d,after).counts.candidate===1,"final candidate supersedes prior pre-skip");ck(rep(p(x),d,after).elapsed_saved_prediction_records===1,"record count");ck(rep(p({...x,tier:"C",status:"skip"}),empty,after).counts.final_skip===1,"final C distinct");
 ck(rep(p({...x,captured_at:"2027-01-04T07:00:00.000Z"}),empty,after).counts.review===1,"post-race rejected");ck(rep(p({...x,race:{...x.race,venue:"東京"}}),empty,after).counts.review===1,"wrong venue");ck(rep(p({...x,race:{...x.race,distance:1800,surface:"ダート"}}),empty,after).counts.review===1,"formal scope");ck(rep({...pred,records:[x,x]},empty,after).counts.review===1,"duplicate review");ck(rep(p({...x,race:{...x.race,name:"架空"}}),empty,after).unmatched.length===1,"unmatched reported");
 const later=C.register(empty,input,A,now+2*3600000);ck(rep(p(x),later,after).counts.review===1,"disposition after final");
 const hold=C.register(empty,{...input,kind:"hold"},A,now);ck(rep(pred,hold,after).counts.hold===1,"hold distinct");
 const out=C.register(empty,{...input,kind:"scope_out"},A,now);ck(rep(pred,out,after).counts.scope_out===1,"scope distinct");ck(rep(p(x),out,after).counts.review===1,"scope contradiction");
 ck(rep(p(x),empty,after).elapsed_record_fraction===.5,"calendar denominator not selected records");
 reject(()=>rep({schema:"hidb-nongraded-forward-v1",records:[]}),"non-graded separate");
 const duplicate={...x,race:{...x.race,name:"京都金杯"}};ck(rep({...pred,records:[x,duplicate]},empty,after).counts.review===2,"both duplicate IDs flagged");
 return n;
}
if(typeof module!=="undefined")module.exports={test};
if(typeof require==="function"&&require.main===module){const fs=require("node:fs"),path=require("node:path"),w={};for(const f of ["annual-scope-2027-v1.js","annual-coverage-v1.js"])new Function("window",fs.readFileSync(path.join(__dirname,"../waku-bc-converter",f),"utf8"))(w);console.log("annual coverage PASS",test(w.RSAAnnualScope2027,w.RSAAnnualCoverageV1));}
