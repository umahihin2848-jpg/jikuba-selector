'use strict';
const assert=require('node:assert/strict');
const c=require('./rpi-research-v1.js');
const fixtures=[{"od":[73.5,12.8,8.2,10.6,5.5,31.7,7,3.9,17.3,12.9,112.7,52.3,6.6,40.9],"pl":0.2441184152055404,"pred":0.2977196083449125,"rpi":1},{"od":[5.3,32.4,84.9,110.7,12.8,3.7,238,7.2,15,18.6,2.9,17.2],"pl":0.1822370098020516,"pred":0.2308207045141309,"rpi":7},{"od":[93,5.8,37.3,65.6,93.1,7,21.9,123.1,94.7,29.2,194.6,343.8,11.2,5.1,2],"pl":0.1302770461903739,"pred":0.1661579093650159,"rpi":13}];
for(const f of fixtures){const x=c.compute({grade:'G3',surface:'芝',venue:'京都',raceName:'テスト',field:f.od.length,odds:f.od.map((o,i)=>`${i+1} ${o}`).join('\n')});assert.equal(x.ready,true);assert.equal(x.rpi,f.rpi);assert.ok(Math.abs(x.pl-f.pl)<1e-12);assert.ok(Math.abs(x.pred-f.pred)<1e-12);}
for(const [i,v] of c.cuts.entries()){assert.equal(c.classify(v),12-i);assert.equal(c.classify(v-1e-10),13-i);}
assert.equal(c.compute({grade:'2勝'}).ready,false);assert.equal(c.bands.reduce((s,b)=>s+b.n,0),1000);
console.log('RPI fixture tests passed');
