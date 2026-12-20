/* Fixed 2026-12-12 axis research policy, independent from frozen Axis8/record pipeline.
 * No automatic purchase, no legacy snapshot mutation. */
(function(root){"use strict";
const VERSION="axis-top3-policy-20261212-v2", BUILD="20261221r15", EPS=1e-12;
const graded=new Set(["G1","G2","G3"]), non=new Set(["3勝","OP","L"]), venues=new Set(["札幌","函館","福島","新潟","東京","中山","中京","京都","阪神","小倉"]);
const norm=x=>String(x??"").normalize("NFKC").trim(), num=x=>norm(x)!==""&&Number.isFinite(Number(norm(x)))?Number(norm(x)):NaN, finite=Number.isFinite;
const surface=x=>norm(x).startsWith("ダ")?"ダ":norm(x).startsWith("芝")?"芝":"";
function day(v){const s=norm(v),m=s.match(/^(\d{4})\D*(\d{2})\D*(\d{2})$/)||s.match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})$/);if(!m)return NaN;const y=+m[1],mo=+m[2],d=+m[3],t=Date.UTC(y,mo-1,d);return y>=1990&&y<=2100&&new Date(t).getUTCFullYear()===y&&new Date(t).getUTCMonth()===mo-1&&new Date(t).getUTCDate()===d?t:NaN}
const mean=a=>{a=a.filter(finite);return a.length?a.reduce((s,x)=>s+x,0)/a.length:NaN};
const med=a=>{a=a.filter(finite).sort((a,b)=>a-b);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:NaN};
const sd=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)))};
const clip=x=>Math.max(0,Math.min(1,x));
const head=x=>norm(x).replace(/[\s_]/g,"").toUpperCase();
const isJRA=v=>venues.has(norm(v))||/^\d*[札函福新東中名京阪小]\d*[A-C]?$/.test(norm(v));
const hold=(reason,axis=null)=>({status:"hold",reason,axis,version:VERSION});
const juvenile=name=>/阪神ジュベナイルフィリーズ|阪神JF|朝日杯フューチュリティ|朝日杯FS|ホープフルS|ホープフルステークス|2歳/.test(norm(name).replace(/[\s・]/g,""));
function canonicalMeta(m={}){
 m=m||{};
 return {date:norm(m.date),venue:norm(m.venue),raceName:norm(m.raceName),grade:norm(m.grade).toUpperCase(),surface:surface(m.surface),distance:num(m.distance),fieldSize:num(m.fieldSize),going:norm(m.going)};
}
function scope(m){
 m=canonicalMeta(m||{});
 const missing=[];
 if(!finite(day(m.date)))missing.push(["raceDate","日付"]);
 if(!m.venue)missing.push(["venue","競馬場"]);
 if(!m.grade)missing.push(["grade","格（G1・G2・G3・OP・L・3勝）"]);
 if(!m.surface)missing.push(["surface","芝・ダート"]);
 if(!Number.isInteger(m.distance)||m.distance<=0)missing.push(["distance","距離"]);
 if(!Number.isInteger(m.fieldSize)||m.fieldSize<=0)missing.push(["fieldSize","頭数"]);
 if(missing.length)return {status:"hold",reason:"入力を確認："+missing.map(x=>x[1]).join("・"),missing:missing.map(x=>x[0])};
 const n=num(m.fieldSize);
 if(!venues.has(m.venue)||!Number.isInteger(n)||n<12||n>18||!surface(m.surface)||!Number.isInteger(num(m.distance))||num(m.distance)<=600||/障害|ジャンプ|J[・.\s-]*G(?:[123]|I{1,3})/i.test(norm(m.raceName))||(!graded.has(m.grade)&&!non.has(m.grade)))return {status:"skip",reason:"対象外：JRA平地・3勝以上・12〜18頭"};
 if(juvenile(m.raceName))return {status:"skip",reason:"2歳戦は固定条件の検証対象外（旧方式の参考分析を利用できます）"};
 return {status:"ok",kind:graded.has(m.grade)?"graded":"non"};
}
function parseHistory(rows,headers,meta){
 const aliases={name:["馬名"],date:["日付","日付S","年月日","レース日"],venue:["開催","場所","競馬場"],surface:["芝・ダート","芝・ダ","芝ダ","芝ダート"],distance:["距離"],field:["頭数","出走頭数"],finish:["確定着順","着順"],age:["年齢"],abnormal:["異常コード"],rid:["レースID(新)","レースID(新・馬番無16桁)"],c1:["1角","通過1"],c2:["2角","通過2"],c3:["3角","通過3"],c4:["4角","通過4"]};
 const map=Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,a.map(head).map(h=>headers.find(x=>head(x)===h)).find(Boolean)]));
 const missing=["name","date","venue","surface","distance","field","finish","rid"].filter(k=>!map[k]);
 if(missing.length||!["c1","c2","c3","c4"].some(k=>map[k]))return {ok:false,reason:"履歴列不足： "+missing.join("・")+"（通過順位・レースID等が必要）"};
 const cutoff=day(meta.date), y=new Date(cutoff).getUTCFullYear(), byName=new Map(), ages=new Map(), seen=new Map(), conflict=new Set();let excluded=0,unknownId=0;
 for(const r of rows){const v=k=>map[k]?r[map[k]]:undefined,name=norm(v("name")),d=day(v("date"));if(!name||!finite(d)||d>=cutoff)continue;
  const age=num(v("age"));if(Number.isInteger(age)&&age>=2&&age<=25){const current=age+y-new Date(d).getUTCFullYear();if(!ages.has(name))ages.set(name,new Set());ages.get(name).add(current);}
  const s=surface(v("surface")),f=num(v("field")),fin=num(v("finish")),dist=num(v("distance")),ab=norm(v("abnormal"));
  if(!isJRA(v("venue"))||!s||!(Number.isInteger(f)&&f>=2&&Number.isInteger(fin)&&fin>=1&&fin<=f&&finite(dist)&&dist>600)||(map.abnormal&&ab!==""&&num(ab)!==0)){excluded++;continue;}
  const id=norm(v("rid"));if(!/^\d{16}(\d{2})?$/.test(id)||id.slice(0,8)!==new Date(d).toISOString().slice(0,10).replace(/-/g,"")){unknownId++;continue;}
  const pos=["c1","c2","c3","c4"].map(k=>num(v(k))).find(x=>Number.isInteger(x)&&x>=1&&x<=f);if(!finite(pos))continue;
  const rec={date:d,id:id.slice(0,16),surface:s,dist,field:f,finish:fin,pos,front:clip((f-pos)/(f-1))},key=name+"|"+rec.id,sig=JSON.stringify(rec);
  if(seen.has(key)){if(seen.get(key)!==sig)conflict.add(key);continue;}seen.set(key,sig);
  if(!byName.has(name))byName.set(name,[]);byName.get(name).push(rec);
 }
 if(conflict.size||unknownId)return {ok:false,reason:conflict.size?"同一過去レースに矛盾する履歴があります":"過去レースIDが不明または日付不一致です"};
 for(const [name,a] of byName)a.sort((a,b)=>b.date-a.date||b.id.localeCompare(a.id));
 return {ok:true,byName,ages,excluded};
}
function pdi(a,meta){const d=day(meta.date),s=surface(meta.surface),dist=num(meta.distance),h=a.filter(r=>r.date<d&&r.date>=d-730*86400000&&r.surface===s&&Math.abs(r.dist-dist)<=400&&finite(r.front));const n=h.length,x=h.map(r=>r.front),y=h.map(r=>Number(r.finish<=3)-3/r.field),xm=mean(x),ym=mean(y);return {n,value:n>=2?x.reduce((t,v,i)=>t+(v-xm)*(y[i]-ym),0)/(n+5):NaN}}
function p10Base(a,s){const h3=a.slice(0,3),h5=a.slice(0,5),same=a.filter(r=>r.surface===s).slice(0,3),p=h3.map(r=>r.pos),nn=h3.map(r=>1-r.front),f=h5.map(r=>r.front);
 return [med(p),mean(p),sd(p),mean(p.map(v=>Number(v>=10))),med(nn),mean(nn),p[0]??NaN,nn[0]??NaN,p.length?Number(p[0]>=10):NaN,mean(f),sd(f),mean(h5.map(r=>Number(r.pos===1))),mean(h5.map(r=>Number(r.pos<=3))),mean(same.map(r=>1-r.front)),mean(same.map(r=>Number(r.pos>=10))),mean(h3.map(r=>r.field)),a.length];}
