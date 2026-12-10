"use strict";
function test(C,replay){
 let count=0;
 const ck=(b,m)=>{if(!b)throw Error(m);count++},throws=(fn,m)=>{let rejected=false;try{fn()}catch{rejected=true}ck(rejected,m)};
 const evalWith=(p,r)=>C.evaluate(p,r,replay);
 const id="2027010406010111";
 function fixture(graded=true,skip=false){
  const schema=graded?"hidb-forward-v1":"hidb-nongraded-forward-v1",grade=graded?"G3":"OP",version=graded?replay.RSAAxis8Core.V:replay.RSAHIDBNonGradedV1.V,key=graded?"c_rank":"v1_rank",score=graded?"c_score":"v1_score";
  const horses=Array.from({length:12},(_,i)=>({no:i+1,name:"test"+i,odds:skip?(i?i+1:50):(i?20+i:1.2),[key]:i+1,m3_rank:12-i,[score]:i,m3_score:i}));
  const race={race_id:id,date:"2027-01-04",venue:"中山",name:graded?"中山金杯":"試験S",distance:2000,field_size:12,grade,surface:"芝"};
  const z=(graded?replay.RSAAxis8Core:replay.RSAHIDBNonGradedV1).compute({grade,field:12,surface:race.surface,name:race.name,ability:{ready:true,activeModel:graded?"C":"v1",rows:horses.map(h=>({no:h.no,name:h.name,abilityRank:h[key]}))},finish:{ready:true,rows:horses.map(h=>({no:h.no,name:h.name,finishRank:h.m3_rank}))},odds:horses.map(h=>h.no+" "+h.odds).join("\n")});
  const captured_at="2027-01-04T04:00:00.000Z";
  return {schema,kind:"prediction",version,race,id:(graded?"hidb-":"hidb-ng-")+id+"-"+captured_at,captured_at,scheduled_at:"2027-01-04T15:00:00+09:00",schedule_checked:true,roster_checked:true,generation:1,axis:Number(z.axis.no),tier:z.tier,status:z.status,calibrated:z.calibrated,structure:z.structure,horses,runtime:graded?{number_mapping_confirmed:true,bridge:"hidb-forward-bridge-v1.0",axis8:version,annual_scope:"2027-fixed"}:{number_mapping_confirmed:true,scope:"nongraded-research",ability:"v1"}};
 }
 const x=fixture(),h=x.horses,d={schema:x.schema,records:[x]},o={race_id:id,verified:true,source:"synthetic",no_dead_heat:true,no_scratches:true,roster:h.map(({no,name})=>({no,name})),top3:[1,2,3]};
 const v=evalWith(d,[o]);ck(v.matched===1&&v.all.races===1,"matched");ck(v.all.market_auc===1&&v.all.ability_rank_auc===1&&v.all.m3_rank_auc===0,"rank AUC");ck(v.all.axis_top3===1&&Math.abs(v.all.axis_calibrated_brier-(1-x.calibrated[2])**2)<1e-12,"axis Brier");ck(v.skip.races===0&&v.skip.axis_top3===null,"empty skip");ck(evalWith(d,[]).pending.length===1,"missing result");ck(Math.abs(C.market(h).reduce((s,z)=>s+z,0)-3)<1e-8,"market total");ck(C.auc([1,1],[1,0])===.5,"tie");
 for(const change of [{verified:false},{no_dead_heat:false},{no_scratches:false},{top3:[1,1,2]},{roster:o.roster.slice(1)},{source:""}])throws(()=>evalWith(d,[{...o,...change}]),"bad result");
 for(const change of [{captured_at:"2027-01-04T07:00:00.000Z"},{version:"other"},{tier:"C"},{horses:h.slice(1)},{horses:h.map(z=>({...z,c_rank:1}))}])throws(()=>evalWith({...d,records:[{...x,...change}]},[o]),"bad prediction");
 throws(()=>evalWith({...d,records:[x,x]},[o]),"duplicate");throws(()=>evalWith(d,[o,o]),"duplicate result");
 const skip=fixture(true,true);ck(evalWith({...d,records:[skip]},[o]).skip.races===1,"skip retained");
 const ng=fixture(false);ck(evalWith({schema:ng.schema,records:[ng]},[o]).matched===1,"separate research schema");
 // Regressions for the 2026-12-10 audit, including pending records.
 const invalid=[
 ["previous day",{captured_at:"2027-01-03T04:00:00.000Z",id:"hidb-"+id+"-2027-01-03T04:00:00.000Z"}],
 ["UTC schedule",{scheduled_at:"2027-01-04T15:00:00Z"}],
 ["venue",{race:{...x.race,venue:"東京"}}],
 ["R13",{race:{...x.race,race_id:"2027010406010113"},id:"hidb-2027010406010113-"+x.captured_at}],
 ["axis",{axis:2}],["calibrated",{calibrated:[.01,.02,.03]}],
 ["annual name",{race:{...x.race,name:"未登録試験レース"}}],
 ["rank strings",{horses:h.map(z=>({...z,c_rank:String(z.c_rank)}))}],
 ["structure",{structure:"A1"}],["id",{id:"wrong"}],
 ["generation",{generation:0}],["mapping",{runtime:{...x.runtime,number_mapping_confirmed:false}}],
 ["score",{horses:h.map((z,i)=>i?z:{...z,c_score:null})}],
 ["formal dirt",{race:{...x.race,surface:"ダート",distance:1800}}],
 ["invalid date",{race:{...x.race,date:"2027-02-30",race_id:"2027023006010111"},scheduled_at:"2027-02-30T15:00:00+09:00",captured_at:"2027-02-30T04:00:00.000Z"}]
 ];
 for(const [label,change] of invalid) throws(()=>evalWith({...d,records:[{...x,...change}]},[]),label);
 const wrongNG={...ng,axis:2};throws(()=>evalWith({schema:ng.schema,records:[wrongNG]},[o]),"NG axis tamper");
 const ngskip=fixture(false,true);ck(evalWith({schema:ng.schema,records:[ngskip]},[o]).skip.races===1,"NG skip");
 return count;
}
if(typeof module!=="undefined")module.exports={test};
if(typeof require==="function"&&require.main===module){const C=require("../forward-evaluation-v1.cjs"),fs=require("node:fs"),path=require("node:path");console.log("forward evaluation PASS",test(C,C.loadReplay(p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8"))));}
