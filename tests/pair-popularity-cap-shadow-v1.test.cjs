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
