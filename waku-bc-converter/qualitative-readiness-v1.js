/* Research operations only: pre-register targets and export a combined backup. */
(function(root){"use strict";
const PLAN="rsa.qualitativePlan.v1",RECORD="rsa.qualitativeEvidence.v1",RESULT="rsa.qualitativeResults.v1",V="rsa-qualitative-backup-v1";
const fail=m=>{throw Error(m)},str=v=>typeof v==="string"?v.trim():"",norm=v=>str(v).normalize("NFKC");
const date=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+"T00:00:00Z"))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
function key(r){if(!r||!date(str(r.raceDate))||!norm(r.venue)||!norm(r.raceName))fail("日付・競馬場・レース名を確認");return JSON.stringify([r.raceDate,norm(r.venue),norm(r.raceName)])}
function plans(raw){
 let a;try{a=JSON.parse(raw)}catch{fail("予定記録のJSONが不正")}
 if(!Array.isArray(a)||a.length>10000)fail("予定記録の形式が不正");const seen=new Set();
 for(const p of a){const k=key(p?.race),t=Date.parse(p.cutoff),s=Date.parse(p.created_at);if(k!==p.key||seen.has(k)||!Number.isFinite(t)||!Number.isFinite(s)||s>=t||!p.cutoff.startsWith(p.race.raceDate+"T")||!p.cutoff.endsWith("+09:00")||!["G1","G2","G3","OP","L","3勝"].includes(p.race.grade)||!["芝","ダート","ダ"].includes(p.race.surface)||!Number.isInteger(p.race.fieldSize)||p.race.fieldSize<12||p.race.fieldSize>18||/障害|ジャンプ|J[・.\s-]*G/i.test(p.race.raceName))fail("予定記録の重複・時刻・対象条件を確認");seen.add(k)}
 return a;
}
function register(raw,race,cutoff,now){
 const a=plans(raw),k=key(race);
 if(a.some(p=>p.key===k))fail("予定登録済み（上書き不可）");
 if(!Number.isFinite(now)||!Number.isFinite(Date.parse(cutoff))||Date.parse(cutoff)<=now)fail("発走前の予定時刻を入力してください");
 const p={key:k,race:{raceDate:race.raceDate,venue:norm(race.venue),raceName:norm(race.raceName),grade:race.grade,surface:race.surface,fieldSize:Number(race.fieldSize)},cutoff,created_at:new Date(now).toISOString(),clock_trust:"client_unverified"};
 const out=JSON.stringify([...a,p]);plans(out);return out;
}
function report(planText,recordText,resultText,now,E){
 const ps=plans(planText),rs=E.records(recordText),os=E.outcomes(resultText,rs,now),rmap=new Map(rs.map(r=>[r.key,r])),matched=new Set(os.map(o=>o.key));
 const rows=ps.map(p=>{const r=rmap.get(p.key);let state;
 if(r){const consistent=r.cutoff===p.cutoff&&r.race.grade===p.race.grade&&r.race.surface===p.race.surface&&Number(r.race.fieldSize)===p.race.fieldSize&&Date.parse(r.created_at)>=Date.parse(p.created_at);state=!consistent?"review":matched.has(p.key)?"matched":"recorded"}
 else state=now>=Date.parse(p.cutoff)?"missing":"planned";
 return {...p,state}});
 return {rows,counts:{planned:ps.length,recorded:rows.filter(x=>["recorded","matched"].includes(x.state)).length,missing:rows.filter(x=>x.state==="missing").length,future:rows.filter(x=>x.state==="planned").length,review:rows.filter(x=>x.state==="review").length,unplanned:rs.filter(r=>!ps.some(p=>p.key===r.key)).length},records:rs.length,results:os.length};
}
function backup(p,r,o,now,E){report(p,r,o,now,E);return JSON.stringify({version:V,exported_at:new Date(now).toISOString(),plans:JSON.parse(p),records:JSON.parse(r),results:o},null,2)}
function unpack(raw,now,E){let x;try{x=JSON.parse(raw)}catch{fail("バックアップJSONが不正")}if(!x||x.version!==V||!Array.isArray(x.plans)||!Array.isArray(x.records)||typeof x.results!=="string")fail("バックアップの版・形式を確認");const p=JSON.stringify(x.plans),r=JSON.stringify(x.records),o=x.results;return {p,r,o,summary:report(p,r,o,now,E)}}
const C=Object.freeze({plans,register,report,backup,unpack});root.RSAQualitativeReadinessV1=C;
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),val=id=>str($(id)?.value),E=()=>root.RSAQualitativeEvaluationV1;
function texts(){return [root.localStorage.getItem(PLAN)||"[]",root.localStorage.getItem(RECORD)||"[]",root.localStorage.getItem(RESULT)||""]}
function show(s){$("qerStatus").textContent=s}
function refresh(){try{const r=report(...texts(),Date.now(),E()),c=r.counts;show("事前登録 "+c.planned+"件｜記録済 "+c.recorded+"件｜記録漏れ "+c.missing+"件｜発走前 "+c.future+"件｜要確認 "+c.review+"件｜予定外記録 "+c.unplanned+"件");
 if($("qerList")){$("qerList").replaceChildren();for(const p of r.rows.slice().reverse().slice(0,100)){const e=D.createElement("p");e.textContent=p.race.raceDate+"｜"+p.race.venue+" "+p.race.raceName+"｜"+({matched:"結果照合済",recorded:"発走前記録済",missing:"記録漏れ",planned:"発走前・記録待ち",review:"登録条件／時刻の要確認"}[p.state]);$("qerList").append(e)}}
 }catch(e){show(e.message)}}