function risk(rows,history,meta,M){if(M?.version!=="position-risk-runtime-v2"||M.features?.length!==22||!["coef","imputer_median","scaler_mean","scaler_scale"].every(k=>Array.isArray(M[k])&&M[k].length===22&&M[k].every(finite))||!M.scaler_scale.every(x=>x>0)||!finite(M.intercept))return null;
 const n=rows.length, s=surface(meta.surface),bs=rows.map(r=>p10Base(history.byName.get(norm(r.name))||[],s));
 const predict=x=>{let z=M.intercept;for(let i=0;i<22;i++)z+=M.coef[i]*(((finite(x[i])?x[i]:M.imputer_median[i])-M.scaler_mean[i])/M.scaler_scale[i]);return 1/(1+Math.exp(-z))};
 return rows.map((r,i)=>{const o=bs.filter((_,j)=>j!==i),b=bs[i],x=[...b,n,mean(o.map(v=>v[9])),mean(o.map(v=>v[11])),mean(o.map(v=>v[12])),mean(o.map(v=>finite(v[9])?Number(v[9]>=.7):NaN))],p=predict(x),neutral=predict([...x.slice(0,18),.576,.086,.293,.333]);return {no:r.no,name:r.name,p10:p,impact:p-neutral,histN:b[16],pdi:pdi(history.byName.get(norm(r.name))||[],meta)};});
}
function parseOdds(text,rows){const raw=norm(text);if(!raw)return {status:"empty"};const map=new Map();
 for(const line of raw.split(/\r?\n/)){if(!line.trim())continue;const m=line.trim().match(/^(\d+)[,\s]+(\d+(?:\.\d+)?)$/);if(!m||map.has(+m[1])||!(+m[2]>=1&&finite(+m[2])))return {status:"invalid"};map.set(+m[1],+m[2]);}
 if([...map.keys()].some(k=>!rows.some(r=>+r.no===k)))return {status:"invalid"};
 if(map.size<rows.length)return {status:"partial",count:map.size};
 if(map.size!==rows.length||rows.some(r=>!map.has(+r.no)))return {status:"invalid"};
 const list=rows.map(r=>({no:+r.no,od:map.get(+r.no)})).sort((a,b)=>a.od-b.od||a.no-b.no);
 if(list[0].od===list[1].od||list[5].od===list[6].od)return {status:"tie"};
 return {status:"ready",list};
}
function evaluateStrict({meta,ability,finish,history,model,odds="",confirmed=false,adultConfirmed=false}){
 meta=canonicalMeta(meta);
 const sc=scope(meta);if(sc.status!=="ok")return {...sc,version:VERSION};
 if(!ability?.ready||!finish?.ready||!Array.isArray(ability.rows)||!Array.isArray(finish.rows))return hold("Ability・M3の計算待ち");
 const expected=sc.kind==="graded"?"C":"v1";
 if(ability.activeModel!==expected){const v=ability.rows.find(r=>+r.abilityRank===1),m=v&&finish.rows.find(r=>+r.no===+v.no&&norm(r.name)===norm(v.name));return {...hold("対象Ability未成立："+expected+"｜"+(ability.abilityC?.reason||"自動代替なし")),reference:v&&m?{no:+v.no,name:norm(v.name),ar:1,mr:+m.finishRank,ability:ability.activeModel}:null};}
 const n=num(meta.fieldSize),a=ability.rows.slice().sort((a,b)=>num(a.abilityRank)-num(b.abilityRank)),m=finish.rows.slice().sort((a,b)=>num(a.finishRank)-num(b.finishRank));
 if(a.length!==n||m.length!==n||new Set(a.map(r=>+r.no)).size!==n||new Set(a.map(r=>norm(r.name))).size!==n||new Set(m.map(r=>+r.no)).size!==n||a.some((r,i)=>!norm(r.name)||!Number.isInteger(+r.no)||+r.no<1||+r.no>n||num(r.abilityRank)!==i+1||!finite(num(r.logit)))||m.some((r,i)=>num(r.finishRank)!==i+1||!finite(num(r.score))||!a.some(z=>+z.no===+r.no&&norm(z.name)===norm(r.name))))return hold("全頭の馬番・馬名・順位を照合できません");
 const r=a[0],mr=m.find(x=>+x.no===+r.no),axis={no:+r.no,name:norm(r.name),ar:1,mr:+mr.finishRank,ability:expected};
 if(ability.leaderAmbiguous||finish.m3Top3BoundaryAmbiguous||finish.m3LeaderAmbiguous||a.slice(0,3).some((r,i)=>Math.abs(num(r.logit)-num(a[i+1].logit))<=EPS)||m.slice(0,3).some((r,i)=>Math.abs(num(r.score)-num(m[i+1].score))<=EPS))return hold("上位順位が同点のため保留",axis);
 if(!history?.ok)return hold(history?.reason||"位置取り履歴の読込待ち",axis);
 const ageSets=a.map(r=>history.ages.get(norm(r.name)));
 if(ageSets.some(s=>s&&[...s].some(x=>x<3)))return {status:"skip",axis,reason:"2歳馬を含むため固定条件の対象外",version:VERSION};
 if(ageSets.some(s=>s&&s.size>1))return hold("年齢履歴に不一致があります",axis);
 if(ageSets.some(s=>!s?.size)&&!adultConfirmed)return hold("年齢情報不足：3歳以上のレースであることを確認してください",axis);
 const rr=risk(a,history,meta,model);if(!rr)return hold("P10固定係数の読込待ち／不一致",axis);const q=rr.find(x=>+x.no===axis.no);Object.assign(axis,{p10:q.p10,impact:q.impact,histN:q.histN,pdi:q.pdi.value,pdiN:q.pdi.n});
 const checks=[{label:"Ability",value:expected+" 1位",pass:true},{label:"M3",value:axis.mr+"位（2位以内）",pass:axis.mr<=2},{label:"位置取り履歴",value:q.histN+"走（2走以上）",pass:q.histN>=2},{label:"P10",value:(100*q.p10).toFixed(1)+"%（"+(sc.kind==="graded"?"50":"65")+"%未満）",pass:q.p10<(sc.kind==="graded"?.5:.65)}];
 if(sc.kind==="graded")checks.push({label:"Pressure Impact",value:(q.impact*100).toFixed(2)+"pt（0以下）",pass:q.impact<=0});
 else checks.push({label:"PDI代理値",value:finite(q.pdi.value)?q.pdi.value.toFixed(5)+"（0以下）・"+q.pdi.n+"走":"履歴不足・"+q.pdi.n+"走",pass:q.pdi.n>=2? q.pdi.value<=0:null});
 const fail=checks.find(x=>x.pass===false&&x.label!=="位置取り履歴");
 const result=(status,reason)=>({status,reason,axis,checks,kind:sc.kind,version:VERSION});
 if(axis.mr>2)return result("skip","見送り：M3が3位以下");
 if(q.histN<2||checks.some(x=>x.pass===null))return result("hold","必要な位置取り／PDI履歴が2走未満");
 if(fail)return result("skip","見送り："+fail.label+"条件未達");
 const o=parseOdds(odds,a);
 if(o.status==="empty")return result("pre","単勝オッズ未入力｜人気条件以外は通過");
 if(o.status==="partial")return result("pre","単勝オッズ "+o.count+"/"+n+"頭｜人気条件以外は通過");
 if(o.status==="invalid")return result("pre","単勝オッズの形式・馬番を確認｜人気条件以外は通過");
 if(o.status==="tie")return result("hold","1位または人気6位境界が同オッズ");
 const j=o.list.findIndex(x=>x.no===axis.no);axis.pop=j+1;axis.odds=o.list[j].od;checks.push({label:"単勝人気",value:axis.pop+"番人気（6番人気以内）",pass:axis.pop<=6});
 if(!confirmed)return result("pre","確定馬番とCSVの一致を確認してください");
 return axis.pop>6?result("skip","見送り：7番人気以下"):result("candidate","固定条件をすべて通過");
}

