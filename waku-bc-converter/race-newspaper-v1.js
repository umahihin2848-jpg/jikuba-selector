/* Read-only race newspaper. Uses current-generation model outputs; no new
 * probability, scoring coefficient, axis selection or betting policy. */
(function(root){
'use strict';
const BANDS=['強前傾','前傾','平均〜やや後傾','スロー'];
const RANGES=['45未満','45〜49','50〜54','55以上'];
const finite=Number.isFinite;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(x,d=1)=>finite(x)?x.toFixed(d):'—';
const pct=x=>finite(x)&&x>=0&&x<=1?num(x*100,1)+'%':'—';
const name=x=>String(x??'').normalize('NFKC').trim();
const rank=x=>finite(x)?num(x,0)+'位':'—';
const no=x=>String(x?.no??'');
const scenario=(r,b)=>r?.sc?.find(s=>s.band===b);
const same=(a,b)=>no(a)===no(b)&&name(a?.name)===name(b?.name);
function validPred(p){
 return p?.p?.length===4&&p.p.every(x=>finite(x)&&x>=0&&x<=1)&&Math.abs(p.p.reduce((a,b)=>a+b,0)-1)<1e-6;
}
function joinRows(hs,ability,finish,queue,n){
 if(!Array.isArray(hs)||hs.length!==n||new Set(hs.map(no)).size!==n||new Set(hs.map(h=>name(h.name))).size!==n||hs.some(h=>!name(h.name)||!Number.isInteger(+h.no)||+h.no<1||+h.no>n))return [];
 const join=(state,h)=>state?.ready&&Array.isArray(state.rows)&&state.rows.length===n&&new Set(state.rows.map(no)).size===n?state.rows.find(x=>same(x,h)):undefined;
 return hs.map(h=>({h,a:join(ability,h),m:join(finish,h),q:join(queue,h)})).sort((a,b)=>+a.h.no-+b.h.no);
}
function candidates(rows,b,axis){
 if(rows.some(r=>!r.m||!finite(scenario(r.m,b)?.score)||!finite(scenario(r.m,b)?.rank)))return {rows:[],tie:false};
 const list=rows.filter(r=>!axis||!same(r.h,axis)).sort((a,c)=>scenario(a.m,b).score-scenario(c.m,b).score||+a.h.no-+c.h.no);
 return {rows:list.slice(0,3),tie:list.length>3&&Math.abs(scenario(list[2].m,b).score-scenario(list[3].m,b).score)<=1e-12};
}
function modelView({core,ability,finish,queue,axis,market,ranks,m3Calibration}){
 const {meta,analysis}=core||{},p=analysis?.pred;
 if(!meta||!validPred(p))return null;
 const rows=joinRows(analysis.hs,ability,finish,queue,+meta.fieldSize);
 if(!rows.length)return null;
 const ax=axis?.axis&&rows.find(r=>same(r.h,axis.axis));
 const active=['candidate','pre'].includes(axis?.status)&&ax?ax:null;
 const ref=active||null;
 const main=p.p.indexOf(Math.max(...p.p));
 const scores=Array.from({length:4},(_,b)=>({b,prob:p.p[b],...candidates(rows,b,ref?.h),axisScenario:scenario(ref?.m,b)}));
 const rankMap=new Map((ranks||[]).map(r=>[no(r),r]));
 const axisP=active&&axis.status==='candidate'&&market?.axis&&same(market.axis,active.h)&&finite(market.axisCal)&&market.axisCal>=0&&market.axisCal<=1?market.axisCal:null;
 const calRows=m3Calibration?.rows;
 const m3Valid=Array.isArray(calRows)&&calRows.length===rows.length&&rows.every(r=>r.m&&calRows.some(c=>same(c,r.h)&&c.m3Rank===r.m.finishRank&&c.predGap===r.m.predGap&&finite(c.m3p3)&&c.m3p3>=0&&c.m3p3<=1));
 const m3P=ref&&m3Valid?calRows.find(c=>same(c,ref.h))?.m3p3:null;
 return {meta,analysis,rows,main,scores,axis:ref,axisStatus:axis?.status||'hold',axisP,m3P,rankMap,model:ability?.activeModel};
}
function horse(r){return esc(r.h.no)+'番 '+esc(r.h.name)}
function metric(label,value,note){return '<div class="rnMetric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(note?'<small>'+esc(note)+'</small>':'')+'</div>'}
function render(v){
 const {meta:m,analysis:a,rows,main,scores,axis,axisStatus,axisP,m3P,rankMap}=v,f=a.f||{};
 const sc=scores[main],validSet=Array.isArray(a.pred.set)?a.pred.set.filter(i=>Number.isInteger(i)&&i>=0&&i<4):[];
 const escapeRows=[...rows].filter(r=>finite(r.h.pEscape)).sort((a,b)=>b.h.pEscape-a.h.pEscape||+a.h.no-+b.h.no).slice(0,3);
 const axisLabel=axis?horse(axis):axisStatus==='skip'?'見送り（正式な軸なし）':'軸判定待ち';
 const axisProb=finite(axisP)?pct(axisP):'未算出'; const m3Prob=finite(m3P)?pct(m3P):'未算出';
 const meter=scores.map(s=>'<div class="rnPaceRow"><span>'+BANDS[s.b]+(s.b===main?' <b class="rnMainTag">本線</b>':'')+'<small>RPCI '+RANGES[s.b]+'</small></span><div class="rnTrack" role="meter" aria-label="'+BANDS[s.b]+'の予測確率" aria-valuenow="'+num(s.prob*100,2)+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+num(s.prob*100,2)+'%"></i></div><b>'+pct(s.prob)+'</b></div>').join('');
 const table=rows.map(r=>{
  const h=r.h,k=rankMap.get(no(h)),q=r.q,t=r.m,s=scenario(t,main);
  return '<tr><th scope="row"><b>'+horse(r)+'</b>'+(axis&&same(h,axis.h)?'<small>軸候補</small>':'')+'</th><td>'+rank(r.a?.abilityRank)+'<small>raw '+num(r.a?.logit,3)+'</small>'+(k?.tier?' <small>'+esc(k.tier==='insufficient'?'履歴不足':k.tier)+'</small>':'')+'</td><td>'+rank(t?.finishRank)+'<small>'+num(t?.score,2)+'秒</small></td><td>'+esc(q?.validated&&finite(q.expectedRank)?num(q.expectedRank,1)+'番手':'—')+'</td><td>'+pct(h.pEscape)+' / '+pct(h.pFront)+'</td><td>'+num(h.ave3f,2)+'</td><td>'+num(t?.predGap,2)+'</td><td>'+rank(s?.rank)+'</td>'+[0,1,2,3].map(b=>'<td>'+rank(scenario(t,b)?.rank)+'</td>').join('')+'</tr>';
 }).join('');
 const details=scores.map(s=>{
  const horses=s.rows.map((r,i)=>{
   const x=scenario(r.m,s.b),tier=rankMap.get(no(r.h))?.tier;
   return '<li><div class="rnHorse"><b>'+horse(r)+'</b><span>M4 '+rank(x.rank)+'</span></div><small>Ability '+rank(r.a?.abilityRank)+(tier&&tier!=='insufficient'?'・'+esc(tier):'')+' ／ M3 '+rank(r.m?.finishRank)+' ／ 初角 '+(r.q?.validated&&finite(r.q.expectedRank)?num(r.q.expectedRank,1)+'番手':'—')+'</small><div class="rnMath">残600m差 '+num(r.m.predGap,2)+'秒 − 詰める推定 '+num(x.close,2)+'秒 ＝ '+num(x.score,2)+'秒</div></li>';
  }).join('');
  return '<details '+(s.b===main?'open':'')+' class="rnScenario"><summary><span>'+BANDS[s.b]+' <small>RPCI '+RANGES[s.b]+'</small></span><strong>'+pct(s.prob)+'</strong></summary><div class="rnScenarioBody"><div class="rnAxisScenario"><b>'+(axis?'軸 '+horse(axis):'正式な軸なし')+'</b><span>展開別順位 '+rank(s.axisScenario?.rank)+'</span><small>シナリオ条件付き複勝率：未検証・未算出</small>'+(s.axisScenario&&axis?'<small>残600m差 '+num(axis.m?.predGap,2)+'秒 − 詰める推定 '+num(s.axisScenario.close,2)+'秒 ＝ '+num(s.axisScenario.score,2)+'秒</small>':'')+'</div><h4>'+(axis?'相手参考候補 3頭':'シナリオ上位 3頭（軸未確定）')+'</h4>'+(horses?'<ol>'+horses+'</ol>':'<p>全頭の展開別計算が揃うまで保留。</p>')+(s.tie?'<p class="rnNote">3頭目と次点が同点のため、馬番順の表示です。優劣は未確定です。</p>':'')+'</div></details>';
 }).join('');
 return '<header class="rnMast"><div class="rnKicker">レース新聞 · 展開分析</div><h2>'+esc(m.raceName||'対象レース')+'</h2><p>'+esc(m.date)+'　'+esc(m.venue)+' '+esc(m.surface)+esc(m.distance)+'m　'+esc(m.grade)+'　'+esc(m.fieldSize)+'頭　'+esc(m.going||'馬場未入力')+'</p></header>'+
 '<div class="rnSection"><h3>展開の見立て</h3><div class="rnHeadline"><div><small>最有力ペース</small><strong>'+BANDS[main]+'</strong><span>RPCI '+RANGES[main]+'</span></div><b>'+pct(sc.prob)+'</b></div>'+meter+
 '<p class="rnNote">既存RPCIモデルの出力確率。精度そのものではありません。予測帯：'+(validSet.length?validSet.map(i=>RANGES[i]).join('・'):'—')+'。RPCIが低いほど前傾寄りです。</p></div>'+
 '<div class="rnSection"><h3>なぜこのペースか</h3><div class="rnMetrics">'+metric('逃げ候補期待数',num(f.escape_exp,2)+'頭','過去脚質からの推定合計')+metric('先行圧',pct(f.front_pressure),'全馬の先行傾向の平均')+metric('先行圧判定',a.pressure||'—')+metric('過去RPCI平均',num(f.rpci_mean,1),'全馬の近走中央値の平均')+metric('過去の道中平均3F',num(f.ave3f_mean,2)+'秒','テン600mではない')+metric('履歴カバー率',pct(f.hist_coverage),'RPCI履歴のある馬')+metric('最初のコーナー',f.no_turn?'なし':num(f.first_turn_distance,0)+'m')+metric('過去RPCIのばらつき',num(f.rpci_sd,1))+metric('過去PCI平均',num(f.pci_mean,1))+metric('残600m過去差平均',num(f.gap3f_mean,2)+'秒')+metric('逃げ傾向上位2頭合計',num(f.escape_top2,2))+metric('逃げ傾向最大',pct(f.escape_max))+metric('先行傾向上位3頭平均',pct(f.front_top3))+metric('平均履歴走数',num(f.avg_hist_n,1)+'走')+metric('直線長',num(f.straight_length,0)+'m')+metric('高低差',num(f.elevation,1)+'m')+'</div>'+
 '<h4>逃げ傾向上位</h4><div class="rnEscape">'+escapeRows.map(r=>'<span><b>'+horse(r)+'</b><small>過去逃げ傾向 '+pct(r.h.pEscape)+'</small></span>').join('')+'</div><p class="rnNote">これはモデル入力の根拠一覧です。各項目の因果寄与や実測テン速度・予測前半600m時計ではありません。馬場速度や馬群幅の研究値は未統合。</p></div>'+
 '<div class="rnSection"><h3>軸馬と推定複勝率</h3><div class="rnHeadline"><div><small>'+(axisStatus==='pre'?'暫定候補':axisStatus==='candidate'?'既存軸馬判定':'既存軸馬判定')+'</small><strong>'+axisLabel+'</strong>'+(axis?'<span>Ability '+rank(axis.a?.abilityRank)+' ／ M3 '+rank(axis.m?.finishRank)+'</span>':'')+'</div><div><b>'+axisProb+'</b><small>市場較正・3着内</small></div></div><div class="rnMetrics">'+metric('M3モデル推定3着内',m3Prob,'オッズなし・既存M3確率モデル（参考）')+'</div><p class="rnNote">市場較正値は全頭の確定馬番・単勝オッズ照合後。M3推定値は既存M3単独モデルの結果で、市場較正値とは別です。Abilityそのものの複勝率、シナリオ別複勝率ではありません。</p></div>'+
 '<div class="rnSection"><h3>全馬の展開新聞</h3><div class="rnTableWrap" role="region" aria-label="全馬の展開比較表" tabindex="0"><table><thead><tr><th scope="col">馬番・馬名</th><th scope="col">Ability '+esc(v.model||'')+'</th><th scope="col">M3</th><th scope="col">初角推定</th><th scope="col">逃げ / 先行傾向</th><th scope="col">過去道中3F（秒）</th><th scope="col">残600差（秒）</th><th scope="col">本線M4</th><th scope="col">強前傾M4</th><th scope="col">前傾M4</th><th scope="col">平均M4</th><th scope="col">スローM4</th></tr></thead><tbody>'+table+'</tbody></table></div><p class="rnNote">初角は既存隊列予測。道中3Fは過去の平均区間時計（馬場補正済みではない）。残600m差は既存推定で各シナリオ共通。横にスクロールできます。</p></div>'+
 '<div class="rnSection"><h3>シナリオ別の相手候補</h3><p class="rnNote">各展開の既存M4スコア（残600m差 − 詰める推定秒。小さいほど上位）から軸を除く3頭を参考表示。Ability・M3は照合用。同時好走確率ではなく、新しい相手選定の有効性は未検証。既存の軸・相手判定を変更しません。</p>'+details+'</div>';
}
const API={modelView,render,candidates,joinRows,validPred};
if(typeof module!=='undefined'&&module.exports)module.exports=API;
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),P=()=>root.RSAAxisTop3PolicyV1;
const ids=['raceDate','venue','raceName','grade','surface','distance','fieldSize','going'];
const form=()=>P()?.canonicalMeta(Object.fromEntries(ids.map(id=>[id==='raceDate'?'date':id,$(id)?.value??''])));
const key=()=>JSON.stringify(form()),file=()=>$('csvFile')?.files?.[0];
let run=null,host=null,frame=0,last='',watch=null;
function clear(){run=null;last='';if(host){host.hidden=true;host.replaceChildren()}}
function safeState(state,t){return state?.ready&&(state.generation===t.generation||state.generation==null&&finite(state.at)&&state.at>=t.startedWall)?state:null}
function ensure(){
 if(host)return host;
 const anchor=$('axisTop3Panel')||$('rsaAnalysisFeedback')||$('analyzeBtn');if(!anchor)return null;
 host=D.createElement('section');host.id='rsaRaceNewspaper';host.className='rnPaper';host.hidden=true;anchor.insertAdjacentElement('afterend',host);
 const style=D.createElement('style');style.textContent=CSS;D.head.append(style);return host;
}
function paint(){
 frame=0;
 const h=ensure(),t=root.RSAAnalysisTransitionState,c=root.MobileAnalysisCoreState;
 if(!h||!run||!file()||run.file!==file()||run.key!==key()||t?.status!=='ready'||t.generation!==run.g||!c?.ready||c.generation!==run.g||JSON.stringify(P()?.canonicalMeta(c.meta))!==run.key){if(h)h.hidden=true;return}
 const a=safeState(root.M3PureAbilityState,t),f=safeState(root.Finish600State,t),q=safeState(root.ValidatedQueueState,t);
 const x=root.RSAAxisTop3State,axis=x?.generation===run.g?x:null;
 let market=null;
 if(axis?.status==='candidate'&&a&&$('axisTop3Confirm')?.checked){
  try{market=P().partners({verdict:axis,meta:form(),rows:a.rows,odds:$('oddsPaste')?.value||'',confirmed:true,core:root.RSAAxis8Core,predictor:root.RSAFrozenPartner60V1})}catch{}
 }
 const v=modelView({core:c,ability:a,finish:f,queue:q,axis,market,ranks:P()?.fullRanks(a,f,c.meta.fieldSize),m3Calibration:safeState(root.M3CalibratedSharedV1State,t)});
 if(!v){h.hidden=true;return}
 const html=render(v);
 if(html!==last){const states=[...h.querySelectorAll('details')].map(d=>d.open),scroll=h.querySelector('.rnTableWrap')?.scrollLeft||0;h.innerHTML=html;h.querySelectorAll('details').forEach((d,i)=>{if(i<states.length)d.open=states[i]});const tab=h.querySelector('.rnTableWrap');if(tab)tab.scrollLeft=scroll;last=html}
 h.hidden=false;
}
function schedule(){if(!frame)frame=root.requestAnimationFrame(paint)}
function bind(){
 ensure();
 root.addEventListener('rsa-analysis-start',()=>{clear();run={g:root.RSAAnalysisTransitionState?.generation,key:key(),file:file()};schedule()});
 root.addEventListener('rsa-analysis-error',clear);
 for(const e of ['rsa-analysis-complete','m3-pure-ability-ready','m3-calibrated-shared-ready','finish600-ready','validated-queue-ready','position-risk-ready','rsa-addons-ready','axis8-snapshot-changed','axis8-corner-model-settled'])root.addEventListener(e,schedule);
 for(const e of ['input','change'])D.addEventListener(e,x=>{const id=x.target?.id;if(ids.includes(id)||id==='csvFile'){if(run&&(run.key!==key()||run.file!==file()))clear()}else if(['oddsPaste','axisTop3Confirm','axisTop3Adult'].includes(id))schedule()},true);
 D.addEventListener('click',e=>{if(e.target?.id==='clearCsvBtn')clear();if(['applyOddsBtn','clearOddsBtn'].includes(e.target?.id))schedule()},true);
 const panel=$('axisTop3Panel');if(panel&&root.MutationObserver){watch=new root.MutationObserver(schedule);watch.observe(panel,{childList:true,characterData:true,subtree:true})}
 schedule();
}
const CSS=`
#rsaRaceNewspaper[hidden]{display:none!important}
#rsaRaceNewspaper{display:block!important;box-sizing:border-box;background:#f7f5ee;color:#182c36;border:1px solid #c3c0b3;border-radius:9px;margin:16px 0;padding:0 13px 13px;text-align:left;font-size:14px;line-height:1.5;min-width:0;overflow:hidden}
#rsaRaceNewspaper *{box-sizing:border-box}
#rsaRaceNewspaper .rnMast{padding:13px 0 8px;border-top:5px solid #183d30;border-bottom:3px double #183d30}
#rsaRaceNewspaper .rnKicker{font-weight:800;color:#245845;letter-spacing:.08em;font-size:12px}
#rsaRaceNewspaper h2{font-size:25px;margin:3px 0;font-weight:850;color:#182c36}
#rsaRaceNewspaper h3{font-size:17px;color:#183d30;border-bottom:2px solid #183d30;margin:14px 0 10px;padding-bottom:4px}
#rsaRaceNewspaper h4{font-size:14px;color:#183d30;margin:10px 0 6px}
#rsaRaceNewspaper p{margin:6px 0}
#rsaRaceNewspaper small,#rsaRaceNewspaper .rnNote{font-size:12px;color:#51616a;line-height:1.55}
#rsaRaceNewspaper small{display:block}
#rsaRaceNewspaper .rnHeadline{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;background:#e3ece2;border-left:4px solid #245845;border-radius:3px;margin:8px 0}
#rsaRaceNewspaper .rnHeadline strong{display:block;font-size:21px;line-height:1.35}
#rsaRaceNewspaper .rnHeadline b{font-size:23px;font-variant-numeric:tabular-nums;white-space:nowrap}
#rsaRaceNewspaper .rnPaceRow{display:grid;grid-template-columns:minmax(100px,1.3fr) minmax(45px,1fr) 56px;gap:8px;align-items:center;padding:6px 0;font-variant-numeric:tabular-nums}
#rsaRaceNewspaper .rnPaceRow>b{text-align:right}
#rsaRaceNewspaper .rnMainTag{font-size:10px;background:#245845;color:white;padding:1px 3px;border-radius:2px;white-space:nowrap}
#rsaRaceNewspaper .rnTrack{height:9px;background:#d9dfd8;border-radius:3px;overflow:hidden}
#rsaRaceNewspaper .rnTrack i{display:block;height:100%;background:#467964}
#rsaRaceNewspaper .rnMetrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:1px;background:#d1d7cc;border:1px solid #d1d7cc}
#rsaRaceNewspaper .rnMetric{padding:8px;background:#fffdf7}
#rsaRaceNewspaper .rnMetric strong{display:block;font-size:19px;color:#183d30;font-variant-numeric:tabular-nums}
#rsaRaceNewspaper .rnMetric span{font-size:12px}
#rsaRaceNewspaper .rnEscape{display:flex;gap:6px;flex-wrap:wrap}
#rsaRaceNewspaper .rnEscape>span{background:#e8e9df;padding:6px 8px;border-radius:4px;flex:1;min-width:105px}
#rsaRaceNewspaper .rnTableWrap{overflow-x:auto;max-width:100%;border:1px solid #cdd1c8}
#rsaRaceNewspaper table{border-collapse:separate;border-spacing:0;background:#fffdf7;min-width:1080px;width:100%;font-size:13px;color:#182c36}
#rsaRaceNewspaper th,#rsaRaceNewspaper td{padding:9px 7px;border-bottom:1px solid #dcdfd5;text-align:center;white-space:nowrap}
#rsaRaceNewspaper thead th{background:#245845;color:white;font-size:12px}
#rsaRaceNewspaper th:first-child{position:sticky;left:0;text-align:left;z-index:1;background:#f3f0e6;box-shadow:2px 0 2px #0001}
#rsaRaceNewspaper thead th:first-child{background:#245845;z-index:2}
#rsaRaceNewspaper .rnScenario{margin:7px 0;background:#fffdf7;border:1px solid #cdd1c8;border-radius:5px;padding:0}
#rsaRaceNewspaper .rnScenario summary{cursor:pointer;display:flex;align-items:center;justify-content:space-between;padding:11px;background:#e4e9df;color:#183d30;font-weight:750;list-style:none}
#rsaRaceNewspaper .rnScenario summary:before{content:'＋';margin-right:6px}
#rsaRaceNewspaper .rnScenario[open] summary:before{content:'−'}
#rsaRaceNewspaper .rnScenario summary span{flex:1}
#rsaRaceNewspaper .rnScenario summary strong{font-size:19px}
#rsaRaceNewspaper .rnScenarioBody{padding:10px}
#rsaRaceNewspaper .rnAxisScenario{border-left:3px solid #467964;padding:6px 8px;background:#edf0e9}
#rsaRaceNewspaper .rnAxisScenario span{display:block}
#rsaRaceNewspaper ol{padding-left:22px;margin:0}
#rsaRaceNewspaper li{padding:8px 0;border-bottom:1px solid #e1e4dc}
#rsaRaceNewspaper .rnHorse{display:flex;align-items:center;justify-content:space-between;gap:4px}
#rsaRaceNewspaper .rnHorse span{color:#245845;font-weight:700;white-space:nowrap}
#rsaRaceNewspaper .rnMath{font-size:12px;color:#364a54;font-variant-numeric:tabular-nums}
`;
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})(typeof window!=='undefined'?window:globalThis);
