const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm');
const base=path.join(__dirname,'../waku-bc-converter');
const script=path.join(base,'axis-top3-policy-20261221r15.js');
const P=require(script),old=require(path.join(base,'axis-top3-policy-20261221r14.js'));
const model=require(path.join(base,'data/position_risk_runtime_v2.json'));
const meta={date:'2026-12-21',venue:'中山',raceName:'検証レース',grade:'G1',surface:'芝',distance:1600,fieldSize:12,going:'良'};
const make=(n,reverse=false)=>{
 const ability={ready:true,activeModel:'C',rows:Array.from({length:n},(_,i)=>({no:i+1,name:'テスト馬'+(i+1),abilityRank:i+1,logit:-(i<9?i*.07:i===9?.95:i===10?1.3:1.7+(i-11)*.2),histN:i===2?0:i===1?1:3,contextPairN:i===4?0:1,eloTotal:3,eloMatched:i===5?2:3}))};
 const finish={ready:true,rows:Array.from({length:n},(_,i)=>({no:i+1,name:'テスト馬'+(i+1),finishRank:reverse?n-i:i+1,score:reverse?n-i:i+1}))};
 return {ability,finish};
};
for(const [i,g] of P.ABILITY_C_GAP_LIMITS.entries()){
 assert.equal(P.abilityGapTier(g),["A","B","C"][i]);
 assert.equal(P.abilityGapTier(g+1e-10),["B","C","D"][i]);
}
assert.equal(P.abilityGapTier(0),"A");assert.equal(P.abilityGapTier(null),null);assert.equal(P.abilityGapTier(NaN),null);
for(const n of [12,18]){
 const {ability,finish}=make(n,true),before=JSON.stringify({ability,finish});
 assert.deepEqual(P.fullRanks(ability,finish,n).map(r=>[r.no,r.ar,r.mr]),Array.from({length:n},(_,i)=>[i+1,i+1,n-i]));
 const result=P.fullRanks(ability,finish,n);
 assert.equal(result[8].tier,"A");assert.equal(result[9].tier,"B");assert.equal(result[10].tier,"C");assert.equal(result[11].tier,"D");
 assert.equal(result[2].tier,"insufficient");assert.equal(result[1].historyN,1);
 assert.equal(result[4].contextMissing,true);assert.equal(result[5].eloPartial,true);
 assert(P.fullRanks({...ability,activeModel:"v1"},finish,n).every(r=>r.tier===null&&r.gap===null));
 assert(P.fullRanks({...ability,rows:ability.rows.map((r,i)=>i?r:{...r,logit:null})},finish,n).every(r=>r.tier===null&&r.gap===null));
 assert.equal(JSON.stringify({ability,finish}),before);
 assert.equal(P.fullRanks({...ability,rows:ability.rows.slice(1)},finish,n).length,0);
 assert.equal(P.fullRanks(ability,{...finish,rows:finish.rows.map((r,i)=>i? r:{...r,name:'別の馬'})},n).length,0);
 assert.equal(P.fullRanks(ability,{...finish,rows:finish.rows.map((r,i)=>i? r:{...r,finishRank:2})},n).length,0);
 assert.deepEqual(P.evaluate({meta:{...meta,fieldSize:n},ability,finish,model}),old.evaluate({meta:{...meta,fieldSize:n},ability,finish,model}));
}
// Exercise the actual browser controller with a small DOM/event double.
// CSS layout and Safari rendering still need a real-browser check.
class El {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.style={setProperty:(k,v)=>this.style[k]=v};this.hidden=false;this.value='';this.checked=false;this.handlers={};}
 append(...els){for(const e of els){if(e.parentElement){const p=e.parentElement;p.children=p.children.filter(x=>x!==e)}e.parentElement=this;this.children.push(e)}}
 replaceChildren(...els){for(const e of this.children)e.parentElement=null;this.children=[];this.append(...els);}
 insertAdjacentElement(where,e){assert.equal(where,'afterend');const p=this.parentElement;if(e.parentElement){const old=e.parentElement;old.children=old.children.filter(x=>x!==e)}e.parentElement=p;p.children.splice(p.children.indexOf(this)+1,0,e)}
 get nextElementSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)+1]||null;}
 addEventListener(k,v){this.handlers[k]=v;}
 setAttribute(k,v){this.attrs[k]=v}
 get textContent(){return (this.text||'')+this.children.map(e=>e.textContent).join('')}
 set textContent(v){this.text=String(v);this.replaceChildren()}
}
const main=new El('main'),docEvents={},events={},tasks=[],fields={raceDate:meta.date,venue:meta.venue,raceName:meta.raceName,grade:meta.grade,surface:meta.surface,distance:meta.distance,fieldSize:'12',going:meta.going,oddsPaste:''};
const all=(node,tag)=>[...(node.tagName===tag?[node]:[]),...node.children.flatMap(e=>all(e,tag))],lookup=(node,id)=>node.id===id?node:node.children.map(e=>lookup(e,id)).find(Boolean);
for(const [id,value] of Object.entries(fields)){const e=new El('input');e.id=id;e.value=value;main.append(e)}
for(const id of ['csvFile','analyzeBtn']){const e=new El('input');e.id=id;main.append(e)}
const D={readyState:'complete',documentElement:new El('html'),createElement:t=>new El(t),createTextNode:t=>{const e=new El('#text');e.text=t;return e;},getElementById:id=>lookup(main,id),querySelector:s=>s==='main.view'?main:null,addEventListener:(k,fn)=>docEvents[k]=fn};
const W={document:D,requestAnimationFrame:fn=>{tasks.push(fn)},addEventListener:(k,fn)=>events[k]=fn,fetch:async()=>({ok:true,json:async()=>model}),setTimeout:()=>1,clearTimeout:()=>{},ShapeCore:{parseCSV:()=>[],decode:()=>'',rowsToObjects:()=>W.fixtureHistory},FileReader:class{readAsArrayBuffer(){this.result=new ArrayBuffer(0);this.onload()}}};
vm.runInNewContext(fs.readFileSync(script,'utf8'),{window:W,Date,console});
const flush=()=>{while(tasks.length)tasks.shift()()};
const css=fs.readFileSync(path.join(base,'v3.html'),'utf8');
assert(css.includes('axis-top3-policy-20261221r15.js'));
assert(css.includes('#axisTop3AxisBody > :not(#axisTop3Output):not(#axisTop3Ranks)'));
(async()=>{
 await new Promise(resolve=>setImmediate(resolve));
 flush();
 for(const [n,reverse] of [[12,false],[18,true]]){
  const states=make(n,reverse),m={...meta,fieldSize:n};
  D.getElementById('fieldSize').value=String(n);
  D.getElementById('csvFile').files=[{arrayBuffer:async()=>new ArrayBuffer(0)}];
  const dates=['2026-11-21','2026-10-21'];
  const rows=states.ability.rows.flatMap(h=>dates.map((d,i)=>({'馬名':h.name,'日付':d,'開催':'中山','芝・ダート':'芝','距離':'1600','頭数':String(n),'着順':'1','年齢':'4','異常コード':'0','レースID(新)':d.replace(/-/g,'')+'06050101','1角':'2','何走前':String(i+1),'何走目':String(6-i)})));
  W.fixtureHistory={rows,headers:Object.keys(rows[0])};
  const g=(W.RSAAnalysisTransitionState?.generation||0)+1,at=Date.now();
  W.RSAAnalysisTransitionState={status:'running',generation:g,startedWall:at};
  events['rsa-analysis-start']();
  W.MobileAnalysisCoreState={ready:true,generation:g,meta:m};
  W.M3PureAbilityState={...states.ability,at};
  W.Finish600State={...states.finish,generation:g,at};
  W.RSAAnalysisTransitionState.status='ready';
  await events['rsa-analysis-complete']();flush();
  const h=D.getElementById('axisTop3Ranks'),table=all(h,'tbody')[0];
  assert.equal(h.hidden,false);assert.equal(table.children.length,n);
  assert.deepEqual(table.children[0].children.map(e=>e.textContent),['1番 テスト馬1','1位','A差 0.000',(reverse?n:1)+'位']);
  assert.deepEqual(table.children[n-1].children.map(e=>e.textContent),[n+'番 テスト馬'+n,n+'位','D差 '+(1.7+(n-12)*.2).toFixed(3),(reverse?1:n)+'位']);
  assert.equal(W.RSAAxisTop3State.status,reverse?'skip':'pre');
  if(reverse)assert.equal(D.getElementById('axisTop3Panel').dataset.compactSkip,'1');
  assert.equal(all(h,'thead')[0].children[0].children[1].textContent,'Ability C');
  assert.equal(table.children[8].children[2].textContent,'A差 0.560');
  assert.equal(table.children[2].children[2].textContent,'不足差 0.140');
  assert(table.children[1].children[0].textContent.includes('高位1走'));
  assert(table.children[4].children[0].textContent.includes('比較対戦なし'));
  assert(table.children[5].children[0].textContent.includes('Elo一部未照合'));
  const sort=all(h,'button');sort[1].handlers.click();
  assert.equal(all(h,'tbody')[0].children[n-1].children[2].textContent,'不足差 0.140');
  assert.equal(all(h,'button')[1].attrs['aria-pressed'],'true');
  all(h,'button')[0].handlers.click();assert.equal(all(h,'tbody')[0].children[2].children[2].textContent,'不足差 0.140');
 }
 W.M3PureAbilityState.rows[0].abilityTieSize=2;events['m3-pure-ability-ready']();flush();
 assert(D.getElementById('axisTop3Ranks').textContent.includes('1位※'));
 W.M3PureAbilityState.activeModel='v1';events['m3-pure-ability-ready']();flush();
 assert(D.getElementById('axisTop3Ranks').textContent.includes('Ability C未成立'));
 assert(all(D.getElementById('axisTop3Ranks'),'tbody')[0].children.every(r=>r.children[2].textContent==='—'));
 D.getElementById('raceName').value='別レース';docEvents.input({target:D.getElementById('raceName')});flush();
 assert(D.getElementById('axisTop3Ranks').hidden);
 console.log('PASS 12/18 horses, exact tier boundaries, rank 9 A, sparse history, sort, pre/skip, ties, fallback, stale input');
})().catch(e=>{console.error(e);process.exitCode=1});
