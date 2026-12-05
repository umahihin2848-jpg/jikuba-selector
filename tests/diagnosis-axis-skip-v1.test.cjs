const fs=require('node:fs');const path=require('node:path');const test=require('node:test');
function testNav(source){
 const assert=(b,m)=>{if(!b)throw Error(m)};
 const nodes=Object.fromEntries(["rsaDiagnosis","rsaDiagStatus","rsaDiagDetail","rsaDiagRace","rsaDiagMeta","rsaDiagFormation","rsaDiagPartners","axis8Result","axis8Confirm","hidb40Output","grade","surface","fieldSize"].map(id=>[id,{value:"",dataset:{},addEventListener(){},querySelector(){return null;}}]));
 nodes.grade.value="G1";nodes.surface.value="芝";nodes.fieldSize.value="16";const callbacks={};
 const w={document:{readyState:"complete",getElementById:id=>nodes[id],addEventListener(){}},addEventListener:(ev,fn)=>callbacks[ev]=fn,requestAnimationFrame:fn=>fn()};
 new Function("window",source)(w);
 const check=(label,state)=>{callbacks["axis8-snapshot-changed"]();assert(nodes.rsaDiagStatus.textContent===label,`${label}: ${nodes.rsaDiagStatus.textContent}`);assert(nodes.rsaDiagnosis.dataset.state===state,state)};
 check("解析待ち","waiting");
 w.RSAAnalysisTransitionState={status:"running",generation:1};check("解析中","waiting");
 w.RSAAnalysisTransitionState.status="ready";check("解析済み・最終判定待ち","waiting");
 w.RSAAxis8PrimaryState={ready:true,tier:"C",reason:"較正3着内確率50%未満"};nodes.axis8Result.querySelector=()=>({});check("C｜見送り","skip");assert(nodes.rsaDiagPartners.disabled,"graded skip gate");
 w.RSAAxis8PrimaryState={ready:false,reason:"軸候補未確定"};nodes.axis8Confirm.checked=true;check("見送り（軸未確定）","waiting");
 nodes.axis8Confirm.checked=false;check("解析済み・最終判定待ち","waiting");
 w.RSAAxis8SnapshotV1={getSnapshot:()=>({generation:1,tier:"A"})};check("A判定","ready");
 nodes.grade.value="OP";w.RSAHIDBNonGradedReadV1={getSnapshot:()=>({generation:1,tier:"C",status:"skip",axis:2})};check("研究｜C｜見送り","skip");assert(!nodes.rsaDiagPartners.disabled,"research reference remains accessible");
 w.RSAHIDBNonGradedReadV1={getSnapshot:()=>null};nodes.hidb40Output.textContent="上位順位の同点：構造判定保留";check("研究｜見送り（軸未確定）","waiting");
 nodes.hidb40Output.textContent="能力一致構造：A1｜馬番・馬名・全頭オッズを確認してください。";check("解析済み・最終判定待ち","waiting");
 nodes.fieldSize.value="10";check("対象条件を確認","scope");
 return 11;
}
test('diagnosis: skip, waiting, candidate and research reference remain distinct',()=>testNav(fs.readFileSync(path.join(__dirname,'../waku-bc-converter/diagnosis-navigation-v1.js'),'utf8')));
