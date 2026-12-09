"use strict";
const { chromium }=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({headless:true});
 try{
 const p=await b.newPage({viewport:{width:390,height:844}});
 const errors=[];p.on("pageerror",e=>{if(String(e.stack).includes("rpi-research-v1"))errors.push(String(e))});
 await p.goto("http://127.0.0.1:8080/waku-bc-converter/v3.html");
 await p.waitForFunction(()=>window.RSAAddonHealth?.ready&&window.RSARPIResearchV1);
 const panel=p.locator("#rpiResearchPanel"),result=p.locator("#rpiResearchResult");
 assert.equal(await panel.count(),1);
 await p.evaluate(()=>{for(const [id,v] of Object.entries({raceDate:"2026-12-12",venue:"京都",raceName:"検証",grade:"G3",surface:"芝",distance:1600,fieldSize:14,going:"良"})){const el=document.getElementById(id);el.value=String(v);el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));}});
 await panel.locator("summary").first().click();
 await panel.locator("button").click();
 assert.equal(await result.textContent(),"");
 const raw=[73.5,12.8,8.2,10.6,5.5,31.7,7,3.9,17.3,12.9,112.7,52.3,6.6,40.9].map((v,i)=>(i+1)+" "+v).join("\n");
 await p.locator("#oddsPaste").fill(raw);
 await panel.locator("button").click();
 assert.match(await result.textContent(),/RPI 1 \/ 13/);
 assert.equal(await p.locator("#oddsPaste").inputValue(),raw);
 assert.equal(await p.locator("#fieldSize").inputValue(),"14");
 await p.locator("#oddsPaste").fill("");
 await p.waitForFunction(()=>document.getElementById("rpiResearchResult").textContent==="");
 await p.locator("#oddsPaste").fill(raw);
 await panel.locator("button").click();
 assert.match(await result.textContent(),/RPI 1 \/ 13/);
 await p.locator("#fieldSize").fill("11");
 await p.waitForFunction(()=>document.getElementById("rpiResearchResult").textContent==="");
 await panel.locator("button").click();
 assert.equal(await result.textContent(),"");
 assert.equal(errors.length,0);
 console.log("RPI mobile viewport integration PASS");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
