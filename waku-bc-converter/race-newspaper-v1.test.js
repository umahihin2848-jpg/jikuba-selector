const {test}=require('node:test');
const assert=require('node:assert/strict');
const {modelView,render,candidates,validPred}=require('./race-newspaper-v1.js');
function fixture(){
 const hs=Array.from({length:5},(_,i)=>({no:String(i+1),name:i===0?'A<馬>':'馬'+(i+1),pEscape:0.2,pFront:0.4,ave3f:36.2}));
 const a=hs.map((h,i)=>({...h,abilityRank:i+1,logit:1-i/10}));
 const m=hs.map((h,i)=>({...h,finishRank:i+1,predGap:i/5,score:i/10,sc:[0,1,2,3].map(b=>({band:b,rank:b===0?i+1:5-i,score:b===0?i:5-i,close:0.2}))}));
 const core={meta:{raceName:'テスト',distance:2000,fieldSize:5},analysis:{hs,pred:{p:[.4,.3,.2,.1],set:[0,1]},f:{}}};
 return {core,ability:{ready:true,rows:a},finish:{ready:true,rows:m},axis:{status:'candidate',axis:hs[0]},market:{axis:hs[0],axisCal:.58},m3Calibration:{rows:m.map(x=>({no:x.no,name:x.name,m3Rank:x.finishRank,predGap:x.predGap,m3p3:.6}))}};
}
test('scenario probabilities preserved, three partners exclude the same axis, order changes',()=>{
 const v=modelView(fixture());assert.equal(v.main,0);assert.deepEqual(v.scores.map(s=>s.prob),[.4,.3,.2,.1]);assert.deepEqual(v.scores[0].rows.map(x=>x.h.no),['2','3','4']);assert.deepEqual(v.scores[1].rows.map(x=>x.h.no),['5','4','3']);assert.equal(v.axisP,.58);assert.equal(v.m3P,.6);
 const html=render(v);assert.match(html,/58\.0%/);assert.match(html,/60\.0%/);assert.match(html,/A&lt;馬&gt;/);assert.doesNotMatch(html,/A<馬>/);assert.equal((html.match(/class="rnScenario"/g)||[]).length,4);assert.match(html,/シナリオ条件付き複勝率：未検証/);
});
test('market mismatch and pre race odds do not display finalized probability',()=>{
 let f=fixture();f.market.axis={no:'2',name:'馬2'};assert.equal(modelView(f).axisP,null);f=fixture();f.axis.status='pre';assert.equal(modelView(f).axisP,null);
});
test('skip still displays newspaper but no formal axis or partner list mislabeled',()=>{
 const f=fixture();f.axis.status='skip';const v=modelView(f);assert.equal(v.axis,null);assert.equal(v.axisP,null);assert.match(render(v),/シナリオ上位 3頭（軸未確定）/);
});
test('incomplete finish or mismatched horse suppresses candidates; invalid probability fails',()=>{
 const f=fixture();f.finish.rows[0].name='different';const v=modelView(f);assert.equal(v.scores[0].rows.length,0);assert.equal(v.m3P,null);assert.equal(validPred({p:[.4,.4,.4,.4]}),false);
});
test('duplicate horses fail closed; tied boundary indicated',()=>{
 const f=fixture();f.finish.rows[4].sc[0].score=f.finish.rows[3].sc[0].score;const v=modelView(f);assert.equal(v.scores[0].tie,true);f.core.analysis.hs[0].no='2';assert.equal(modelView(f),null);
});