/* Calendar-month boundary, clamped to the last day of the target month,
 * matching pandas DateOffset(months=6) used in the retrospective study. */
function sixMonthBoundary(date){
 const d=new Date(day(date)), y=d.getUTCFullYear(),m=d.getUTCMonth(),dd=d.getUTCDate();
 if(!finite(d.getTime()))return NaN;
 return Date.UTC(y,m-6,Math.min(dd,new Date(Date.UTC(y,m-5,0)).getUTCDate()));
}
/* Read raw TARGET rows (before JRA/position filtering). An explicit latest
 * start marker is required; cancellation/ambiguous latest rows are unknown.
 * Includes overseas and obstacle starts and an identifiable DNF. */
function parseRest(rows,headers,meta){
 const aliases={name:["馬名"],date:["日付","日付S","年月日","レース日"],prev:["何走前"],career:["何走目"],finish:["確定着順","着順"],abnormal:["異常コード"]};
 const map=Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,a.map(head).map(h=>headers.find(x=>head(x)===h)).find(Boolean)]));
 const out=new Map();if(!map.name||!map.date||!map.prev||!map.career||!map.finish)return out;
 const cutoff=day(meta.date),b=sixMonthBoundary(meta.date),groups=new Map();
 for(const r of rows){const v=k=>map[k]?r[map[k]]:undefined,name=norm(v("name"));if(!name)continue;const d=day(v("date")),p=num(v("prev")),career=num(v("career")),f=norm(v("finish")),ab=norm(v("abnormal"));if(!groups.has(name))groups.set(name,[]);groups.get(name).push({d,p,career,f,ab});}
 for(const [name,g] of groups){
  const latest=g.filter(r=>r.p===1);if(!latest.length)continue;
  const u=latest[0];if(latest.some(r=>JSON.stringify(r)!==JSON.stringify(u)))continue;
  if(!finite(u.d)||u.d>=cutoff||!Number.isInteger(u.career)||u.career<1||g.some(r=>!finite(r.d)||r.d>u.d||r.career>u.career))continue;
  const normal=/^\d+$/.test(u.f)&&+u.f>=1&&(u.ab===""||u.ab==="0");
  const dnf=/^(止|中止|競走中止)$/.test(u.f)&&u.ab==="3";
  if(!normal&&!dnf)continue;
  out.set(name,{days:(cutoff-u.d)/86400000,previous:new Date(u.d).toISOString().slice(0,10),long:u.d<=b});
 }return out;
}
function evaluate(args){
 const {ability,finish,history,model,odds="",confirmed=false,adultConfirmed=false}=args,meta=canonicalMeta(args.meta);
 const sc=scope(meta);if(sc.status!=="ok")return {...sc,version:VERSION};
 // Preserve scope, model eligibility, full-roster, tie, age and model guards.
 const old=evaluateStrict(args);
 if(!old.checks)return old;
 const a=ability.rows.slice().sort((x,y)=>+x.abilityRank-+y.abilityRank),m=finish.rows,rr=risk(a,history,meta,model),n=a.length;
 const o=parseOdds(odds,a),complete=o.status==="ready",limit=sc.kind==="graded"?.5:.65;
 const candidates=a.slice(0,2).map(r=>{
  const q=rr.find(x=>+x.no===+r.no),mr=m.find(x=>+x.no===+r.no),rest=history.rest?.get(norm(r.name)),axis={no:+r.no,name:norm(r.name),ar:+r.abilityRank,mr:+mr.finishRank,ability:ability.activeModel,p10:q.p10,impact:q.impact,histN:q.histN,pdi:q.pdi.value,pdiN:q.pdi.n,restDays:rest?.days??null,previousStart:rest?.previous??null};
  const checks=[{label:"Ability",value:axis.ability+" "+axis.ar+"位（2位以内）",pass:true},{label:"M3",value:axis.mr+"位（3位以内）",pass:axis.mr<=3},{label:"位置取り履歴",value:q.histN+"走（2走以上）",pass:q.histN>=2},{label:"P10",value:(100*q.p10).toFixed(1)+"%（"+(100*limit)+"%未満）",pass:q.p10<limit},{label:"休養期間",value:rest?rest.days+"日（6か月未満）":"前走日を確認できません",pass:!!rest&&!rest.long}];
  if(complete){const j=o.list.findIndex(x=>x.no===axis.no);axis.pop=j+1;axis.odds=o.list[j].od;checks.push({label:"単勝人気",value:axis.pop+"番人気（6番人気以内）",pass:axis.pop<=6});}
  checks.push({label:"Pressure Impact",value:(q.impact*100).toFixed(2)+"pt",pass:null,reference:true},{label:"PDI代理値",value:finite(q.pdi.value)?q.pdi.value.toFixed(5)+"・"+q.pdi.n+"走":"履歴不足・"+q.pdi.n+"走",pass:null,reference:true});
  return {axis,checks,pass:checks.every(x=>x.reference||x.pass===true)};
 });
 const selected=candidates.find(x=>x.pass),display=selected||candidates[0],comparison={version:"axis-top3-policy-20261212-v1",status:old.status,reason:old.reason,axis:old.axis};
 const result=(status,reason)=>({status,reason,axis:display.axis,checks:display.checks,kind:sc.kind,version:VERSION,comparison,candidates});
 if(!selected)return result("skip","見送り：Ability上位2頭に全条件を満たす馬なし");
 if(o.status==="tie")return result("hold","1位または人気6位境界が同オッズ");
 if(!complete)return result("pre",o.status==="empty"?"単勝オッズ未入力｜人気条件以外は通過":o.status==="partial"?"単勝オッズ "+o.count+"/"+n+"頭｜人気条件以外は通過":"単勝オッズの形式・馬番を確認｜人気条件以外は通過");
 if(!confirmed)return result("pre","確定馬番とCSVの一致を確認してください");
 return result("candidate","Ver.2の選定条件をすべて通過");
}

