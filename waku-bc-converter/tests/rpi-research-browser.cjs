"use strict";
const { chromium }=require("playwright");
const assert=require("node:assert/strict");
const raw=[73.5,12.8,8.2,10.6,5.5,31.7,7,3.9,17.3,12.9,112.7,52.3,6.6,40.9].map((v,i)=>(i+1)+" "+v).join("\n");
const initial={raceDate:"2026-12-12",venue:"京都",raceName:"検証",grade:"G3",surface:"芝",distance:1600,fieldSize:14,going:"良"};
async function state(p,id="fieldSize"){
 return p.evaluate(id=>{
  const e=document.getElementById(id),ancestry=[];
  for(let x=e;x;x=x.parentElement){const c=getComputedStyle(x),r=x.getBoundingClientRect();ancestry.push({id:x.id,tag:x.tagName,open:x.tagName==="DETAILS"?x.open:undefined,hidden:x.hidden,display:c.display,visibility:c.visibility,w:r.width,h:r.height});}
  return {ancestry,scope:document.documentElement.dataset.gradedScope,screen:document.documentElement.dataset.rsaScreen,prodReady:!!window.ProductionDecisionPipelineV1State?.ready,trace:window.__rpiSetupTrace||[]};
 },id);
}
async function edit(p){
 const setup=p.locator("#mpuSetup");
 if(await setup.count() && !(await setup.evaluate(el=>el.open)))await p.locator("#rsaDiagEdit").click();
 await p.locator("#fieldSize").waitFor({state:"visible",timeout:10000});
}
async function run(b,enabled){
 const p=await b.newPage({viewport:{width:390,height:844}});
 const errors=[];p.on("pageerror",e=>{if(String(e.stack).includes("rpi-research-v1"))errors.push(String(e))});
 try{
  await p.addInitScript(()=>{
   window.__rpiSetupTrace=[];
   const proto=HTMLDetailsElement.prototype,desc=Object.getOwnPropertyDescriptor(proto,"open");
   if(desc?.set&&desc.configurable)Object.defineProperty(proto,"open",{...desc,set(v){
    if(this.id==="mpuSetup"&&this.open!==Boolean(v))window.__rpiSetupTrace.push({value:!!v,stack:new Error().stack,scope:document.documentElement.dataset.gradedScope,prodReady:!!window.ProductionDecisionPipelineV1State?.ready});
    return desc.set.call(this,v);
   }});
  });
  if(!enabled)await p.route("**/rpi-research-v1.js*",r=>r.fulfill({status:200,contentType:"application/javascript",body:"/* diagnostic control: RPI omitted */"}));
  await p.goto("http://127.0.0.1:8080/waku-bc-converter/v3.html");
  await p.waitForFunction(()=>window.RSAAddonHealth?.ready&&document.getElementById("mpuSetup"),{},{timeout:30000});
  assert.equal(await p.locator("#rpiResearchPanel").count(),enabled?1:0);
  await p.evaluate(initial=>{for(const [id,v] of Object.entries(initial)){const el=document.getElementById(id);el.value=String(v);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));}},initial);
  const panel=p.locator("#rpiResearchPanel"),result=p.locator("#rpiResearchResult");
  if(enabled){await panel.locator("summary").first().click();await panel.locator("button").click();assert.equal(await result.textContent(),"");}
  await edit(p);
  await p.locator("#oddsPaste").fill(raw);
  if(enabled){await panel.locator("button").click();assert.match(await result.textContent(),/RPI 1 \/ 13/);}
  assert.equal(await p.locator("#oddsPaste").inputValue(),raw);
  assert.equal(await p.locator("#fieldSize").inputValue(),"14");
  await edit(p);
  await p.locator("#oddsPaste").fill("");
  if(enabled)await p.waitForFunction(()=>document.getElementById("rpiResearchResult").textContent==="");
  await p.locator("#oddsPaste").fill(raw);
  if(enabled){await panel.locator("button").click();assert.match(await result.textContent(),/RPI 1 \/ 13/);}
  await p.waitForTimeout(800);
  console.log("BEFORE_HEADCOUNT_EDIT",JSON.stringify({enabled,...await state(p)}));
  await edit(p);
  console.log("AFTER_REOPEN",JSON.stringify({enabled,...await state(p)}));
  await p.locator("#fieldSize").fill("11");
  if(enabled){await p.waitForFunction(()=>document.getElementById("rpiResearchResult").textContent==="");await panel.locator("button").click();assert.equal(await result.textContent(),"");}
  assert.equal(await p.locator("#fieldSize").inputValue(),"11");
  assert.equal(errors.length,0);
  console.log("RPI mobile viewport integration PASS",enabled?"enabled":"control");
 }catch(e){console.error("FAIL_STATE",JSON.stringify({enabled,...await state(p)}));throw e;}finally{await p.close();}
}
(async()=>{const b=await chromium.launch({headless:true});try{await run(b,false);await run(b,true);}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
