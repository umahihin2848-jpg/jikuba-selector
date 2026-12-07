function test(read){
 const w={},r={};new Function("window",read("axis8-primary-v1.js"))(w);new Function("window",read("hidb-nongraded-research-v1.js"))(r);const P=w.RSAAxis8Core,R=r.RSAHIDBNonGradedV1;
 let count=0;const ck=(x,label)=>{if(!x)throw Error(label);count++};
 const n=14,rows=Array.from({length:n},(_,i)=>({no:String(i+1),name:"test"+i,abilityRank:i+1})),finish={ready:true,rows:rows.map(h=>({...h,finishRank:h.abilityRank}))};
 const input={grade:"OP",field:n,surface:"芝",name:"test",ability:{ready:true,activeModel:"v1",rows},finish,odds:rows.map((h,i)=>h.no+" "+(2.5+i*5)).join("\n")};
 for(const grade of ["OP","L","3勝","G1","G2","G3","2勝","1勝","other"]){const i={...input,grade},z=R.compute(i),ok=["OP","L","3勝"].includes(grade);ck(z.ready===ok,grade);if(ok){ck(z.calibrated.every((p,k)=>Math.abs(p-P.cal(z.raw[k],grade,n,k))<1e-14),"cal");ck(P.compute(i).status==="out","production isolation");ck(R.compute({...i,ability:{...i.ability,activeModel:"C"}}).status==="hold","C");ck(R.compute({...i,odds:""}).status==="hold","odds");ck(R.compute({...i,name:"障害"}).status==="out","obstacle");ck(R.compute({...i,field:11}).status==="out","field");ck(R.compute({...i,ability:{...i.ability,leaderAmbiguous:true}}).status==="hold","tie");}}
 // Provisional selection is separate from final odds-based calibration.
 for(const [grade,activeModel,core] of [["G1","C",P],["3勝","v1",R]]){
  const i={...input,grade,ability:{...input.ability,activeModel},odds:""};
  const pre=w.RSAPreOddsScreenV1.evaluate(core.preliminary(i));
  ck(pre.state==="candidate"&&pre.axis.no==="1","no odds candidate "+grade);
  const reverse={...i,finish:{...finish,rows:rows.map(h=>({...h,finishRank:n+1-h.abilityRank}))}};
  ck(w.RSAPreOddsScreenV1.evaluate(core.preliminary(reverse)).state==="skip","no intersection skip "+grade);
  ck(w.RSAPreOddsScreenV1.evaluate(core.preliminary({...i,ability:{...i.ability,leaderAmbiguous:true}})).state==="skip","tie skip "+grade);
  ck(!core.compute(i).ready,"no fake final result "+grade);
 }
 const html=read("v3.html"),guard=html.slice(html.indexOf('(function(){\n "use strict";\n const d=document'),html.indexOf('</script>\n<script src="shape-core-v2.js'));
 const el={},listeners={},dl={},wl={};const mk=()=>({value:"",checked:false,hidden:false,disabled:false,files:[],children:[],addEventListener(e,fn){(this.events??={})[e]=fn},replaceChildren(){this.children=[]},append(x){this.children.push(x)}});
 const get=id=>el[id]??(el[id]=mk());const D={getElementById:get,readyState:"complete",documentElement:{dataset:{}},createElement:mk,addEventListener(e,fn){(dl[e]??=[]).push(fn)}};
 const root={document:D,addEventListener(e,fn){(wl[e]??=[]).push(fn)},RSAAnnualScope2027:{check:()=>({ok:false})}};
 // The month selector has no schedule list in this mock.
 get("annual2027Month");root.RSAAnnualScope2027=null;
 new Function("window",read("operation-scope-v1.js"))(root);
 new Function("window","document",guard)(root,D);
 root.RSAPreOddsScreenV1=w.RSAPreOddsScreenV1;new Function("window",read("hidb-nongraded-research-v1.js"))(root);
 const emit=(map,e,arg)=>{for(const f of map[e]||[])f(arg)};
 const change=(id,value)=>{get(id).value=String(value);emit(wl,"change",{target:{id}});emit(dl,"change",{target:{id}})};
 for(const [id,v] of Object.entries({raceDate:"2026-10-11",venue:"東京",raceName:"test",grade:"OP",fieldSize:n,surface:"芝",distance:1600,going:"良",oddsPaste:input.odds}))change(id,v);
 ck(D.documentElement.dataset.gradedScope==="research","research scope");ck(!get("hidb40Panel").hidden,"panel visible");
 get("csvFile").files=[{}];emit(dl,"change",{target:{id:"csvFile"}});
 root.RSAAnalysisTransitionState={status:"running",generation:1,startedWall:100};emit(wl,"rsa-analysis-start");
 root.RSAAnalysisTransitionState.status="ready";root.MobileAnalysisCoreState={ready:true,generation:1,meta:{date:"2026-10-11",venue:"東京",raceName:"test",grade:"OP",fieldSize:n,surface:"芝",distance:1600,going:"良"}};root.M3PureAbilityState={...input.ability,at:101};root.Finish600State={...finish,generation:1,at:101};emit(wl,"rsa-analysis-complete");
 ck(root.RSAHIDBNonGradedReadV1.getPreview().state==="candidate","provisional axis before confirm");ck(get("hidb40Output").textContent.includes("軸候補（事前）"),"provisional visible");ck(root.RSAHIDBNonGradedReadV1.getSnapshot()===null,"no unconfirmed snapshot");
 ck(get("hidb40Rows").children.length===n,"all horses");ck(!get("hidb40Confirm").disabled,"confirm enabled");get("hidb40Confirm").checked=true;get("hidb40Confirm").events.change();ck(get("hidb40Output").textContent.includes("研究判定"),"research verdict");ck(!root.RSAAxis8PrimaryState,"no production state");
 change("oddsPaste",input.odds.replace("2.5","3.0"));ck(!get("hidb40Confirm").checked,"odds invalidation");ck(!get("hidb40Output").textContent.includes("研究判定"),"no stale verdict");
 change("grade","G2");ck(get("hidb40Panel").hidden&&D.documentElement.dataset.gradedScope==="open","graded isolated");change("grade","OP");ck(get("hidb40Rows").children.length===0&&get("hidb40Confirm").disabled,"no stale roster");
 change("surface","ダート");change("distance",1800);ck(D.documentElement.dataset.gradedScope==="research"&&!get("hidb40Panel").hidden&&D.documentElement.dataset.operationExcluded==="1","dirt1800 research only");change("distance",1700);ck(D.documentElement.dataset.gradedScope==="research"&&!get("hidb40Panel").hidden,"dirt1700 restored");change("fieldSize",11);ck(D.documentElement.dataset.gradedScope==="blocked"&&get("hidb40Panel").hidden,"11 blocked");change("fieldSize",14);change("grade","2勝");ck(D.documentElement.dataset.gradedScope==="blocked","2win blocked");
 let blocked=false;emit(wl,"click",{target:{closest:()=>({id:"analyzeBtn"})},preventDefault(){blocked=true},stopImmediatePropagation(){}});ck(blocked,"analysis blocked");blocked=false;emit(wl,"click",{target:{closest:()=>({id:"parseCsvBtn"})},preventDefault(){blocked=true},stopImmediatePropagation(){}});ck(!blocked,"CSV allowed");
 return count;
}
if(typeof require==="function"){const fs=require("node:fs"),path=require("node:path");console.log("Phase40 PASS",test(p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8")));}
