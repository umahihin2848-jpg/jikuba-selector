/* Axis-centred market research. No wagering or prediction-state changes. */
(function(root){"use strict";
const V="hidb-axis-frame-review-v1",norm=v=>String(v??"").normalize("NFKC").trim(),req=(ok,msg)=>{if(!ok)throw Error(msg)},sum=a=>a.reduce((s,x)=>s+x,0);
function frames(n){req(Number.isInteger(n)&&n>=12&&n<=18,"12〜18頭のみ");const counts=Array(8).fill(1);for(let extra=n-8;extra>0;extra--)counts[7-((n-8-extra)%8)]++;return counts.flatMap((v,i)=>Array(v).fill(i+1));}
function pairKey(a,b){return Math.min(a,b)+"-"+Math.max(a,b)}
function readFrame(raw,f,axisFrame,mode){const counts=Array.from({length:8},(_,i)=>f.filter(x=>x===i+1).length),expected=new Set();for(let a=1;a<=8;a++)for(let b=a;b<=8;b++)if((a!==b||counts[a-1]>1)&&(mode==="full"||a===axisFrame||b===axisFrame))expected.add(pairKey(a,b));const map=new Map();for(const line of norm(raw).split(/\r?\n/)){if(!line.trim())continue;const m=line.trim().match(/^([1-8])[\s,\-－]+([1-8])[\s,]+(\d+(?:\.\d+)?)$/);req(m,"枠連は1行：枠 枠 オッズ");const k=pairKey(+m[1],+m[2]),o=+m[3];req(expected.has(k)&&!map.has(k)&&Number.isFinite(o)&&o>=1,"枠連の重複・無効組合せ・オッズ不正");map.set(k,o)}req(map.size===expected.size,(mode==="full"?"枠連全組合せ ":"軸枠の枠連組合せ ")+map.size+"/"+expected.size+"件：不足");return map}
function readPair(raw,axis,n){const map=new Map();for(const line of norm(raw).split(/\r?\n/)){if(!line.trim())continue;const m=line.trim().match(/^(\d+)[\s,]+(\d+(?:\.\d+)?)$/);req(m,"馬連は1行：相手馬番 オッズ");const no=+m[1],o=+m[2];req(no>=1&&no<=n&&no!==axis&&!map.has(no)&&Number.isFinite(o)&&o>=1,"馬連の馬番・重複・オッズ不正");map.set(no,o)}return map}
function rank(v,arr){return [1+arr.filter(x=>x<v).length,arr.filter(x=>x<=v).length]}
function classify(h){const strong=h.relative[1]<=3,weak=h.relative[0]>=6,high=h.m3Rank<=5,low=h.m3Rank>=Math.ceil(h.field*.65),gap=h.gap;
 if(strong&&high&&h.priceRatio!=null&&h.priceRatio<1)return "配当注意";
 if(strong&&high&&gap>=0)return "重点分析";
 if(!strong&&gap>0&&high)return "穴馬精査";
 if(weak&&low&&gap<0)return "評価下位";
 return "評価保留";
}
function analyze({axis,rows,frameRaw,pairRaw="",mode="full"}){try{
 const n=rows?.length,f=frames(n),a=Number(axis);req(Number.isInteger(a)&&a>=1&&a<=n,"軸馬不正");
 req(rows.every(h=>Number.isInteger(h.no)&&h.no>=1&&h.no<=n&&norm(h.name)&&Number.isFinite(h.odds)&&h.odds>=1&&Number.isInteger(h.m3Rank)&&h.m3Rank>=1&&h.m3Rank<=n&&[h.m3Top3,h.marketTop3].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&Number.isFinite(h.gap)&&Math.abs(h.gap-h.m3Top3+h.marketTop3)<1e-9)&&new Set(rows.map(h=>h.no)).size===n,"全頭の独立M3・単勝照合が必要");
 req(["full","axis"].includes(mode),"枠連入力モード不正");const af=f[a-1],fm=readFrame(frameRaw,f,af,mode),pm=readPair(pairRaw,a,n),all=[...fm.values()],rel=[...fm].filter(([k])=>k.split("-").map(Number).includes(af)).map(([,v])=>v),relSum=sum(rel.map(v=>1/v)),w=rows.map(h=>1/h.odds),tot=sum(w),pa=(1/rows.find(h=>h.no===a).odds)/tot;
 const out=rows.filter(h=>h.no!==a).map(h=>{const frame=f[h.no-1],fo=fm.get(pairKey(af,frame)),global=mode==="full"?rank(fo,all):null,relative=rank(fo,rel),pairOdds=pm.get(h.no)??null,p=(1/h.odds)/tot,pl=pa*p/(1-pa)+p*pa/(1-p),breakEven=pairOdds===null?null:1/pairOdds,priceRatio=pairOdds===null?null:pl*pairOdds;
 const pop=rank(h.odds,rows.map(r=>r.odds)),band=pop[0]>=3&&pop[1]<=8?"focus":pop[0]<=8&&pop[1]>=3?"boundary":"other";
 const row={...h,pop,band,field:n,frame,frameOdds:fo,global,relative,frameSupport:(1/fo)/relSum,pairOdds,breakEven,marketPairPL:pl,priceRatio};row.label=classify(row);row.priceNote=priceRatio===null?"未入力":priceRatio<1?"参考PLで損益分岐未満":"参考PLで損益分岐以上";
 row.reasons=["軸枠"+af+"－"+frame+"枠｜全体 "+(global?global.join("〜")+"位":"未計算")+"・軸枠内 "+relative.join("〜")+"位",relative[1]<=3?"軸枠との市場支持が上位":relative[0]>=6?"軸枠との市場支持が下位（参考）":relative[0]===5&&relative[1]===5?"軸枠との市場支持はやや弱い":"軸枠との市場支持は中位・境界同オッズ",h.m3Rank<=5?"M3順位上位5頭":h.m3Rank>=Math.ceil(n*.65)?"M3順位下位":"M3順位中位",h.gap>0?"M3は市場推定より高い":h.gap<0?"M3は市場推定より低い":"M3と市場推定が同値",pairOdds===null?"馬連未入力：配当判断保留":"配当は損益分岐率と参考PLを比較（固定オッズ閾値なし）"];
 if(priceRatio!==null)row.reasons.push(priceRatio<1?"単勝由来PL参考値では損益分岐未満":"単勝由来PL参考値では損益分岐以上（利益保証なし）");
 if(row.label==="評価下位")row.reasons.push("市場支持・M3順位・確率差の3項目が低評価。自動除外はしない");
 return row});
 const order={"重点分析":0,"配当注意":1,"穴馬精査":2,"評価保留":3,"評価下位":4};out.sort((x,y)=>x.pop[0]-y.pop[0]||x.pop[1]-y.pop[1]||x.no-y.no);
 return {ready:true,version:V,axis:a,axisFrame:af,mode,frameCount:fm.size,rows:out};
 }catch(e){return {ready:false,reason:String(e.message||e)}}}
root.RSAHIDBAxisFrameReviewV1=Object.freeze({version:V,frames,analyze});
})(typeof window!=="undefined"?window:globalThis);
