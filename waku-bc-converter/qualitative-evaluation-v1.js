/* Phase 3: read-only descriptive evaluation. No fitting, probability changes or purchase decisions. */
(function(root){"use strict";
const factors=["前走不利","当日馬場","対戦レベル","ラップ適性","展開・進路"];
const directions=["プラス","中立","マイナス","不明"];
const str=x=>typeof x==="string"?x.trim():"",fail=m=>{throw Error(m)};
const norm=x=>str(x).normalize("NFKC");
const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const time=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
function key(r){if(!r||!date(r.raceDate)||!str(r.venue)||!str(r.raceName))fail("レース識別情報が不正");return JSON.stringify([r.raceDate,norm(r.venue),norm(r.raceName)])}
function records(raw){
 let a;try{a=JSON.parse(raw)}catch{fail("発走前記録のJSON形式が不正")}
 if(!Array.isArray(a)||a.length>10000)fail("発走前記録は配列・最大10000件");
 const ids=new Set(),keys=new Set();
 return a.map((r,i)=>{
 const label="記録 "+(i+1)+"：",k=key(r?.race),b=r.baseline,p=b?.calibrated,n=Number(r.race.fieldSize),cut=time(r.cutoff),saved=time(r.recorded_at),created=time(r.created_at);
 if(!str(r.request_id)||ids.has(r.request_id)||keys.has(k))fail(label+"依頼IDまたはレースが重複");
 ids.add(r.request_id);keys.add(k);
 const grade=r.race.grade,scope=["G1","G2","G3"].includes(grade)?"graded":["OP","L","3勝"].includes(grade)?"research":"";
 if(r.version!=="qualitative-evidence-20261205-v1"||!scope||scope!==b?.scope||!["芝","ダ","ダート"].includes(r.race.surface)||!Number.isInteger(n)||n<12||n>18||!Number.isFinite(cut)||!Number.isFinite(saved)||!Number.isFinite(created)||created>saved||saved>=cut||!r.cutoff.startsWith(r.race.raceDate+"T")||r.source_attested!==true)fail(label+"対象・発走前時刻・確認情報が不正");
 if(!Array.isArray(r.roster)||r.roster.length!==n||r.roster.some(h=>!Number.isInteger(h.no)||h.no<1||h.no>n||!str(h.name))||new Set(r.roster.map(h=>h.no)).size!==n||new Set(r.roster.map(h=>norm(h.name))).size!==n)fail(label+"出走馬不一致");
 if(!str(b?.version)||!["S","A","B","C"].includes(b.tier)||b.status!==(b.tier==="C"?"skip":"candidate")||!r.roster.some(h=>h.no===b.reference_axis)||!Array.isArray(p)||p.length!==3||p.some(v=>!Number.isFinite(v)||v<0||v>1)||p[0]>p[1]||p[1]>p[2])fail(label+"基準予測が不正");
 if(!Array.isArray(r.evidence)||r.evidence.length>50||r.evidence.some(e=>!Number.isInteger(e.id)||e.id<1||!str(e.source)||!str(e.detail)||!Number.isFinite(time(e.available_at))||time(e.available_at)>created||time(e.available_at)>=cut)||new Set(r.evidence.map(e=>e.id)).size!==r.evidence.length)fail(label+"根拠時刻またはIDが不正");
 if(!str(r.analysis?.model)||!Array.isArray(r.analysis.findings)||r.analysis.findings.length>150)fail(label+"AI記録が不正");
 const seen=new Set(),eids=new Set(r.evidence.map(e=>e.id));
 for(const f of r.analysis.findings){const fk=f.no+":"+f.factor;if(seen.has(fk)||!Number.isInteger(f.no)||!(r.roster.some(h=>h.no===f.no)||f.no===0&&f.factor==="当日馬場")||!factors.includes(f.factor)||!directions.slice(0,3).includes(f.direction)||!["低","中","高"].includes(f.confidence)||!str(f.reason)||!Array.isArray(f.evidence_ids)||!f.evidence_ids.length||f.evidence_ids.some(id=>!eids.has(id)))fail(label+"AI評価が不正");seen.add(fk)}
 return {...r,key:k};
 });
}
function outcomes(raw,rs,now){
 const lines=str(raw).split(/\r?\n/).filter(l=>l.trim()),byKey=new Map(rs.map(r=>[r.key,r])),seen=new Set();
 return lines.map((line,i)=>{
 const a=line.split("|").map(str),label="結果 "+(i+1)+"：";
 if(a.length!==13)fail(label+"13列必要");
 const [day,venue,name,field,n1,h1,n2,h2,n3,h3,confirmed,source,attestation]=a,k=key({raceDate:day,venue,raceName:name}),r=byKey.get(k);
 if(!r||seen.has(k))fail(label+"未登録または重複レース");seen.add(k);
 const t=time(confirmed);
 if(!Number.isFinite(t)||t<=time(r.cutoff)||t>now||!source||attestation!=="確認済")fail(label+"確定結果の確認時刻・出典・確認済を確認");
 if(!/^\d+$/.test(field)||Number(field)!==r.roster.length)fail(label+"出走頭数が変化したレースは除外");
 const top=[[n1,h1],[n2,h2],[n3,h3]].map(([n,h])=>{
 if(!/^\d+$/.test(n)||!r.roster.some(x=>x.no===Number(n)&&norm(x.name)===norm(h)))fail(label+"馬番・馬名が不一致");return Number(n)});
 if(new Set(top).size!==3)fail(label+"着順重複・同着は対象外");
 return {key:k,top,confirmed_at:confirmed,source,attestation:"user_verified_no_tie_no_scratch"};
 });
}
function wilson(h,n){if(!n)return null;const z=1.95996398454,p=h/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,m=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [Math.max(0,c-m),Math.min(1,c+m)]}
function stats(a){
 const n=a.length;if(!n)return {n:0};
 const hit=a.reduce((s,x)=>s+x.y,0),expected=a.reduce((s,x)=>s+x.p,0)/n,brier=a.reduce((s,x)=>s+(x.y-x.p)**2,0)/n;
 const logloss=a.reduce((s,x)=>{const p=Math.max(1e-12,Math.min(1-1e-12,x.p));return s-(x.y?Math.log(p):Math.log1p(-p))},0)/n;
 return {n,hit,observed:hit/n,expected,residual:hit/n-expected,brier,logloss,interval:wilson(hit,n)};
}
function evaluate(rs,os){
 const om=new Map(os.map(o=>[o.key,o])),groups=new Map(),matched=rs.filter(r=>om.has(r.key));
 for(const r of matched){
 const o=om.get(r.key),b=r.baseline,x={p:b.calibrated[2],y:Number(o.top.includes(b.reference_axis)),r};
 const gk=JSON.stringify([b.scope,b.status,b.version,r.analysis.model]);
 if(!groups.has(gk))groups.set(gk,[]);groups.get(gk).push(x);
 }
 return {version:"qualitative-evaluation-20261205-v1",recorded:rs.length,matched:matched.length,unmatched:rs.length-matched.length,groups:[...groups].map(([k,a])=>{
 const [scope,status,baseline_version,ai_model]=JSON.parse(k);
 return {scope,status,baseline_version,ai_model,baseline:stats(a),factors:factors.map(factor=>({factor,rows:directions.map(direction=>{
 const items=a.filter(x=>(x.r.analysis.findings.find(f=>f.no===x.r.baseline.reference_axis&&f.factor===factor)?.direction||"不明")===direction);
 return {direction,...stats(items)};
 })}))};
 })};
}
const C=Object.freeze({records,outcomes,evaluate,stats,wilson});root.RSAQualitativeEvaluationV1=C;
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),pct=v=>v==null?"—":(v*100).toFixed(1)+"%",num=v=>v==null?"—":v.toFixed(4);
function bind(){
 if(!$("qevRecords"))return;
 let latest=null;
 const say=x=>{$("qevStatus").textContent=x};
 function reset(){latest=null;$("qevOutput").replaceChildren();$("qevExport").disabled=true;}
 for(const id of ["qevRecords","qevResults"])$(id).addEventListener("input",reset);
 $("qevLocal").addEventListener("click",()=>{reset();try{$("qevRecords").value=root.localStorage.getItem("rsa.qualitativeEvidence.v1")||"[]";say("端末内の記録を読み込み（書き込みなし）")}catch(e){say(e.message)}});
 $("qevFile").addEventListener("change",async e=>{reset();try{const f=e.target.files[0];if(f){if(f.size>20000000)fail("ファイルが大きすぎます");$("qevRecords").value=await f.text();say("JSON読み込み完了")}}catch(e){say(e.message)}});
 $("qevList").addEventListener("click",()=>{reset();try{const rs=records($("qevRecords").value);$("qevOutput").textContent=rs.map(r=>r.race.raceDate+"｜"+r.race.venue+"｜"+r.race.raceName+"｜"+r.roster.length+"頭").join("\n")||"記録なし";say(rs.length+"件の発走前記録")}catch(e){say(e.message)}});
 function el(tag,txt,parent){const e=D.createElement(tag);if(txt!=null)e.textContent=txt;parent.appendChild(e);return e}
 $("qevRun").addEventListener("click",()=>{reset();try{
 const rs=records($("qevRecords").value),os=outcomes($("qevResults").value,rs,Date.now()),v=evaluate(rs,os);latest={...v,results:os};
 const out=$("qevOutput");el("h2","照合結果",out);el("p","発走前記録 "+v.recorded+"件／照合 "+v.matched+"件／未照合 "+v.unmatched+"件",out);
 for(const g of v.groups){el("h3",(g.scope==="graded"?"重賞":"重賞外研究")+"｜"+(g.status==="skip"?"見送り参考軸":"選出軸")+"｜"+g.ai_model,out);el("p","基準版 "+g.baseline_version+"｜n="+g.baseline.n+"｜3着内 "+pct(g.baseline.observed)+"｜基準予測平均 "+pct(g.baseline.expected)+"｜Brier "+num(g.baseline.brier)+"｜Log loss "+num(g.baseline.logloss),out);
 for(const f of g.factors){el("h4",f.factor,out);const wrap=el("div",null,out);wrap.className="tableWrap";const table=el("table",null,wrap),tr=el("tr",null,el("thead",null,table));for(const h of ["方向","n","実測3着内","基準平均","差（pt）","実測95%区間"])el("th",h,tr);const body=el("tbody",null,table);
 for(const r of f.rows){const row=el("tr",null,body);for(const x of [r.direction,r.n,pct(r.observed),pct(r.expected),r.n?(r.residual*100).toFixed(1):"—",r.interval?r.interval.map(pct).join("–"):"—"])el("td",String(x),row);}
 }
 }
 say(v.matched?"集計完了。記述統計のみ。因果関係・追加予測価値・回収率の改善は未判定。":"照合可能な結果なし。空の集計は有効性の証拠ではありません。");$("qevExport").disabled=false;
 }catch(e){say(e.message)}});
 $("qevExport").addEventListener("click",()=>{if(!latest)return;const u=root.URL.createObjectURL(new Blob([JSON.stringify(latest,null,2)],{type:"application/json"})),a=D.createElement("a");a.href=u;a.download="rsa-qualitative-evaluation-v1.json";D.body.append(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(u),1000)});
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window==="undefined"?globalThis:window);
