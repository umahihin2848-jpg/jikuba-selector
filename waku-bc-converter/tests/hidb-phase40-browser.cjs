const {chromium}=require("playwright");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib"),assert=require("node:assert/strict");
const dir=path.join(__dirname,"..","regression"),manifest=JSON.parse(fs.readFileSync(path.join(dir,"regression-manifest-v1.json"),"utf8"));
(async()=>{const b=await chromium.launch({headless:true});try{
 for(const id of ["tv_shizuoka","october","uzumasa"]){
 const c=manifest.cases.find(x=>x.id===id),r=c.race,p=await b.newPage({viewport:{width:390,height:844}});
 try{
 await p.goto("http://127.0.0.1:8080/waku-bc-converter/v3.html");
 await p.waitForFunction(()=>window.RSAAddonHealth?.ready,{},{timeout:30000});
 await p.evaluate(({r,title})=>{for(const [id,v] of Object.entries({raceDate:r.date,venue:r.venue,raceName:title,grade:r.grade,surface:r.surface,distance:r.distance,fieldSize:r.field,going:r.going})){const e=document.getElementById(id);e.value=String(v);e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));}}, {r,title:c.title});
 if(r.surface==="ダート"&&r.distance>=1800){
 assert.equal(await p.locator("html").getAttribute("data-operation-excluded"),"1");
 assert.equal(await p.evaluate(()=>window.RSAGradedScopeV1.allowed()),true);
 assert.equal(await p.evaluate(()=>window.RSAOperationScopeV1.check("ダート",1800).researchOnly),true);
 }
 assert.equal(await p.locator("html").getAttribute("data-graded-scope"),"research");
 try{await p.locator("#hidb40Panel").waitFor({state:"visible",timeout:5000});}catch(e){console.error("research panel visibility",await p.locator("#hidb40Panel").evaluate(el=>{const a=[];for(let x=el;x;x=x.parentElement)a.push({id:x.id,tag:x.tagName,hidden:x.hidden,display:getComputedStyle(x).display,visibility:getComputedStyle(x).visibility});return a}));throw e;}
 assert(!(await p.locator("#axis8Primary").isVisible()));
 await p.locator("#csvFile").setInputFiles({name:"fixture.csv",mimeType:"text/csv",buffer:zlib.gunzipSync(Buffer.from(fs.readFileSync(path.join(dir,c.fixture),"utf8").trim(),"base64"))});
 await p.waitForFunction(()=>/^\d+行$|^解析済/.test(document.getElementById("csvState")?.textContent||""),{},{timeout:15000});
 await p.locator("#parseCsvBtn").evaluate(el=>el.click());
 await p.waitForFunction(()=>/^解析済\s+\d+頭/.test(document.getElementById("csvState")?.textContent||""),{},{timeout:15000});
 await p.locator("#oddsPaste").fill(c.market.winOdds);
 await p.locator("#applyOddsBtn").evaluate(el=>el.click());
 await p.locator("#analyzeBtn").click();
 await p.waitForFunction(()=>window.RSAAnalysisTransitionState?.status==="ready",{},{timeout:30000});
 assert.equal(await p.evaluate(()=>window.M3PureAbilityState?.activeModel),"v1");
 await p.waitForFunction(n=>document.querySelectorAll("#hidb40Rows tr").length===n,r.field,{timeout:10000});
 if(await p.locator("#hidb40Confirm").isEnabled()){await p.locator("#hidb40Confirm").check();console.log(id,"research result:",await p.locator("#hidb40Output").textContent());}
 else console.log(id,"research hold:",await p.locator("#hidb40Output").textContent());
 const snap=await p.evaluate(()=>window.RSAHIDBNonGradedReadV1?.getSnapshot()??null);
 if(snap?.status==="candidate"){
 assert(await p.locator("#hidb73Axis").isVisible());
 await p.locator("#rsaDiagPartners").click();assert(await p.locator("#hidb63Partners").isVisible());
 await p.locator("#rsaDiagFormation").click();assert(await p.locator("#hidb73FormationBody").isVisible());
 assert(await p.locator("#hidb73FormationBody svg").count()>0);
 }
 assert.equal(await p.evaluate(()=>window.RSAAxis8SnapshotV1?.getSnapshot()??null),null);
 await p.locator("#oddsPaste").fill("");await p.waitForFunction(()=>document.getElementById("oddsPaste").value===""&&!document.getElementById("hidb40Confirm").checked);assert.equal(await p.evaluate(()=>window.RSAHIDBNonGradedReadV1?.getSnapshot()??null),null);assert(await p.locator("#hidb73Axis").evaluate(e=>e.hidden));assert(await p.locator("#hidb63Partners").evaluate(e=>e.hidden));assert(await p.locator("#hidb73Formation").evaluate(e=>e.hidden));
 await p.locator("#grade").selectOption("G2");assert(!(await p.locator("#hidb40Panel").isVisible()));
 await p.locator("#rsaDiagEdit").click();await p.locator("#grade").waitFor({state:"visible"});
 await p.locator("#grade").selectOption(r.grade);assert.equal(await p.locator("#hidb40Rows tr").count(),0);
 await p.locator("#fieldSize").fill("11");assert.equal(await p.locator("html").getAttribute("data-graded-scope"),"blocked");
 assert(await p.locator("#csvCard").isVisible());assert(!(await p.locator("#analyzeBtn").isVisible()));
 console.log("PASS",id);
 }finally{await p.close()}
 }
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