// Same frozen partner model and market calibration as legacy Axis8, applied
// to the NEW confirmed axis. The partner gate does not change the axis verdict.
// Read-only market comparison; never becomes a selected partner or a purchase signal.
function marketReferencePairs(P,market,ai){
 const pairs=[];
 for(let i=0;i<market.length;i++)for(let j=i+1;j<market.length;j++)pairs.push(market[i].od*market[j].od);
 const rows=market.flatMap((h,j)=>j===ai?[]:[{opp:h.no,name:h.name,pair_rank:1+pairs.filter(v=>v<market[ai].od*h.od).length,q:P.q?.[ai]?.[j],w:P.wide?.[ai]?.[j]}]).filter(h=>h.pair_rank<=30);
 const rank=k=>rows.filter(h=>finite(h[k])&&h[k]>=0&&h[k]<=1).sort((a,b)=>b[k]-a[k]||a.opp-b.opp).slice(0,2).map(h=>({opp:h.opp,name:h.name,pair_rank:h.pair_rank,rawMarketJoint:h[k]}));
 return {q:rank("q"),w:rank("w"),referenceOnly:true};
}
function partners({verdict,meta,rows,odds,confirmed,core,predictor}){
 const result=(status,reason,extra={})=>({status,reason,...extra});
 if(verdict?.status==="skip")return result("skip","レース見送り｜相手馬も見送り");
 if(verdict?.status!=="candidate")return result("hold",verdict?.status==="pre"?"全頭の単勝オッズと確定馬番の確認後に表示します。":"軸馬判定待ち");
 if(!confirmed||!verdict.axis||!Array.isArray(rows)||rows.length!==num(meta?.fieldSize))return result("hold","軸・全頭の照合待ち");
 if(!core?.pl||!core?.cal||!predictor?.predict)return result("hold","既存相手馬モデルの読込待ち");
 if(new Set(rows.map(h=>+h.no)).size!==rows.length||rows.some(h=>!norm(h.name)))return result("hold","出走馬の照合不一致");
 const o=parseOdds(odds,rows);if(o.status!=="ready")return result("hold","全頭の単勝オッズを確認してください");
 const market=o.list.map(h=>({no:h.no,od:h.od,name:norm(rows.find(r=>+r.no===h.no)?.name)}));
 const i=market.findIndex(h=>h.no===+verdict.axis.no);
 if(i<0||market[i].name!==norm(verdict.axis.name)||i+1!==verdict.axis.pop||market[i].od!==verdict.axis.odds)return result("hold","新しい軸馬とオッズの照合不一致");
 try{
  const P=core.pl(market);if(!P)return result("hold","市場確率の整合性エラー");
  const c=[P.p[i],P.two[i],P.three[i]].map((v,k)=>core.cal(v,meta.grade,market.length,k));
  if(c.some(v=>!finite(v)||v<0||v>1)||!(c[0]<=c[1]&&c[1]<=c[2]))return result("hold","市場較正確率の整合性エラー");
  const p=predictor.predict({eligible:true,axis_no:market[i].no,axis_cal:c[2],horses:market.map(h=>({no:h.no,odds:h.od}))});
  if(p?.status!=="evaluated"){
   const gated=p?.reason==="axis_gate";
   const reference=gated&&c[2]<.5?marketReferencePairs(P,market,i):null;
   return result(gated?"skip":"hold",gated?"相手馬のみ見送り｜既存相手馬モデルの軸3着内較正確率50%条件未達":"相手馬モデルの判定保留",{axis:verdict.axis,axisCal:c[2],...(reference?{marketReference:reference}:{})});
  }
  const convert=list=>list.map(h=>({...h,name:market.find(z=>z.no===h.opp)?.name||""}));
  return result("evaluated","既存の馬連・ワイド選定式を新軸に適用（参考）",{axis:verdict.axis,axisCal:c[2],q:convert(p.policies.q.gate_adaptive_mean1),w:convert(p.policies.w.gate_fixed2),p2:p.axis.p2_research,p3:p.axis.p3_research,version:p.version});
 }catch(e){return result("hold","相手馬の計算エラー："+String(e?.message||e))}
}
// Ability C raw-score gap thresholds fixed in the 2022–24 development
// sample, tested on 2025–26. Diagnostic display only; not a decision gate.
const ABILITY_C_GAP_LIMITS=Object.freeze([0.6273160062835695,1.1044491359009454,1.5846446928759925]);
function abilityGapTier(gap){
 if(!finite(gap)||gap<0)return null;
 return gap<=ABILITY_C_GAP_LIMITS[0]?"A":gap<=ABILITY_C_GAP_LIMITS[1]?"B":gap<=ABILITY_C_GAP_LIMITS[2]?"C":"D";
}
// Read-only full-field ranking view; do not use these rows for any verdict.
function fullRanks(ability,finish,fieldSize){
 const n=num(fieldSize),a=ability?.rows,m=finish?.rows;
 if(!ability?.ready||!finish?.ready||!["C","v1"].includes(ability.activeModel)||!Number.isInteger(n)||n<1||n>18||!Array.isArray(a)||!Array.isArray(m)||a.length!==n||m.length!==n)return [];
 const byNo=new Map(m.map(r=>[num(r.no),r])),validRank=r=>Number.isInteger(r)&&r>=1&&r<=n;
 if(byNo.size!==n||new Set(a.map(r=>num(r.no))).size!==n||new Set(a.map(r=>norm(r.name))).size!==n||new Set(a.map(r=>num(r.abilityRank))).size!==n||new Set(m.map(r=>num(r.finishRank))).size!==n)return [];
 const rows=[];
 // Reference the maximum raw score of the entire field, including horses
 // with sparse history. Never normalize or substitute a different leader.
 const raw=a.map(r=>num(r.logit)),leader=ability.activeModel==="C"&&raw.every(finite)?Math.max(...raw):NaN;
 for(const h of a){
  const no=num(h.no),name=norm(h.name),f=byNo.get(no),ar=num(h.abilityRank),mr=num(f?.finishRank);
  if(!validRank(no)||!name||!f||norm(f.name)!==name||!validRank(ar)||!validRank(mr))return [];
  const gap=finite(leader)?leader-num(h.logit):null,historyN=num(h.histN);
  const calculated=abilityGapTier(gap),insufficient=calculated!==null&&(!Number.isInteger(historyN)||historyN<1);
  const tier=insufficient?"insufficient":calculated;
  const contextMissing=calculated!==null&&num(h.contextPairN)===0;
  const eloPartial=calculated!==null&&num(h.eloTotal)>num(h.eloMatched);
  rows.push({no,name,ar,mr,aTie:num(h.abilityTieSize)>1,mTie:num(f.m3TieSize)>1,tier,gap,historyN:finite(historyN)?historyN:null,contextMissing,eloPartial});
 }
 return rows.sort((a,b)=>a.no-b.no);
}
const API=Object.freeze({VERSION,canonicalMeta,scope,parseHistory,parseRest,sixMonthBoundary,pdi,p10Base,risk,parseOdds,evaluate,evaluateStrict,partners,fullRanks,abilityGapTier,ABILITY_C_GAP_LIMITS});
root.RSAAxisTop3PolicyV1=API;if(typeof module!=="undefined"&&module.exports)module.exports=API;
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),v=id=>String($(id)?.value??""),meta=()=>canonicalMeta({date:v("raceDate"),venue:v("venue"),raceName:v("raceName"),grade:v("grade"),surface:v("surface"),distance:v("distance"),fieldSize:v("fieldSize"),going:v("going")});
const inputs=new Set(["raceDate","venue","raceName","grade","surface","distance","fieldSize","going","csvFile"]);
let captured=null,token=0,model=null,modelError="",pending=false,last=null,history=null,legacy=false,activeTab="axis",rankSort="no",stage="1",runInput=null,autoTimer=null,autoRevision=0,capturePending=false,formKey=null,formFile=null;
const key=m=>JSON.stringify(canonicalMeta(m));
const sameMeta=(a,b)=>key(a)===key(b);
function node(tag,txt,cls){const x=D.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x;}
function clear(){formKey=key(meta());formFile=$("csvFile")?.files?.[0]||null;stage="1";selectTab("axis");token++;capturePending=false;captured=null;history=null;if($("axisTop3Confirm"))$("axisTop3Confirm").checked=false;if($("axisTop3Adult"))$("axisTop3Adult").checked=false;publish(hold("入力変更｜再解析してください"));schedule()}
function read(){const m=meta(),sc=scope(m);if(sc.status!=="ok")return {...sc,version:VERSION};
 const t=root.RSAAnalysisTransitionState,c=root.MobileAnalysisCoreState,a=root.M3PureAbilityState,f=root.Finish600State;
 if(t?.status==="running")return hold("解析中");
 if(t?.status==="error")return hold("解析エラー："+String(t.message||"CSVとレース条件を確認してください"));
 if(t?.status!=="ready"||!c?.ready)return hold("CSVを選択して解析してください");
 if(!sameMeta(c.meta,m))return {...hold("レース条件が解析時と異なります。再解析してください"),retry:true};
 if(!captured||captured.file!==$("csvFile")?.files?.[0]||captured.key!==key(m)||captured.g!==t.generation)return {...hold("今回のCSV・解析結果の照合待ち"),retry:!capturePending};
 if(c.generation!==t.generation||f?.generation!==t.generation||!a?.ready||!f?.ready||!(a.at>=t.startedWall&&f.at>=t.startedWall))return {...hold("今回のAbility・M3の計算結果の照合待ち"),retry:true};
 if(!history&&!capturePending)return {...hold("位置取り履歴の読込待ち"),retry:true};
 if(modelError)return hold(modelError);
 return evaluate({meta:m,ability:a,finish:f,history,model,odds:v("oddsPaste"),confirmed:!!$("axisTop3Confirm")?.checked,adultConfirmed:!!$("axisTop3Adult")?.checked});
}
const labels={hold:"判定保留",skip:"見送り",pre:"軸候補（事前）",candidate:"軸候補確定"};
function publish(x){last=x;root.RSAAxisTop3State={...x,at:Date.now(),generation:captured?.g??null,referenceOnly:true,build:BUILD};}
const tabKeys=["axis","partners","formation"],tabBodies={axis:"axisTop3AxisBody",partners:"axisTop3Partners",formation:"axisTop3Formation"};
function selectTab(key){
 if(!tabKeys.includes(key))return;
 if($("axisTop3Panel")?.dataset.compactSkip==="1")key="axis";
 activeTab=key;
 for(const k of tabKeys){
  const b=$("axisTop3Tab-"+k),p=$(tabBodies[k]),selected=k===key;
  if(b){b.setAttribute("aria-selected",String(selected));b.tabIndex=selected?0:-1;}
  if(p)p.hidden=!selected;
 }
}
function paintRanks(){
 const host=$("axisTop3Ranks");if(!host)return;
 host.hidden=true;host.replaceChildren();
 const t=root.RSAAnalysisTransitionState,c=root.MobileAnalysisCoreState,a=root.M3PureAbilityState,f=root.Finish600State,m=meta();
 // Use the same current file/race/generation checks as read(), but not its selection gates.
 if(t?.status!=="ready"||!c?.ready||!sameMeta(c.meta,m)||!captured||captured.file!==$("csvFile")?.files?.[0]||captured.key!==key(m)||captured.g!==t.generation||c.generation!==t.generation||f?.generation!==t.generation||!(a?.at>=t.startedWall&&f?.at>=t.startedWall))return;
 const rows=fullRanks(a,f,m.fieldSize);if(!rows.length)return;
 const fallback=graded.has(m.grade)&&a.activeModel!=="C";
 const canGrade=a.activeModel==="C"&&rows.some(h=>h.gap!==null);
 host.append(node("h3","全馬順位一覧"),node("small",rows.length+"頭"+($("axisTop3Confirm")?.checked?"":"｜CSV仮馬番")+(fallback?"｜Ability C未成立・v1参考":"")));
 const order=["A","B","C","D","insufficient",null],tierLabel=t=>t==="insufficient"?"不足":t||"—";
 if(canGrade){
  const counts=node("div",undefined,"at3tiercounts");
  for(const t of order.slice(0,5)){
   const span=node("span",tierLabel(t)+" "+rows.filter(h=>h.tier===t).length+"頭","at3tiercount at3tier-"+t);counts.append(span);
  }
  host.append(counts);
 }
 const sortBar=node("div",undefined,"at3ranksort");
 for(const [k,label] of [["no","馬番順"],["tier","ランク順"]]){
  const btn=node("button",label);btn.type="button";btn.setAttribute("aria-pressed",String(rankSort===k));
  btn.disabled=k==="tier"&&!canGrade;
  btn.addEventListener("click",()=>{rankSort=k;paintRanks()});sortBar.append(btn);
 }
 if(!canGrade){rankSort="no";sortBar.children[0].setAttribute("aria-pressed","true");sortBar.children[1].setAttribute("aria-pressed","false");}
 host.append(sortBar);
 if(rankSort==="tier"&&canGrade)rows.sort((x,y)=>order.indexOf(x.tier)-order.indexOf(y.tier)||x.ar-y.ar||x.no-y.no);
 const table=node("table",undefined,"at3ranktable"),head=node("thead"),tr=node("tr");
 for(const label of ["馬番・馬名","Ability "+a.activeModel,"ランク","M3"]){const th=node("th",label);th.scope="col";tr.append(th);}head.append(tr);table.append(head);
 const body=node("tbody");
 function rankCell(rank,tie){const td=node("td",rank+"位"+(tie?"※":""));if(rank<=3)td.className="at3ranktop";return td;}
 for(const h of rows){
  const row=node("tr"),name=node("th",h.no+"番 "+h.name);name.scope="row";
  const notes=[];
  if(h.tier==="insufficient")notes.push(h.historyN===0?"高位履歴なし":"高位履歴不明");
  else if(h.tier&&h.historyN===1)notes.push("高位1走");
  if(h.contextMissing)notes.push("比較対戦なし");
  if(h.eloPartial)notes.push("Elo一部未照合");
  if(notes.length)name.append(node("span",notes.join("・"),"at3ranknote"));
  row.append(name,rankCell(h.ar,h.aTie));
  const cell=node("td"),pill=node("span",tierLabel(h.tier),"at3tierpill at3tier-"+(h.tier||"none"));
  cell.append(pill);if(h.gap!==null)cell.append(node("span","差 "+h.gap.toFixed(3),"at3rankgap"));
  row.append(cell,rankCell(h.mr,h.mTie));body.append(row);
 }
 table.append(body);host.append(table);
 if(canGrade){
  host.append(node("small","ランクは正規化前のAbility C首位との差：A≦0.627、B≦1.104、C≦1.585、Dは超過（表示丸め）。不足＝高位履歴0走・不明。研究用の参考分類。"));
  if(rows.some(h=>h.ar===1&&h.tier==="insufficient"))host.append(node("small","※ 首位の高位履歴も不足しているため、能力差は慎重に確認してください。"));
 }else host.append(node("small","能力差ランクは重賞のAbility C成立時のみ表示します。"));
 if(rows.some(h=>h.aTie||h.mTie))host.append(node("small","※ 同点のため馬番等で並べた参考順位。"));
 host.hidden=false;
}
function paintPartners(x){
 const host=$("axisTop3Partners");if(!host)return;
 const z=partners({verdict:x,meta:meta(),rows:root.M3PureAbilityState?.rows,odds:v("oddsPaste"),confirmed:!!$("axisTop3Confirm")?.checked,core:root.RSAAxis8Core,predictor:root.RSAFrozenPartner60V1});
 root.RSAAxisTop3PartnersState={...z,generation:captured?.g??null,referenceOnly:true,at:Date.now()};
 host.replaceChildren();host.append(node("h3","相手馬診断｜馬連・ワイド"),node("p",z.reason));
 if(z.axis)host.append(node("b","軸 "+z.axis.no+"番 "+z.axis.name));
 if(finite(z.axisCal))host.append(node("small","相手馬モデル用 市場較正3着内確率 "+(z.axisCal*100).toFixed(1)+"%（新軸判定には反映しません）"));
 if(z.status==="evaluated"){
  for(const [label,list] of [["馬連",z.q],["ワイド",z.w]]){
   const sec=node("section",undefined,"at3ticket");sec.append(node("strong",label+"｜"+(list.length?"候補 "+list.length+"頭":"見送り")));
   for(const h of list){const line=node("div",undefined,"at3partnerline");line.append(node("b",h.opp+"番 "+h.name),node("span","共同好走推定 "+(100*h.joint_p).toFixed(1)+"%"));sec.append(line);}
   host.append(sec);
  }
 }
 if(z.status==="skip"&&z.marketReference?.referenceOnly){
  const sec=node("section",undefined,"at3ticket");sec.append(node("strong","市場ベース参考順位｜正式な相手候補なし"),node("p","50%条件を満たさないため見送りは維持。単勝市場から推定した参考順位のみ表示（未検証）。"));
  for(const [label,list] of [["馬連",z.marketReference.q],["ワイド",z.marketReference.w]]){
   sec.append(node("strong",label+"｜参考上位 "+list.length+"頭"));
   for(const [i,h] of list.entries()){const line=node("div",undefined,"at3partnerline");line.append(node("b",(i+1)+"位｜"+h.opp+"番 "+h.name),node("span","市場ペア順位 "+h.pair_rank+"位"));sec.append(line);}
  }host.append(sec);
 }
 host.append(node("small","既存係数・閾値は変更なし。新軸との組み合わせの過去検証は未実施。購入推奨・期待値保証ではありません。"));
}
// The existing formation renderer consumes the current generation's queue only.
function paintFormation(x){
 const host=$("axisTop3Formation");if(!host)return;host.replaceChildren();host.append(node("h3","展開隊列"));
 if(!["candidate","pre"].includes(x.status)){host.append(node("p","軸候補・隊列の計算待ち"));return;}
 const api=root.RSAAxis8Core,t=root.RSAAnalysisTransitionState,c=root.MobileAnalysisCoreState,q=root.ValidatedQueueState,a=root.M3PureAbilityState;
 if(!api?.formation||!api?.verticalFormation||!captured||!a?.ready||!Array.isArray(a.rows)){host.append(node("p","隊列モデルの読込待ち"));return;}
 const roster=a.rows.map(h=>({no:String(h.no),name:h.name}));
 const z=root.RSAAxisTop3PartnersState,selected=z?.status==="evaluated"&&z.generation===t?.generation&&z.axis?.no===x.axis.no?Array.from(new Set([...z.q,...z.w].map(h=>String(h.opp)))).map(no=>({no})):[];
 let form;try{form=api.formation({ready:true,rows:roster,axis:{...x.axis,no:String(x.axis.no)}},selected,q,root.PositionRiskState,c,t,t?.startedWall);}catch(e){host.append(node("p","隊列計算を確認してください"));return;}
 if(!form?.ready){host.append(node("p",form?.reason||"今回の隊列計算待ち"));return;}
 host.append(node("small",($("axisTop3Confirm")?.checked?"":"仮馬番・参考｜")+"予測位置。進路や間隔は実測ではありません。"));
 if(form.pace){const names=["強前傾","前傾","平均〜やや後傾","スロー"];host.append(node("p","RPCI "+names[form.pace.indexOf(Math.max(...form.pace))]+"｜先行圧 "+form.pressure));}
 const bar=node("div",undefined,"at3stages");
 for(const [k,label] of [["1","初角"],["3","3角"],["4","4角"]]){const b=node("button",label);b.type="button";b.setAttribute("aria-pressed",String(stage===k));b.addEventListener("click",()=>{stage=k;paintFormation(last)});bar.append(b);}host.append(bar);
 let plot;try{
  if(stage==="1")plot=api.verticalFormation(form);
  else {const corners=api.cornerProjection(form,root.RaceCorner34V1,{...meta(),distance:num(meta().distance)});if(!corners?.ready){host.append(node("p",corners?.reason||"3・4角の予測待ち"));return;}plot=api.lateFormation({...form,corners},stage);}
 }catch(e){host.append(node("p","隊列の表示を確認してください"));return;}
 const graphic=node("div",undefined,"at3map");graphic.innerHTML=plot.svg;host.append(graphic);
 if(plot.unknown?.length)host.append(node("small","位置未確定："+plot.unknown.map(h=>h.no+"番 "+h.name).join("、")));
 const list=node("details"),title=node("summary","全頭の予測番手");list.append(title);
 for(const h of plot.known||[]){const line=node("div",undefined,"at3partnerline");line.append(node("b",h.no+"番 "+h.name),node("span",Number.isFinite(h.rank)?h.rank.toFixed(1)+"番手":"未確定"));list.append(line);}host.append(list);
 host.append(node("small","紫：軸候補／緑：確定した相手候補。オッズ未入力時も初角・3角・4角の参考予測を表示します。"));
}
function compactSkip(x){
 // Keep correctable input/processing holds distinct from a completed non-selection.
 return x.status==="skip"||x.status==="hold"&&root.RSAAnalysisTransitionState?.status==="ready"&&(/対象Ability未成立|上位順位が同点|必要な位置取り／PDI履歴が2走未満/.test(x.reason));
}
function placePanel(panel,mode){
 const main=D.querySelector("main.view"),base=$("rsaAnalysisFeedback")||$("analyzeBtn");if(!main||!base)return;
 let anchor=base;while(anchor.parentElement&&anchor.parentElement!==main)anchor=anchor.parentElement;
 if(anchor.parentElement!==main){main.append(panel,mode);return;}
 if(anchor.nextElementSibling!==panel)anchor.insertAdjacentElement("afterend",panel);
 if(panel.nextElementSibling!==mode)panel.insertAdjacentElement("afterend",mode);
}
function paint(){pending=false;if(!$("axisTop3Panel"))return;D.documentElement.dataset.axisTop3Mode=legacy?"legacy":"new";const panel=$("axisTop3Panel"),out=$("axisTop3Output"),mode=$("axisTop3Mode");placePanel(panel,mode);let x;try{x=read()}catch(e){x=hold("軸判定の計算エラー："+String(e?.message||e));}publish(x);panel.hidden=legacy;out.replaceChildren();const skip=compactSkip(x);panel.dataset.compactSkip=skip?"1":"0";D.documentElement.dataset.axisTop3Skip=!legacy&&skip?"1":"0";panel.style.setProperty("display",legacy?"none":"block","important");mode.style.setProperty("display",!legacy&&skip?"none":"block","important");
 const h=node("h3",skip?"見送り":labels[x.status]||"判定保留","at3verdict");h.dataset.status=skip?"skip":x.status;out.append(h);if(!skip)out.append(node("p",x.reason||""));
 const currentMeta=meta();if(currentMeta.surface==="ダ"&&currentMeta.distance>=1800)out.append(node("small","ダート1800m以上：分析対象に拡張。既存条件の適用結果であり、この距離帯の再検証・正式予算運用は未実施。"));
 if(!skip&&x.missing?.length){const b=node("button","不足項目を入力");b.type="button";b.addEventListener("click",()=>{const setup=$("mpuSetup");if(setup)setup.open=true;const target=$(x.missing[0]);target?.scrollIntoView?.({block:"center"});target?.focus?.();});out.append(b);}
 if(!skip&&x.retry){const b=node("button","再解析");b.type="button";b.addEventListener("click",()=>{cancelAuto();$("analyzeBtn")?.click();});out.append(b);}
 if(!skip&&x.reference){out.append(node("p","参考（正式軸ではありません）： "+x.reference.no+"番 "+x.reference.name+"｜Ability "+x.reference.ability+" 1位・M3 "+x.reference.mr+"位"));}
 if(!skip&&x.axis){out.append(node("h3",x.axis.no+"番 "+x.axis.name,"at3horse"));if(!$("axisTop3Confirm").checked)out.append(node("small","馬番はCSV出力順の仮番号。確定馬番との照合が必要です。"));
  if(x.checks){const list=node("div",undefined,"at3checks");for(const ch of x.checks){const line=node("div",undefined,"at3line");line.append(node("b",ch.label),node("span",ch.value),node("strong",ch.reference?"参考":ch.pass===null?"保留":ch.pass?"✓":"×",ch.pass===true?"at3pass":ch.pass===false?"at3fail":""));list.append(line);}out.append(list);}
  else out.append(node("p","Ability "+x.axis.ar+"位｜M3 "+x.axis.mr+"位"));
 }
 if(x.status==="pre")out.append(node("small","オッズ入力後に6番人気以内を確認します。市場の較正確率による制限はありません。"));
 paintRanks();paintPartners(x);paintFormation(x);selectTab(activeTab);
 if(!legacy){const status=$("rsaDiagStatus"),detail=$("rsaDiagDetail");if(status)status.textContent=skip?"見送り":labels[x.status]||"判定保留";if(detail)detail.textContent=skip?"":(x.axis?x.axis.name+"｜":"")+x.reason;}
}
function schedule(){if(pending)return;pending=true;root.requestAnimationFrame(paint);}
async function capture(){const t=root.RSAAnalysisTransitionState,c=root.MobileAnalysisCoreState,file=$("csvFile")?.files?.[0],m=meta(),id=++token;captured=null;history=null;capturePending=false;
 if(!file||t?.status!=="ready"||!c?.ready||c.generation!==t.generation||!sameMeta(c.meta,m)||!runInput||runInput.file!==file||runInput.key!==key(m)||runInput.g!==t.generation){schedule();return;}
 captured={g:t.generation,key:key(m),file};capturePending=true;schedule();
 try{const C=root.ShapeCore,buf=root.RSATargetCsvCache?.arrayBuffer?await root.RSATargetCsvCache.arrayBuffer(file):await file.arrayBuffer();const z=C.rowsToObjects(C.parseCSV(C.decode(buf)));if(id!==token||file!==$("csvFile")?.files?.[0]||key(m)!==key(meta()))return;const parsed=parseHistory(z.rows,z.headers,m);const raw=await new Promise((resolve,reject)=>{const reader=new root.FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsArrayBuffer(file);});if(id!==token||file!==$("csvFile")?.files?.[0]||key(m)!==key(meta()))return;const rawRows=C.rowsToObjects(C.parseCSV(C.decode(raw)));parsed.rest=parseRest(rawRows.rows,rawRows.headers,m);history=parsed;}
 catch(e){if(id===token)history={ok:false,reason:"位置取り履歴を読めません"};}finally{if(id===token){capturePending=false;schedule()}}
}
function cancelAuto(){autoRevision++;if(autoTimer!==null){root.clearTimeout(autoTimer);autoTimer=null;}}
function requestAuto(){
 if(legacy)return;
 cancelAuto();const rev=autoRevision,file=$("csvFile")?.files?.[0],m=meta();
 if(!file)return;
 const start=(attempt=0)=>{
  autoTimer=null;if(rev!==autoRevision||file!==$("csvFile")?.files?.[0])return;
  const current=meta(),sc=scope(current);
  if(sc.status!=="ok"){if(sc.status==="hold"&&sc.missing?.length===1&&sc.missing[0]==="fieldSize"&&attempt<20)autoTimer=root.setTimeout(()=>start(attempt+1),250);return;}
  if(key(m)!==key(current)&&!(scope(m).missing?.length===1&&scope(m).missing[0]==="fieldSize"))return;
  const t=root.RSAAnalysisTransitionState;
  if(t?.status==="running"||!root.MobileAnalysisControllerV1?.ready){
   if(attempt<120)autoTimer=root.setTimeout(()=>start(attempt+1),250);return;
  }
  // Use the existing button/controller path; no separate model or synthetic verdict.
  const btn=$("analyzeBtn");if(btn&&!btn.disabled)btn.click();else if(attempt<120)autoTimer=root.setTimeout(()=>start(attempt+1),250);
 };
 autoTimer=root.setTimeout(start,180);
}
function bind(){
 const host=$("analyzeBtn");if(!host)return;const panel=$("axisTop3Panel")||node("section",undefined,"at3panel");panel.id="axisTop3Panel";panel.replaceChildren();const title=node("h2","軸馬診断｜Ver.2");const out=node("div");out.id="axisTop3Output";out.setAttribute("aria-live","polite");
 const confirm=node("label");const cb=node("input");cb.type="checkbox";cb.id="axisTop3Confirm";confirm.append(cb,D.createTextNode(" CSVと確定馬番の一致を全頭確認済み"));
 const age=node("label");const ac=node("input");ac.type="checkbox";ac.id="axisTop3Adult";age.append(ac,D.createTextNode(" 3歳以上のレース（CSVの年齢不足時のみ使用）"));
 const partnerHost=node("section");partnerHost.id="axisTop3Partners";partnerHost.setAttribute("aria-live","polite");partnerHost.setAttribute("role","tabpanel");partnerHost.setAttribute("aria-labelledby","axisTop3Tab-partners");
 const axisBody=node("section");axisBody.id="axisTop3AxisBody";axisBody.setAttribute("role","tabpanel");axisBody.setAttribute("aria-labelledby","axisTop3Tab-axis");axisBody.append(out,node("small","Pressure Impact・PDIは参考のみ。休養は前走日から暦月で判定。前走日不明は除外。正式記録は旧方式とは別です。"));
 const rankHost=node("section");rankHost.id="axisTop3Ranks";rankHost.hidden=true;axisBody.append(rankHost);
 const formationHost=node("section");formationHost.id="axisTop3Formation";formationHost.setAttribute("role","tabpanel");formationHost.setAttribute("aria-labelledby","axisTop3Tab-formation");
 const tabs=node("div",undefined,"at3tabs");tabs.id="axisTop3Tabs";tabs.setAttribute("role","tablist");tabs.setAttribute("aria-label","軸馬・相手馬・展開隊列診断");
 for(const [k,label,target] of [["axis","軸馬","axisTop3AxisBody"],["partners","相手馬","axisTop3Partners"],["formation","展開隊列","axisTop3Formation"]]){
  const b=node("button",label);b.type="button";b.id="axisTop3Tab-"+k;b.setAttribute("role","tab");b.setAttribute("aria-controls",target);
  b.addEventListener("click",()=>selectTab(k));
  b.addEventListener("keydown",e=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();const next=e.key==="Home"?tabKeys[0]:e.key==="End"?tabKeys.at(-1):tabKeys[(tabKeys.indexOf(k)+(e.key==="ArrowRight"?1:tabKeys.length-1))%tabKeys.length];selectTab(next);$("axisTop3Tab-"+next)?.focus();});
  tabs.append(b);
 }
 const shared=node("div",undefined,"at3shared");shared.append(confirm,age);
 panel.append(title,node("small","研究運用 Ver.2｜Ability2位・M3 3位以内・休養6か月未満。未知データで検証中。"),tabs,shared,axisBody,partnerHost,formationHost);panel.dataset.build=BUILD;const build=node("small","版 "+BUILD);build.id="axisTop3Build";panel.append(build);selectTab(activeTab);
 const anchor=$("rsaAnalysisFeedback")||host;anchor.insertAdjacentElement("afterend",panel);
 const mode=$("axisTop3Mode")||node("button","旧Axis8・相手馬・展開・記録を比較表示");mode.textContent="旧Axis8・相手馬・展開・記録を比較表示";mode.type="button";mode.id="axisTop3Mode";panel.insertAdjacentElement("afterend",mode);placePanel(panel,mode);
 mode.addEventListener("click",()=>{legacy=!legacy;cancelAuto();mode.textContent=legacy?"Ver.2に戻る":"旧Axis8・相手馬・展開・記録を比較表示";D.documentElement.dataset.axisTop3Mode=legacy?"legacy":"new";schedule();root.dispatchEvent(new root.CustomEvent("axis8-comparison-changed"));if(!legacy&&!captured)requestAuto();});
 formKey=key(meta());formFile=$("csvFile")?.files?.[0]||null;
 for(const ev of ["input","change"])D.addEventListener(ev,e=>{const id=e.target?.id;if(inputs.has(id)){
  const k=key(meta()),file=$("csvFile")?.files?.[0]||null;
  if(k!==formKey||file!==formFile){cancelAuto();clear();requestAuto();}
  else if(ev==="change"&&!captured&&!runInput&&autoTimer===null)requestAuto();
 }else if(["oddsPaste","axisTop3Confirm","axisTop3Adult"].includes(id))schedule()},true);
 // In the new screen, don't let a manual click start a partial race with an unset grade.
 // The controller's legacy preflight is intentionally left unchanged.
 root.addEventListener("click",e=>{
  if(legacy||e.target?.id!=="analyzeBtn")return;
  const sc=scope(meta());
  if(sc.status==="hold"){e.preventDefault();e.stopImmediatePropagation();cancelAuto();clear();const setup=$("mpuSetup");if(setup)setup.open=true;$(sc.missing?.[0])?.focus?.();schedule();}
 },true);
 D.addEventListener("click",e=>{const id=e.target?.id;if(id==="clearCsvBtn"){cancelAuto();clear();}if(["applyOddsBtn","clearOddsBtn"].includes(id))schedule();
  const btn=e.target?.closest?.("[data-rsa-diag]");if(!legacy&&btn){e.preventDefault();e.stopImmediatePropagation();const k=btn.dataset.rsaDiag;if(k==="axis"||k==="race"){selectTab("axis");panel.scrollIntoView({block:"start"});}else if(k==="partners"||k==="formation"){selectTab(k);panel.scrollIntoView({block:"start"});}else{const msg=$("rsaDiagNotice");if(msg)msg.textContent="展開・記録は旧方式比較で確認してください（新軸と別判定）。";}}},true);
 root.addEventListener("rsa-analysis-start",()=>{cancelAuto();clear();runInput={file:$("csvFile")?.files?.[0],key:key(meta()),g:root.RSAAnalysisTransitionState?.generation};});root.addEventListener("rsa-analysis-error",()=>{clear();runInput=null;});root.addEventListener("rsa-analysis-complete",capture);
 for(const ev of ["m3-pure-ability-ready","finish600-ready","validated-queue-ready","position-risk-ready","axis8-comparison-changed","axis8-snapshot-changed","hidb-nongraded-snapshot-changed","race-corner34-ready","axis8-corner-model-settled","pageshow"])root.addEventListener(ev,schedule);
 root.fetch("data/position_risk_runtime_v2.json",{cache:"force-cache"}).then(r=>{if(!r.ok)throw Error("HTTP");return r.json()}).then(m=>{model=m;schedule()}).catch(()=>{modelError="P10係数を読み込めません。再読込してください";schedule()});
 // Old navigation updates run on the same RAF; re-assert new labels without touching legacy screen/state.
 if(typeof root.MutationObserver==="function"){const obs=new root.MutationObserver(()=>{if(!legacy&&last){const s=$("rsaDiagStatus"),d=$("rsaDiagDetail");const skip=compactSkip(last),a=skip?"見送り":labels[last.status]||"判定保留",b=skip?"":(last.axis?last.axis.name+"｜":"")+last.reason;if(s&&s.textContent!==a)s.textContent=a;if(d&&d.textContent!==b)d.textContent=b;}});
 for(const id of ["rsaDiagStatus","rsaDiagDetail"]){const x=$(id);if(x)obs.observe(x,{childList:true,characterData:true,subtree:true});}}
 schedule();if(root.RSAAnalysisTransitionState?.status==="ready"&&root.MobileAnalysisCoreState?.ready&&sameMeta(root.MobileAnalysisCoreState.meta,meta())){requestAuto();}
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window!=="undefined"?window:globalThis);