/* Juvenile G1 display only. No ability substitution, axis publication or betting logic. */
(function(root){"use strict";
 const norm=v=>String(v??"").normalize("NFKC").replace(/[\s・]/g,"").toUpperCase().replace(/ステークス/g,"S").replace(/\(G1\)$/,"");
 const names=new Set(["阪神ジュベナイルフィリーズ","阪神JF","朝日杯フューチュリティS","朝日杯FS","ホープフルS"]);
 function eligible(m){return m?.grade==="G1"&&m.surface==="芝"&&names.has(norm(m.raceName))&&Number.isInteger(+m.fieldSize)&&+m.fieldSize>=12&&+m.fieldSize<=18;}
 function evaluate(m,t,c,f,q,a){
  if(!eligible(m))return {status:"out"};
  if(t?.status!=="ready"||!Number.isInteger(t.generation)||!Number.isFinite(t.startedWall)||!c?.ready||c.generation!==t.generation||!f?.ready||f.generation!==t.generation||!Number.isFinite(f.at)||f.at<t.startedWall)return {status:"waiting"};
  for(const k of ["date","venue","raceName","grade","surface","distance","fieldSize","going"])if(String(c.meta?.[k]??"")!==String(m[k]??""))return {status:"waiting"};
  if(!a?.ready||!Number.isFinite(a.at)||a.at<t.startedWall)return {status:"waiting"};
  if(a.activeModel==="C")return {status:"standard"};
  const n=+m.fieldSize,hs=f.rows;
  if(!Array.isArray(hs)||hs.length!==n||!hs.every(h=>Number.isInteger(+h.no)&&+h.no>=1&&+h.no<=n&&typeof h.name==="string"&&h.name.trim()&&Number.isInteger(h.finishRank)&&h.finishRank>=1&&h.finishRank<=n)||new Set(hs.map(h=>+h.no)).size!==n||new Set(hs.map(h=>h.finishRank)).size!==n||new Set(hs.map(h=>h.name.trim())).size!==n)return {status:"waiting"};
  const queue=q?.ready&&q.generation===t.generation&&Number.isFinite(q.at)&&q.at>=t.startedWall&&Array.isArray(q.rows)?q.rows:[];
  const rows=hs.map(h=>{
   const count=Number.isInteger(h.x?.hist_n)&&h.x.hist_n>=0?h.x.hist_n:null;
   const unique=Number.isInteger(h.x?.hist_unique_races5)&&h.x.hist_unique_races5>=0?h.x.hist_unique_races5:null;
   const usable=count!==null&&count>0&&unique!==null&&unique===count&&Number.isFinite(h.score);
   const v=queue.find(z=>String(z.no)===String(h.no)&&z.name===h.name);
   return {no:+h.no,name:h.name,count,unique,rank:usable?h.finishRank:null,gap:usable&&Number.isFinite(h.predGap)?h.predGap:null,first:usable&&v?.validated===true&&Number.isFinite(v.expectedRank)?v.expectedRank:null};
  }).sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity)||a.no-b.no);
  return {status:"reference",rows,reason:String(a.abilityC?.reason||"Ability C未成立"),tie:!!f.m3LeaderAmbiguous||!!f.m3Top3BoundaryAmbiguous};
 }
 const api=Object.freeze({eligible,evaluate});if(typeof module!=="undefined")module.exports=api;
 const D=root.document;if(!D)return;const $=id=>D.getElementById(id);
 let dirty=true,generation=null,queued=false,last="";
 function meta(){return Object.fromEntries(Object.entries({date:"raceDate",venue:"venue",raceName:"raceName",grade:"grade",surface:"surface",distance:"distance",fieldSize:"fieldSize",going:"going"}).map(([k,id])=>[k,$(id)?.value??""]));}
 function add(parent,tag,value){const e=D.createElement(tag);e.textContent=value;parent.append(e);return e;}
 function draw(){queued=false;const target=$("axis8Result");let panel=$("juvenileG1Reference");if(!target)return;
  const m=meta(),t=root.RSAAnalysisTransitionState,x=dirty||generation!==t?.generation?{status:"waiting"}:evaluate(m,t,root.MobileAnalysisCoreState,root.Finish600State,root.ValidatedQueueState,root.M3PureAbilityState);
  const show=eligible(m)&&x.status==="reference";
  if(!show){if(panel){panel.hidden=true;panel.replaceChildren();}last="";return;}
  if(!panel){panel=D.createElement("section");panel.id="juvenileG1Reference";panel.className="a8verdict";target.insertAdjacentElement("afterend",panel);}
  panel.hidden=false;const sig=JSON.stringify([generation,x]);if(sig===last&&panel.childElementCount)return;last=sig;panel.replaceChildren();
  add(panel,"h3","2歳G1｜参考分析");add(panel,"p","Ability Cの正式軸判定は保留："+x.reason);add(panel,"p","M3は新馬・未勝利戦を含む過去走からの参考順位です。2歳G1専用の精度検証は未実施。勝率・軸馬・相手候補の正式判定は出しません。馬番は確定馬番と照合してください。");
  if(x.tie)add(panel,"p","M3上位に同点・境界同点あり。順位差を能力差と解釈しないでください。");
  for(const r of x.rows){const item=add(panel,"div","");item.style.cssText="border-top:1px solid #456477;padding:9px 0";add(item,"b",(r.rank===null?"M3 保留":"M3 "+r.rank+"位")+" ｜ "+r.no+"番 "+r.name);add(item,"p","過去走 "+(r.count??"不明")+"件（異レース "+(r.unique??"不明")+"件）｜残600m先頭差 "+(r.gap===null?"不明":r.gap.toFixed(2)+"秒")+"｜初角 "+(r.first===null?"保留":r.first.toFixed(1)+"番手"));if(r.count!==null&&r.count<3)add(item,"small","履歴少・信頼性未確認");}
 }
 function schedule(){if(!queued){queued=true;root.requestAnimationFrame(draw);}}
 for(const ev of ["input","change"])D.addEventListener(ev,e=>{if(["raceDate","venue","raceName","grade","surface","distance","fieldSize","going","csvFile"].includes(e.target?.id)){dirty=true;const p=$("juvenileG1Reference");if(p){p.hidden=true;p.replaceChildren();}last="";schedule();}},true);
 root.addEventListener("rsa-analysis-start",()=>{dirty=true;generation=null;schedule();});
 root.addEventListener("rsa-analysis-complete",()=>{generation=root.RSAAnalysisTransitionState?.generation;dirty=false;schedule();});
 root.addEventListener("rsa-analysis-error",()=>{dirty=true;schedule();});
 for(const ev of ["axis8-comparison-changed","finish600-ready","validated-queue-ready","m3-pure-ability-ready","pageshow"])root.addEventListener(ev,schedule);
 schedule();
})(typeof window!=="undefined"?window:globalThis);
