const assert=require("node:assert/strict");
const test=require("node:test");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../waku-bc-converter/hidb-axis-frame-view-v1.js"),"utf8"),sandbox);
const evaluate=sandbox.window.RSAPairPopularityCapShadowV1.evaluate;
const rows=Array.from({length:16},(_,i)=>({no:i+1,odds:i+2}));
const tie=(a,b)=>rows.map(r=>({...r,odds:r.no===b?rows[a-1].odds:r.odds}));
for(const [axis,limit] of [[1,9],[2,9],[3,8],[4,7],[5,7]])test("axis "+axis+" cap "+limit,()=>{
 const c=evaluate(axis,rows);assert.equal(c.status,"ready");assert.equal(c.limit,limit);
 assert.equal(rows.filter(r=>c.classify(r.no)==="within").length,limit-1);
 assert.equal(c.classify(axis),"hold");assert.equal(c.classify(limit+1),"outside");
});
test("axis outside the study range",()=>{const c=evaluate(6,rows);assert.equal(c.status,"axis-out");assert.equal(c.classify(1),"outside")});
test("same-cap ties are allowed",()=>{assert.equal(evaluate(1,tie(1,2)).limit,9);assert.equal(evaluate(4,tie(4,5)).limit,7)});
test("axis ties across differing caps remain unresolved",()=>{assert.equal(evaluate(3,tie(3,4)).status,"hold");assert.equal(evaluate(5,tie(5,6)).status,"hold")});
test("partner ties crossing cap remain unresolved",()=>{assert.equal(evaluate(1,tie(9,10)).classify(9),"hold");assert.equal(evaluate(1,tie(9,10)).classify(10),"hold")});
test("incomplete or invalid inputs remain unresolved",()=>{assert.equal(evaluate(1,rows.slice(1)).status,"hold");assert.equal(evaluate(1,rows.map(r=>({...r,odds:NaN}))).status,"hold")});
test("unique pair count equals 25",()=>{const keys=new Set();for(let a=1;a<=5;a++)for(const r of rows)if(evaluate(a,rows).classify(r.no)==="within")keys.add([a,r.no].sort((x,y)=>x-y).join("-"));assert.equal(keys.size,25)});

function element(tag="div"){return {tagName:tag.toUpperCase(),nodeType:1,children:[],dataset:{},hidden:false,open:false,checked:false,value:"",textContent:"",handlers:{},append(...xs){this.children.push(...xs)},replaceChildren(){this.children=[];this.textContent=""},querySelectorAll(){return []},querySelector(){return null},addEventListener(e,fn){this.handlers[e]=fn},scrollIntoView(){this.scrolled=true}}}
function fixture(){
 const ids=["grade","surface","fieldSize","hidbFrameRows","hidbFrameStatus","hidbFrameInput","hidbFrameOdds","hidbFramePair","hidbFrameConfirm","hidbFrameMode","hidbFrameHint","hidbFramePanel","rsaDiagnosis","rsaDiagStatus","rsaDiagDetail","rsaDiagRace","rsaDiagMeta","rsaDiagFormation","rsaDiagPartners","rsaDiagNotice","raceCondCard","hidb40Panel","hidb41Record"];
 const E=Object.fromEntries(ids.map(id=>[id,element()]));E.hidbFramePanel.tagName="DETAILS";E.grade.value="3勝";E.surface.value="ダート";E.fieldSize.value="16";E.hidbFrameMode.value="axis";
 const D={readyState:"complete",getElementById:id=>E[id],createElement:tag=>element(tag),addEventListener(){}},rr=Array.from({length:16},(_,i)=>({no:i+1,name:"馬"+(i+1),odds:i+2,abilityRank:i+1,m3Rank:i+1,m3Top3:.1875,marketTop3:.1875,gap:0}));
 const s={axis:4,grade:"3勝",status:"candidate",valid:true,gen:1},handlers={};
 const root={document:D,addEventListener:(e,fn)=>(handlers[e]??=[]).push(fn),getComputedStyle:()=>({display:"block",visibility:"visible"}),requestAnimationFrame:f=>f(),RSAAnalysisTransitionState:{status:"ready",generation:1},RSAHIDBFieldProfileViewV1:{getComparison:()=>({generation:s.gen,rows:rr,meta:{grade:s.grade}}),revision:()=>0,getProfileSummary:()=>null,mountProfile:()=>false},RSAHIDBNonGradedReadV1:{getSnapshot:()=>s.valid?{generation:s.gen,axis:s.axis,status:s.status,tier:s.status==="skip"?"C":"B",horses:rr}:null},RSAAxis8SnapshotV1:{getSnapshot:()=>({numberMappingConfirmed:true,generation:s.gen,axis:{no:s.axis,name:rr[s.axis-1].name},tier:s.status==="skip"?"C":"B",roster:rr.map(h=>({...h,od:h.odds}))})}};
 for(const name of ["hidb-axis-frame-review-v1.js","hidb-axis-frame-view-v1.js","diagnosis-navigation-v1.js"])vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../waku-bc-converter",name),"utf8"),{window:root});
 const fire=e=>handlers[e]?.forEach(fn=>fn()),texts=x=>[x.textContent,...x.children.flatMap(texts)],has=t=>texts(E.hidbFrameRows).some(x=>x.includes(t));
 return {E,s,root,fire,has};
}
test("non-graded preview and C reference across all supported classes",()=>{const {E,s,fire,has}=fixture();for(const g of ["3勝","OP","L"]){E.grade.value=s.grade=g;s.status="candidate";fire("hidb-nongraded-snapshot-changed");assert.equal(has("上限内の相手候補｜6頭"),true);assert.equal(has("上限外・参考馬｜9頭"),true);assert.equal(E.rsaDiagPartners.disabled,false);s.status="skip";fire("hidb-nongraded-snapshot-changed");assert.equal(has("C見送り"),true);assert.equal(E.rsaDiagPartners.disabled,false)}});
test("confirmed frame odds retain the cap and expose detailed cards",()=>{const {E,s,root,has}=fixture();const af=root.RSAHIDBAxisFrameReviewV1.frames(16)[s.axis-1];E.hidbFrameOdds.value=Array.from({length:8},(_,i)=>Math.min(af,i+1)+" "+Math.max(af,i+1)+" "+(10+i)).join("\n");E.hidbFrameConfirm.checked=true;E.hidbFrameConfirm.handlers.change();assert.equal(has("上限内 6頭"),true);assert.equal(has("馬連上限外｜参考馬"),true);});
test("graded skip and missing non-graded confirmation remain blocked",()=>{const {E,s,fire}=fixture();E.grade.value=s.grade="G1";s.status="skip";fire("axis8-snapshot-changed");assert.equal(E.hidbFrameInput.hidden,true);assert.equal(E.rsaDiagPartners.disabled,true);E.grade.value=s.grade="OP";s.status="candidate";s.valid=false;fire("hidb-nongraded-snapshot-changed");assert.equal(E.hidbFrameInput.hidden,true);});
