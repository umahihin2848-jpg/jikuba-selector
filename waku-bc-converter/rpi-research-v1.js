/* RPI research-only v1. Frozen PL + field-size Ridge model; no purchase or production connections. */
(function(root){
const makeCore=function makeCore(){
  "use strict";
  const version="rpi-pl-research-v1";
  const cuts=Object.freeze([0.16997433814895643,0.18519210330480432,0.19610386243800992,0.20609260498598522,0.21567077421491165,0.22454070652352612,0.23299716220255473,0.24153609661165232,0.2518646510123525,0.26226024955630084,0.2744927167464536,0.2926782346064409]);
  const model=Object.freeze({intercept:0.22976618663225135,meanPL:0.18640546429043506,scalePL:0.038050598031938,coefPL:0.0433670612600488,meanN:15.199774266365688,scaleN:1.69460257948367,coefN:-0.0030745397395107615});
  // PL alternative, not the full model. Reference: 2024–2026-10-04, reused holdout.
  const bands=Object.freeze([
    {min:1,max:3,label:"大混戦型",n:245,fav3:48.6,q4:23.7,t6:22.4,frame12:69.8,headup:29.0,tickets:[[21.2,82.7],[48.6,81.3],[6.5,70.9],[16.3,75.8],[2.9,65.0],[3.7,98.8],[1.2,161.5]]},
    {min:4,max:5,label:"波乱型",n:128,fav3:51.6,q4:24.2,t6:27.3,frame12:76.6,headup:20.3,tickets:[[25.8,83.3],[51.6,81.3],[5.5,44.8],[16.4,70.4],[0,0],[2.3,45.8],[0,0]]},
    {min:6,max:8,label:"中間型",n:228,fav3:54.8,q4:38.6,t6:35.1,frame12:82.9,headup:18.9,tickets:[[29.4,85.3],[54.8,80.9],[12.7,98.7],[23.7,82.8],[7.9,103.4],[5.7,81.2],[2.2,91.6]]},
    {min:9,max:10,label:"上位優勢型",n:164,fav3:58.5,q4:37.2,t6:29.3,frame12:78.7,headup:20.7,tickets:[[26.2,66.1],[58.5,79.3],[9.8,65.6],[22.0,68.2],[4.9,57.7],[2.4,34.6],[0,0]]},
    {min:11,max:13,label:"上位集中型",n:235,fav3:74.0,q4:52.8,t6:54.0,frame12:88.9,headup:8.5,tickets:[[37.0,79.0],[74.0,93.5],[23.0,113.5],[39.1,95.9],[12.3,91.7],[8.9,87.3],[2.1,61.8]]}
  ].map(b=>Object.freeze({...b,tickets:Object.freeze(b.tickets.map(t=>Object.freeze(t)))})));
  const norm=v=>String(v??"").normalize("NFKC").trim();
  const fail=reason=>({ready:false,reason});
  function parse(raw,n){
    const m=new Map();
    for(const line of norm(raw).split(/\r?\n/)){
      if(!line.trim())continue;
      const a=line.trim().match(/^(\d+)[,\s]+(\d+(?:\.\d+)?)$/);
      if(!a)return null;
      const no=Number(a[1]),odds=Number(a[2]);
      if(!Number.isInteger(no)||no<1||no>n||m.has(no)||!Number.isFinite(odds)||odds<1)return null;
      m.set(no,odds);
    }
    if(m.size!==n)return null;
    return [...m.values()].sort((a,b)=>a-b);
  }
  function classify(pred){return 13-cuts.filter(c=>pred>=c).length}
  function compute({grade,surface,venue,raceName,field,odds}){
    const n=Number(field);
    if(!["G1","G2","G3","L","OP","3勝"].includes(norm(grade))||!["芝","ダート","ダ"].includes(norm(surface))||!["東京","中山","京都","阪神","中京","札幌","函館","福島","新潟","小倉"].includes(norm(venue))||/障害|ジャンプ|J[・.\s-]*G(?:[123]|I{1,3})/i.test(norm(raceName))||!Number.isInteger(n)||n<12||n>18)return fail("対象：JRA平地・3勝以上・12〜18頭");
    const o=parse(odds,n);if(!o)return fail("全頭分の単勝オッズを確認してください（馬番1〜頭数、重複なし）");
    const w=o.map(x=>1/x),den=w.reduce((a,b)=>a+b,0),p=w.map(x=>x/den);
    let pl=0,total=0;
    for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(i!==j)for(let k=0;k<n;k++)if(k!==i&&k!==j){
      const v=p[i]*p[j]/(1-p[i])*p[k]/(1-p[i]-p[j]);
      pl+=v*(i+j+k-3)/(3*(n-3));total+=v;
    }
    if(!Number.isFinite(pl)||Math.abs(total-1)>1e-8)return fail("市場確率を計算できません");
    const pred=model.intercept+model.coefPL*(pl-model.meanPL)/model.scalePL+model.coefN*(n-model.meanN)/model.scaleN;
    const rpi=classify(pred),band=bands.find(b=>rpi>=b.min&&rpi<=b.max);
    return {ready:true,version,rpi,pl,pred,neff:1/p.reduce((s,x)=>s+x*x,0),band};
  }
  return Object.freeze({version,compute,classify,cuts,model,bands});
};
const attach=function attach(root,core){
  "use strict";
  if(!root.document)return;
  const d=root.document,$=id=>d.getElementById(id),value=id=>$(id)?.value??"";
  let snapshot=null,scheduled=false;
  const fields=["grade","surface","venue","raceName","raceDate","distance","fieldSize","oddsPaste","going"];
  function read(){return {grade:value("grade"),surface:value("surface"),venue:value("venue"),raceName:value("raceName"),field:value("fieldSize"),odds:value("oddsPaste")}}
  function key(){return JSON.stringify(fields.map(value))}
  function refresh(){if(snapshot!==null&&snapshot!==key())reset("入力が変わりました。再計算してください。")}
  function reset(msg){snapshot=null;$("rpiResearchResult").replaceChildren();$("rpiResearchStatus").textContent=msg}
  function el(tag,txt,parent){const x=d.createElement(tag);if(txt!==undefined)x.textContent=txt;if(parent)parent.appendChild(x);return x}
  function calculate(){
    if(!$("rpiResearchResult"))return;
    reset("");
    const r=core.compute(read());if(!r.ready){$("rpiResearchStatus").textContent=r.reason;return}
    snapshot=key();
    const p=$("rpiResearchResult"),b=r.band;
    const h=el("div",undefined,p);h.className="rpiResearchHeadline";
    el("strong","RPI "+r.rpi+" / 13",h);el("span",b.label,h);
    const scale=el("div",undefined,p);scale.className="rpiResearchScale";scale.setAttribute("aria-label","1 混戦、13 堅い。現在 "+r.rpi);
    for(let i=1;i<=13;i++){const t=el("span",String(i),scale);if(i===r.rpi)t.className="active"}
    el("small","混戦 ←　市場の集中度　→ 堅い",p);
    el("p","類似区分 "+b.min+"〜"+b.max+"｜"+b.n+"レース（2024〜2026/10/4）",p);
    const grid=el("div",undefined,p);grid.className="rpiResearchMetrics";
    for(const [name,v] of [["1番人気3着内",b.fav3],["4番人気以内同士の連対",b.q4],["6番人気以内で3着独占",b.t6],["枠連12人気以内",b.frame12],["7番人気以下の勝利",b.headup]]){const cell=el("div",undefined,grid);el("small",name,cell);el("b",v.toFixed(1)+"%",cell)}
    const details=el("details",undefined,p);el("summary","固定ルールの券種別過去実績（参考）",details);
    const table=el("table",undefined,details),thead=el("thead",undefined,table),tr=el("tr",undefined,thead);
    for(const s of ["券種","的中率","回収率"])el("th",s,tr);
    const tb=el("tbody",undefined,table);
    ["単勝","複勝","馬連","ワイド","馬単","三連複","三連単"].forEach((name,i)=>{const row=el("tr",undefined,tb);el("td",name,row);b.tickets[i].forEach(v=>el("td",v.toFixed(1)+"%",row))});
    el("small","全券種1点。単・複＝1番人気、馬連・ワイド・馬単＝1・2番人気、三連系＝1〜3番人気。順序券は人気順。最終オッズを使った既出期間の探索結果で、将来の期待値や購入推奨ではありません。",details);
    if(b.min===11)el("small","馬連回収率の95%区間：84.5〜143.7%。100%超は未証明。",details);
    if(b.max===3)el("small","三連単は245R中3的中、最大1件が払戻の58.1%。",details);
    $("rpiResearchStatus").textContent="単勝オッズから計算｜軸馬判定・予算とは独立";
  }
  function schedule(){if(scheduled)return;scheduled=true;root.requestAnimationFrame(()=>{scheduled=false;refresh()})}
  function bind(){
    if($("rpiResearchPanel")||!$("rsaDiagnosis"))return;
    const panel=el("details");panel.id="rpiResearchPanel";panel.className="rpiResearchPanel";
    el("summary","RPI レース構造（研究）",panel);
    const btn=el("button","現在の単勝オッズでRPIを計算",panel);btn.type="button";btn.addEventListener("click",calculate);
    const status=el("p","全頭の単勝オッズ入力後に計算してください。",panel);status.id="rpiResearchStatus";status.setAttribute("role","status");
    el("div",undefined,panel).id="rpiResearchResult";
    const note=el("small","13段階の相対的な市場構造指標。2016〜2023学習、2024〜2026/10/4比較。未知期間・購入時オッズ未検証。軸・相手・見送り・予算・記録を変更しません。",panel);note.className="rpiResearchNote";
    $("rsaDiagnosis").appendChild(panel);
    const style=el("style",`#rpiResearchPanel{margin-top:9px;padding:9px;border:1px solid #456477;border-radius:10px;overflow-wrap:anywhere}#rpiResearchPanel summary{cursor:pointer;font-weight:600;font-size:14px}#rpiResearchPanel button{width:100%;min-height:44px;margin:8px 0;background:#203545;color:#e7f2f6;border:1px solid #456477;border-radius:8px;font-size:13px}#rpiResearchPanel small{display:block;font-size:11px;line-height:1.5;color:#b4c8d6}#rpiResearchPanel p{font-size:12px;margin:6px 0}#rpiResearchPanel .rpiResearchHeadline{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px}#rpiResearchPanel .rpiResearchHeadline strong{font-size:26px;color:#e7f2f6}#rpiResearchPanel .rpiResearchScale{display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:2px;margin:8px 0 3px}#rpiResearchPanel .rpiResearchScale span{text-align:center;font-size:10px;padding:5px 0;border:1px solid #456477;border-radius:3px}#rpiResearchPanel .rpiResearchScale .active{background:#e7f2f6;color:#102331;font-weight:bold}#rpiResearchPanel .rpiResearchMetrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin:6px 0}#rpiResearchPanel .rpiResearchMetrics div{padding:6px;background:#203545;border-radius:6px}#rpiResearchPanel .rpiResearchMetrics b{font-size:18px}#rpiResearchPanel table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px}#rpiResearchPanel td,#rpiResearchPanel th{text-align:right;padding:5px 2px;border-bottom:1px solid #456477}#rpiResearchPanel td:first-child,#rpiResearchPanel th:first-child{text-align:left}#rpiResearchPanel .rpiResearchNote{margin-top:8px}`,d.head);
    for(const ev of ["input","change"])d.addEventListener(ev,e=>{if(fields.includes(e.target?.id))refresh()},true);
    d.addEventListener("click",e=>{if(e.target?.closest?.("#applyOddsBtn"))root.setTimeout(calculate,0);else schedule()},true);
    for(const ev of ["rsa-analysis-start","rsa-analysis-complete","rsa-analysis-error","axis8-snapshot-changed","hidb-nongraded-snapshot-changed","pageshow"])root.addEventListener(ev,schedule);
  }
  if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
};
const core=makeCore();
if(typeof module==='object'&&module.exports)module.exports=core;
else {root.RSARPIResearchV1=core;attach(root,core);}
})(typeof window==='object'?window:globalThis);