function bind(){if(!$("qerStatus"))return;refresh();for(const ev of ["pageshow","storage","rsa-qe-record-saved"])root.addEventListener(ev,refresh);
 $("qerRefresh")?.addEventListener("click",refresh);
 $("qerRegister")?.addEventListener("click",()=>{try{const race=Object.fromEntries(["raceDate","venue","raceName","grade","surface","fieldSize"].map(id=>[id,val(id)])),cutoff=race.raceDate+"T"+val("qeTime")+":00+09:00",[p,r,o]=texts(),now=Date.now();
 const k=key(race);if(E().records(r).some(x=>x.key===k))fail("既に発走前記録があります。事後の予定登録はできません");
 const updated=register(p,race,cutoff,now);report(updated,r,o,now,E());if(texts()[0]!==p)fail("別画面で予定が変わりました");root.localStorage.setItem(PLAN,updated);refresh();
 }catch(e){show(e.message)}});
 $("qerBackup")?.addEventListener("click",()=>{try{const raw=backup(...texts(),Date.now(),E()),u=root.URL.createObjectURL(new Blob([raw],{type:"application/json"})),a=D.createElement("a");a.href=u;a.download="rsa-research-backup-"+new Date().toISOString().slice(0,10)+".json";D.body.append(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(u),1000);$("qerBackupStatus").textContent="バックアップの出力を開始しました。ファイルを確認してください。"}catch(e){$("qerBackupStatus").textContent=e.message}});
 $("qerImport")?.addEventListener("change",async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>20000000)fail("20MBを超えるファイルは対象外");const x=unpack(await f.text(),Date.now(),E());$("qevRecords").value=x.r;$("qevResults").value=x.o;for(const id of ["qevRecords","qevResults"])$(id).dispatchEvent(new root.Event("input",{bubbles:true}));$("qerBackupStatus").textContent="検証済みファイル：予定 "+x.summary.counts.planned+"件、記録 "+x.summary.records+"件、結果 "+x.summary.results+"件。集計欄へ読込。端末内の保存データは変更していません。"}catch(e){$("qerBackupStatus").textContent=e.message}});
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window==="undefined"?globalThis:window);
