/* Read-only M3 vs market top-3 gap. No axis, stake, odds or prediction state writes. */
(function(root){"use strict";
const V="hidb-field-market-gap-v1",sum=a=>a.reduce((s,v)=>s+v,0),number=v=>v!==null&&v!==undefined&&String(v).trim()!==""?Number(v):NaN,norm=v=>String(v??"").normalize("NFKC").trim(),req=(x,m)=>{if(!x)throw Error(m)},logistic=z=>1/(1+Math.exp(-z));
function calculate({finish,odds,model,field,grade,surface,name},modelOnly=false){
 try{
 req(["G1","G2","G3","L","OP","3勝"].includes(grade)&&["芝","ダ","ダート"].includes(surface)&&!/障害|ジャンプ|J[・.\s-]*G(?:[123]|I{1,3})/i.test(norm(name))&&Number.isInteger(field)&&field>=12&&field<=18,"対象外");
 req(model?.version==="m3_top3_probability_v1"&&model.features?.join(",")==="rank_frac,score_z,boundary_margin,hist_frac"&&Number.isFinite(model.intercept)&&["coef","scaler_mean","scaler_scale"].every(k=>Array.isArray(model[k])&&model[k].length===4&&model[k].every(Number.isFinite))&&model.scaler_scale.every(x=>x>0),"M3較正モデル不正");
 req(finish?.ready&&Array.isArray(finish.rows)&&finish.rows.length===field,"全頭M3計算待ち");
 const rows=finish.rows.map(r=>({no:number(r.no),name:norm(r.name),rank:number(r.finishRank),score:number(r.score),hist:number(r.x?.hist_n)}));
 req(rows.every(h=>Number.isInteger(h.no)&&h.no>=1&&h.no<=field&&h.name&&Number.isInteger(h.rank)&&h.rank>=1&&h.rank<=field&&Number.isFinite(h.score))&&new Set(rows.map(h=>h.no)).size===field&&new Set(rows.map(h=>h.name)).size===field,"馬番・馬名・順位・スコア不正");
 const scores=rows.map(h=>h.score),mu=sum(scores)/field,sd=Math.sqrt(sum(scores.map(x=>(x-mu)**2))/field)||1,fourth=scores.slice().sort((a,b)=>a-b)[3];
 const logits=rows.map(h=>{const feat=[(h.rank-.5)/field,(h.score-mu)/sd,fourth-h.score,Math.min(Math.max(Number.isFinite(h.hist)?h.hist:0,0),5)/5];return model.intercept+sum(feat.map((v,i)=>model.coef[i]*(v-model.scaler_mean[i])/model.scaler_scale[i]));});
 req(logits.every(Number.isFinite),"較正不正");let lo=-10,hi=10;for(let k=0;k<60;k++){const mid=(lo+hi)/2;if(sum(logits.map(z=>logistic(z+mid)))>3)hi=mid;else lo=mid;}
 const p3=logits.map(z=>logistic(z+(lo+hi)/2));
 req(p3.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(sum(p3)-3)<1e-8,"M3確率整合性エラー");
 if(modelOnly)return {ready:true,version:V,rows:rows.map((h,i)=>({no:h.no,name:h.name,m3Rank:h.rank,m3Top3:p3[i]}))};
 const map=new Map();for(const line of norm(odds).split(/\r?\n/)){if(!line.trim())continue;const m=line.trim().match(/^(\d+)[,\s]+(\d+(?:\.\d+)?)$/);req(m,"単勝オッズ形式不正");const no=+m[1],o=+m[2];req(!map.has(no)&&Number.isFinite(o)&&o>=1,"単勝オッズ重複または不正");map.set(no,o);}
 req(map.size===field&&rows.every(h=>map.has(h.no)),"全頭単勝オッズ待ち");
 const w=rows.map(h=>1/map.get(h.no)),total=sum(w),p=w.map(x=>x/total),market=Array(field).fill(0);
 // Plackett-Luce top3 from normalized inverse win odds. Not observed place probabilities.
 for(let i=0;i<field;i++)for(let j=0;j<field;j++)if(i!==j)for(let k=0;k<field;k++)if(i!==k&&j!==k){const z=p[i]*p[j]/(1-p[i])*p[k]/(1-p[i]-p[j]);market[i]+=z;market[j]+=z;market[k]+=z;}
 req([market,p3].every(a=>a.every(x=>Number.isFinite(x)&&x>=0&&x<=1+1e-10)&&Math.abs(sum(a)-3)<1e-8),"全頭確率整合性エラー");
 return {ready:true,version:V,rows:rows.map((h,i)=>({no:h.no,name:h.name,m3Rank:h.rank,odds:map.get(h.no),marketTop3:market[i],m3Top3:p3[i],gap:p3[i]-market[i],ratio:market[i]>0?p3[i]/market[i]:null})).sort((a,b)=>b.gap-a.gap||a.no-b.no)};
 }catch(e){return {ready:false,version:V,reason:String(e.message||e)};}
}
root.RSAHIDBFieldMarketGapV1=Object.freeze({compare:x=>calculate(x),modelOnly:x=>calculate(x,true),version:V});
})(typeof window!=="undefined"?window:globalThis);
