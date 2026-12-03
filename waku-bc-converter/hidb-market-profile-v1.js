/* HIDB Phase42: local market history reference. No model or storage writes. */
(function(root){"use strict";
const schema="hidb-market-residual-v1",cols=["date","race_id","venue","surface","distance","field_size","finish","going","grade_code","odds","pci","rpci","last3f","gap600","corner4","market_rank_residual"],venues=["札幌","函館","福島","新潟","東京","中山","中京","京都","阪神","小倉"];
const norm=x=>String(x??"").normalize("NFKC").trim(),finite=x=>typeof x==="number"&&Number.isFinite(x),req=(b,m)=>{if(!b)throw Error(m)};
function day(s){if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+"T00:00:00Z");return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;}
function validate(d){
 req(d?.schema===schema&&JSON.stringify(d.columns)===JSON.stringify(cols),"Database Managerの市場期待差カルテJSONを選択（旧Ver.4は別）");
 req(day(d.through_requested)&&day(d.through_observed)&&day(d.from)&&d.from<=d.through_observed&&d.through_observed<=d.through_requested&&d.horses&&typeof d.horses==="object"&&!Array.isArray(d.horses),"収録期間・データ形式が不正");
 const index=new Map(),races=new Set(),entries=Object.entries(d.horses);let n=0,eligible=0,first="9999-12-31",last="";
 req(entries.length>0&&entries.length<=60000,"個体数上限60,000頭");
 for(const [id,h] of entries){
  req(/^\d{10}$/.test(id)&&typeof h?.name==="string"&&norm(h.name)&&Array.isArray(h.history)&&h.history.length>0,"個体ID・履歴不正");
  const seen=new Set();
  for(const r of h.history){
   req(Array.isArray(r)&&r.length===cols.length&&day(r[0])&&r[0]>=d.from&&r[0]<=d.through_observed&&typeof r[1]==="string"&&/^\d{16}$/.test(r[1])&&r[1].slice(0,8)===r[0].replace(/-/g,"")&&venues[+r[1].slice(8,10)-1]===r[2]&&!seen.has(r[1]),"履歴ID・日付・競馬場不正");
   req(["芝","ダート"].includes(r[3])&&Number.isInteger(r[4])&&r[4]>600&&Number.isInteger(r[5])&&r[5]>=1&&r[5]<=18&&Number.isInteger(r[6])&&r[6]>=1&&r[6]<=r[5],"競走条件・着順不正");
   req([7,8].every(i=>r[i]===null||typeof r[i]==="string")&&r.slice(9).every(x=>x===null||finite(x))&&(r[15]===null||Math.abs(r[15])<=1),"市場期待差・数値列不正");
   seen.add(r[1]);races.add(r[1]);n++;if(r[15]!==null)eligible++;if(r[0]<first)first=r[0];if(r[0]>last)last=r[0];req(n<=400000,"履歴上限400,000走");
  }
  const name=norm(h.name);if(!index.has(name))index.set(name,[]);index.get(name).push(id);
 }
 req(d.counts?.horses===entries.length&&d.counts?.starts===n&&d.counts?.races===races.size&&d.market_coverage?.starts_total===n&&d.market_coverage?.races_total===races.size&&d.market_coverage?.eligible_starts===eligible&&first===d.from&&last===d.through_observed,"収録件数・期間の不整合");
 return {data:d,index};
}
function band(d){return d<=1400?"1400m以下":d<=1800?"1401〜1800m":d<=2200?"1801〜2200m":"2201m以上"}
function conditions(r){return [r[3],r[3]+" "+band(r[4]),r[3]+" "+r[2],r[7]?r[3]+" "+r[7]:null,r[8]];}
function summarize(store,name,id,target,meta){
 req(day(target)&&/^\d{10}$/.test(id)&&store?.index.get(norm(name))?.includes(id),"馬名と確認済み血統登録番号が一致しません");
 const hist=store.data.horses[id].history.filter(r=>r[0]<target).slice().sort((a,b)=>b[0].localeCompare(a[0])||b[1].localeCompare(a[1]));
 const market=hist.filter(r=>r[15]!==null),avg=a=>a.length?a.reduce((s,r)=>s+r[15],0)/a.length:null;
 const surface=meta.surface==="ダ"?"ダート":meta.surface,grade=({G1:"195",G2:"179",G3:"163",L:"115",OP:"131","3勝":"67"})[meta.grade]??null;
 const keys=[surface,surface+" "+band(+meta.distance),surface+" "+meta.venue,meta.going?surface+" "+meta.going:null,grade];
 const effects=keys.map((k,i)=>{const known=market.filter(r=>conditions(r)[i]!=null),a=known.filter(r=>conditions(r)[i]===k),b=known.filter(r=>conditions(r)[i]!==k),n=a.length,m=b.length,eff=n&&m?n*m/(n+m):0;const observed=k==null?[]:hist.filter(r=>conditions(r)[i]===k);return {key:k,n,m,mean:avg(a),effect:k!=null&&n>=5&&m>=5?(avg(a)-avg(b))*eff/(eff+5):null,observed:{starts:observed.length,wins:observed.filter(r=>r[6]===1).length,top3:observed.filter(r=>r[6]<=3).length,marketN:n,mean:k==null?null:avg(a)}};});
 return {n:hist.length,wins:hist.filter(r=>r[6]===1).length,top3:hist.filter(r=>r[6]<=3).length,marketN:market.length,residual:avg(market),effects,history:hist.slice(0,20)};
}

function extractIdentity(grid){
 const map=new Map(),normHead=v=>norm(v).replace(/^\uFEFF/,"").replace(/\s/g,"");
 if(!Array.isArray(grid)||!Array.isArray(grid[0]))return map;
 const head=grid[0].map(normHead),ni=head.indexOf("馬名"),ii=head.indexOf("血統登録番号");
 if(ni<0||ii<0||head.filter(v=>v==="馬名").length!==1||head.filter(v=>v==="血統登録番号").length!==1)return map;
 for(const row of grid.slice(1)){const name=norm(row[ni]),id=norm(row[ii]);if(!name)continue;if(!map.has(name))map.set(name,{ids:new Set(),bad:false});const x=map.get(name);if(id){if(/^\d{10}$/.test(id))x.ids.add(id);else x.bad=true;}}
 const used=new Map();for(const [name,x] of map)for(const id of x.ids){if(!used.has(id))used.set(id,[]);used.get(id).push(name);}
 return new Map([...map].map(([name,x])=>{const id=[...x.ids][0];return [name,x.bad||x.ids.size>1||(id&&used.get(id).length>1)?{status:"conflict"}:id?{status:"csv",id}:{status:"missing"}]}));
}
function resolveIdentity(store,name,date,identity,manual){
 const list=store?.index.get(norm(name))||[],eligible=list.filter(id=>store.data.horses[id].history.some(r=>r[0]<date));
 if(identity?.status==="conflict")return {status:"conflict",eligible};
 if(identity?.status==="csv")return eligible.includes(identity.id)?{status:"csv",id:identity.id,eligible}:{status:list.includes(identity.id)?"no-history":"mismatch",eligible};
 if(identity?.status==="pending")return {status:"pending",eligible};
 if(manual&&eligible.includes(manual))return {status:"manual",id:manual,eligible};
 if(list.length===1&&eligible.length===1)return {status:"name",id:eligible[0],eligible};
 return {status:eligible.length?"ambiguous":"no-history",eligible};
}

root.RSAHIDBMarketProfileV1=Object.freeze({validate,summarize,schema,extractIdentity,resolveIdentity});
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),val=id=>String($(id)?.value??""),txt=(id,t)=>{const el=$(id);if(el)el.textContent=t;};
const fields=["raceDate","venue","raceName","grade","surface","distance","fieldSize","going"];
let store=null,load=0,key="";
function snapshot(){
 const t=root.RSAAnalysisTransitionState;if(t?.status!=="ready")return null;
 const grade=val("grade"),ng=["OP","L","3勝"].includes(grade);let s;
 if(ng){const x=root.RSAHIDBNonGradedReadV1?.getSnapshot();if(!x)return null;const r=x.race;s={generation:x.generation,roster:x.horses,meta:{raceDate:r.date,venue:r.venue,raceName:r.name,grade:r.grade,surface:r.surface,distance:r.distance,fieldSize:r.field_size,going:x.going}};}
 else if(["G1","G2","G3"].includes(grade)){const x=root.RSAAxis8SnapshotV1?.getSnapshot();if(!x?.numberMappingConfirmed)return null;s=x;}
 else return null;
 if(s.generation!==t.generation||fields.some(k=>String(s.meta?.[k]??"")!==val(k))||!day(s.meta.raceDate)||!Array.isArray(s.roster)||s.roster.length!==Number(s.meta.fieldSize)||s.roster.length<12||s.roster.length>18||new Set(s.roster.map(h=>Number(h.no))).size!==s.roster.length||s.roster.some(h=>!norm(h.name)||!Number.isInteger(+h.no)||+h.no<1||+h.no>s.roster.length))return null;
 return s;
}
function matches(s){const h=s?.roster.find(h=>String(h.no)===val("hidb42Horse"));return h&&store?(store.index.get(norm(h.name))||[]).filter(id=>store.data.horses[id].history.some(r=>r[0]<s.meta.raceDate)):[];}
function reset(){if(!$("hidb42Id"))return;$("hidb42Id").value="";txt("hidb42Body","");const m=matches(snapshot());txt("hidb42Candidates",m.length?"馬名一致候補（TARGETで本人照合）："+m.join("、"):"対象日前の馬名一致履歴なし／出走馬を選択");}
function refresh(){if(!$("hidb42Lookup"))return;const s=snapshot(),k=s?JSON.stringify([s.generation,s.meta,s.roster.map(h=>[h.no,h.name])]):"";$("hidb42Lookup").hidden=!s||!store;if(k!==key){key=k;const sel=$("hidb42Horse");sel.replaceChildren();for(const h of [{no:"",name:"出走馬を選択"},...(s?.roster||[]).slice().sort((a,b)=>a.no-b.no)]){const o=D.createElement("option");o.value=String(h.no);o.textContent=h.no?h.no+"番 "+h.name:h.name;sel.append(o);}reset();}}
function show(){txt("hidb42Body","");const s=snapshot(),id=norm(val("hidb42Id")),h=s?.roster.find(h=>String(h.no)===val("hidb42Horse"));if(!s||!h||!matches(s).includes(id)){txt("hidb42Body","今回の確定名簿・個体ID・対象日前履歴を確認してください");return;}
 try{const a=summarize(store,h.name,id,s.meta.raceDate,s.meta),b=$("hidb42Body"),put=(tag,t)=>{const e=D.createElement(tag);e.textContent=t;b.append(e)},pt=v=>v===null?"—":(v*100).toFixed(1)+"pt",pct=(k,n)=>n?(k/n*100).toFixed(1)+"%":"—";
 put("h3",h.name+"｜"+id);put("p","対象日前の収録 "+a.n+"走｜勝率 "+pct(a.wins,a.n)+"｜3着内率 "+pct(a.top3,a.n));put("p","市場期待差平均 "+pt(a.residual)+"（評価可能 "+a.marketN+"走）｜DB終端 "+store.data.through_observed);
 const labels=["芝・ダート","距離帯","競馬場","馬場","クラス"];
 for(const [i,e] of a.effects.entries())put("p",labels[i]+"："+(e.key??"—")+"｜条件/その他 "+e.n+"/"+e.m+"走｜縮小補正後 "+pt(e.effect));
 put("small","条件差は双方5走以上のみ算出。市場期待差は確定オッズによる先着割合の残差で、勝率・能力・将来の適性ではありません。未収録競走あり。");
 put("h4","対象日前の直近20走");for(const r of a.history)put("p",r[0]+" "+r[2]+" "+r[3]+r[4]+"m｜"+r[6]+"/"+r[5]+"着｜市場期待差 "+pt(r[15]));
 }catch(e){txt("hidb42Body",String(e.message||e));}
}
function bind(){if(!$("hidb42File"))return;$("hidb42File").addEventListener("change",async e=>{const token=++load;store=null;reset();refresh();txt("hidb42Status","検証中");try{const f=e.target.files?.[0];req(f&&f.size<=50*1024*1024,"市場期待差JSON（50MiB以下）を選択");const v=validate(JSON.parse(await f.text()));if(token!==load)return;store=v;txt("hidb42Status",v.data.counts.horses.toLocaleString()+"頭 / "+v.data.counts.starts.toLocaleString()+"走｜"+v.data.through_observed+"まで。今回の確定馬番・オッズ照合後に表示。");}catch(err){if(token===load)txt("hidb42Status",String(err.message||err));}finally{if(token===load){refresh();reset();}}});
 $("hidb42Horse").addEventListener("change",reset);$("hidb42Id").addEventListener("input",()=>txt("hidb42Body",""));$("hidb42Show").addEventListener("click",show);
 for(const ev of ["axis8-snapshot-changed","rsa-analysis-start","rsa-analysis-complete","hidb-nongraded-snapshot-changed"])root.addEventListener(ev,refresh);
 for(const ev of ["input","change","click"])D.addEventListener(ev,e=>{if([...fields,"csvFile","oddsPaste","axis8Pairs","axis8Confirm","hidb40Confirm","parseCsvBtn","applyOddsBtn","clearOddsBtn","clearCsvBtn"].includes(e.target?.id)){reset();root.setTimeout(refresh,0);}},true);
 refresh();
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window!=="undefined"?window:globalThis);
