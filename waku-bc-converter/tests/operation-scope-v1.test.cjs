"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const dir=path.resolve(__dirname,".."),read=p=>fs.readFileSync(path.join(dir,p),"utf8");
const w={};vm.runInNewContext(read("operation-scope-v1.js"),{window:w});
const P=w.RSAOperationScopeV1;
for(const [s,d,ok,pending] of [["芝",1800,true],["芝",3200,true],["ダート",1200,true],["ダート",1400,true],["ダート",1600,true],["ダ",1700,true],["ダート",1799,true],["ダート",1800,true,false],["ダ",1900,true,false],["ダート",2100,true,false],["ダート","",false,true],["ダート","bad",false,true],["ダート","１８００",true,false]]){
 const r=P.check(s,d);assert.equal(r.ok,ok);if(pending!==undefined&&!ok)assert.equal(r.pending,pending);assert.equal(!!r.researchOnly,["ダ","ダート"].includes(s)&&Number(String(d).normalize("NFKC"))>=1800);
}
const html=read("v3.html"),script=html.match(/<script>\s*\(function\(\)\{\s*"use strict";\s*const d=document,[\s\S]*?window\.RSAGradedScopeV1=Object\.freeze[\s\S]*?<\/script>/);
assert.ok(script,"inline gate present");
const elems=Object.fromEntries(Object.entries({grade:"G3",surface:"ダート",raceName:"架空S",raceDate:"2027-01-01",fieldSize:"16",distance:"1800",gradedScopeNotice:""}).map(([k,v])=>[k,{value:v,textContent:""}]));
const handlers={};const doc={documentElement:{dataset:{}},getElementById:id=>elems[id],addEventListener(){}};
w.RSAAnnualScope2027={check:()=>({ok:true})};w.addEventListener=(e,fn)=>{(handlers[e]??=[]).push(fn)};
vm.runInNewContext(script[0].replace(/^<script>/,"").replace(/<\/script>$/,""),{window:w,document:doc});
const S=w.RSAGradedScopeV1;
assert.equal(S.allowed(),true);assert.equal(doc.documentElement.dataset.gradedScope,"open");
assert.equal(doc.documentElement.dataset.operationExcluded,"1");assert.match(elems.gradedScopeNotice.textContent,/1800m以上/);
function change(d){elems.distance.value=String(d);for(const fn of handlers.input||[])fn({target:{id:"distance"}});}
function click(id){let prevented=false,stopped=false;for(const fn of handlers.click||[])fn({target:{closest:()=>({id})},preventDefault(){prevented=true},stopImmediatePropagation(){stopped=true}});return [prevented,stopped];}
for(const id of ["analyzeBtn","applyOddsBtn"])assert.deepEqual(click(id),[false,false]);assert.deepEqual(click("saveBtn"),[true,true]);
change(1700);assert.equal(S.allowed(),true);assert.equal(doc.documentElement.dataset.gradedScope,"open");assert.equal(doc.documentElement.dataset.operationExcluded,"0");assert.deepEqual(click("analyzeBtn"),[false,false]);
change(1800);assert.equal(S.allowed(),true);assert.equal(doc.documentElement.dataset.operationExcluded,"1");elems.surface.value="芝";S.sync();assert.equal(S.allowed(),true);
elems.surface.value="ダート";elems.grade.value="OP";S.sync();assert.equal(S.allowed(),true);assert.equal(doc.documentElement.dataset.gradedScope,"research");change(1400);assert.equal(doc.documentElement.dataset.gradedScope,"research");assert.deepEqual(click("saveBtn"),[true,true]);
assert.ok(html.indexOf('src="operation-scope-v1.js')<html.indexOf("window.RSAGradedScopeV1=Object.freeze"));
assert.ok(html.indexOf('id="qePanel"')>html.indexOf("</main>"));
for(const p of ["axis8-primary-v1.js","hidb-nongraded-research-v1.js","hidb-forward-bridge-v1.js","diagnosis-navigation-v1.js"])assert.match(read(p),/RSAOperationScopeV1\?\.check/);
assert.match(read("race-cap-2027-v1.js"),/"raceDate","raceName","grade","surface","distance"/);
console.log("Operation scope boundaries, actual inline UI gate, click interception, distance reset and wiring PASS");
