/* HIDB Phase 24: research only; no purchase or model mutation. */
(function(root){
'use strict';
const V="axis8-primary-20261125-v1", B="hidb-forward-bridge-v1.0", D=root.document, $=id=>D?.getElementById(id), val=id=>String($(id)?.value??"").trim(), norm=v=>String(v??"").normalize("NFKC").trim(), num=v=>v!=null&&String(v).trim()!==""&&Number.isFinite(Number(v))?Number(v):null;
const req=(b,m)=>{if(!b)throw Error(m)}, clone=x=>JSON.parse(JSON.stringify(x)), venues={"01":"札幌","02":"函館","03":"福島","04":"新潟","05":"東京","06":"中山","07":"中京","08":"京都","09":"阪神","10":"小倉"}, fields=["raceDate","venue","raceName","grade","surface","distance","fieldSize","going"];
function capture({raceId,time,checked,rosterChecked},at=new Date()){
 const date=val("raceDate"),venue=val("venue"),name=val("raceName"),grade=val("grade"),surface=val("surface"),distance=Number(val("distance")),field=Number(val("fieldSize")),going=val("going");
 req(/^\d{16}$/.test(raceId)&&raceId.slice(0,8)===date.replace(/-/g,"")&&venues[raceId.slice(8,10)]===venue&&Number(raceId.slice(-2))>=1&&Number(raceId.slice(-2))<=12,"16桁レースID・日付・競馬場・R番号を確認");
 req(checked===true&&rosterChecked===true,"公式発走時刻と全馬の馬番・馬名を確認");
 const start=date+"T"+time+":00+09:00";
 req(/^\d{4}-\d{2}-\d{2}$/.test(date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)&&new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"}).format(at)===date&&at.getTime()<Date.parse(start),"当日・予定発走前のみ保存");
 req(root.RSAAnnualScope2027?.check(date,name,grade)?.ok===true,"年間登録条件を確認");
 const op=root.RSAOperationScopeV1?.check(surface,distance);req(op?.ok!==false&&!op?.researchOnly,"拡張研究は正式記録対象外・距離を確認");
 const t=root.RSAAnalysisTransitionState,c=root.MobileAnalysisCoreState,f=root.Finish600State,a=root.M3PureAbilityState,x=root.RSAAxis8PrimaryState;
 req(t?.status==="ready"&&Number.isInteger(t.generation)&&t.generation>0&&c?.ready&&c.generation===t.generation&&f?.ready&&f.generation===t.generation&&a?.ready&&a.activeModel==="C","今回の解析・Ability C・M3を確認");
 const started=num(t.startedWall),fresh=s=>s?.ready&&started!==null&&num(s.at)!==null&&num(s.at)>=started&&(s.generation==null||s.generation===t.generation);
 req(fresh(f)&&fresh(a)&&fresh(x),"古い解析値または判定未確定");
 const m=c.meta||{};req(String(m.date)===date&&String(m.venue)===venue&&String(m.raceName)===name&&String(m.grade)===grade&&String(m.surface)===surface&&Number(m.distance)===distance&&Number(m.fieldSize)===field&&String(m.going||"")===going,"条件変更後は再解析");
 req($("axis8Confirm")?.checked===true,"本番の確定馬番照合が必要");
 req(x.version===V&&["candidate","skip"].includes(x.status),"現行Axis8の確定判定のみ保存");
 const z=root.RSAAxis8Core?.compute({grade,field,surface,name,ability:a,finish:f,odds:val("oddsPaste")});
 req(z?.ready&&z.version===V&&z.status===x.status&&z.tier===x.tier&&z.structure===x.structure&&String(z.axis?.no)===String(x.axis?.no)&&JSON.stringify(z.calibrated)===JSON.stringify(x.calibrated)&&JSON.stringify(z.rows)===JSON.stringify(x.rows),"現行判定と入力が不一致");
 const snap=root.RSAAxis8SnapshotV1?.getSnapshot?.()||null;
 if(z.status==="candidate")req(snap?.version===V&&snap.generation===t.generation&&snap.numberMappingConfirmed===true&&String(snap.axis?.no)===String(z.axis.no),"新版スナップショット未確定");
 const by=(s,no)=>s?.byNo?.[String(no)]||s?.rows?.find(h=>String(h.no)===String(no)),match=(s,h)=>s&&norm(s.name)===norm(h.name);
 const hs=z.rows.map(h=>{const fr=by(f,h.no),ab=by(a,h.no),q=by(root.ValidatedQueueState,h.no),p=by(root.PositionRiskState,h.no);
 req(match(fr,h)&&match(ab,h),"馬名照合エラー");
 return {no:Number(h.no),name:norm(h.name),c_rank:Number(h.ar),m3_rank:Number(h.mr),odds:Number(h.od),c_score:num(ab.logit),m3_score:num(fr.score),remaining600:num(fr.predGap),m4_ranks:Array.isArray(fr.sc)?fr.sc.map(v=>num(v.rank)):null,first_corner:fresh(root.ValidatedQueueState)&&match(q,h)?num(q.expectedRank):null,p10:fresh(root.PositionRiskState)&&match(p,h)?num(p.p10):null};
 }).sort((a,b)=>a.no-b.no);
 req(field>=12&&field<=18&&hs.length===field&&hs.every((h,i)=>h.no===i+1&&h.name&&h.odds>=1&&h.c_score!==null&&h.m3_score!==null),"全頭馬番・能力値を確認（取消等は保留）");
 for(const k of ["c_rank","m3_rank"])req(hs.map(h=>h[k]).sort((a,b)=>a-b).every((r,i)=>r===i+1),"全頭順位照合エラー");
 return clone({schema:"hidb-forward-v1",kind:"prediction",id:"hidb-"+raceId+"-"+at.toISOString(),race:{race_id:raceId,date,venue,name,grade,surface,distance,field_size:field},captured_at:at.toISOString(),scheduled_at:start,schedule_checked:true,roster_checked:true,version:V,generation:t.generation,status:z.status,tier:z.tier,axis:Number(z.axis.no),calibrated:z.calibrated,structure:z.structure,horses:hs,runtime:{bridge:B,analysis:c.version||null,ability:a.version||null,finish:f.version||null,axis8:V,going,pace:c.analysis?.pred?.p||null,number_mapping_confirmed:true,annual_scope:"2027-fixed",partner_snapshot:z.status==="candidate"?snap:null}});
}
function open(){return new Promise((resolve,reject)=>{let q;try{q=root.indexedDB.open("rsa-hidb-forward-v1",1)}catch(e){reject(e);return}let blocked=false;q.onupgradeneeded=()=>q.result.createObjectStore("predictions",{keyPath:"race.race_id"});q.onblocked=()=>{blocked=true;reject(Error("他のタブが記録DBを使用中"))};q.onerror=()=>reject(q.error);q.onsuccess=()=>{if(blocked){q.result.close();return}q.result.onversionchange=()=>q.result.close();resolve(q.result)}})}
async function tx(mode,fn){const db=await open();try{return await new Promise((resolve,reject)=>{const t=db.transaction("predictions",mode);let r;t.oncomplete=()=>resolve(r?.result);t.onabort=()=>reject(r?.error||t.error||Error("保存失敗"));t.onerror=()=>{};try{r=fn(t.objectStore("predictions"))}catch(e){t.abort();reject(e)}})}finally{db.close()}}
const add=x=>tx("readwrite",s=>s.add(x)),all=()=>tx("readonly",s=>s.getAll());
// Phase 37: restore only original v1 exports, without mutating existing predictions.
const MAX_BACKUP_BYTES=25*1024*1024, MAX_BACKUP_ROWS=117;
const finite=v=>typeof v==="number"&&Number.isFinite(v), nullable=v=>v===null||finite(v);
function canonical(v){if(v===null||typeof v!=="object")return JSON.stringify(v);if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}"}
function validateBackup(doc,now=new Date()){
 req(doc?.schema==="hidb-forward-v1"&&Array.isArray(doc.records)&&doc.records.length>0&&doc.records.length<=MAX_BACKUP_ROWS,"HIDB v1の全記録JSON（1〜117件）が必要です");
 const ids=new Set();
 for(const [i,p] of doc.records.entries()){
  const m="記録 "+(i+1)+"：",r=p?.race, id=r?.race_id, n=r?.field_size, rt=p?.runtime, s=rt?.partner_snapshot;
  req(p?.schema==="hidb-forward-v1"&&p.kind==="prediction"&&p.version===V&&rt?.bridge===B&&rt.axis8===V&&rt.annual_scope==="2027-fixed",m+"形式・モデル版が不一致");
  req(typeof id==="string"&&/^\d{16}$/.test(id)&&typeof r.date==="string"&&/^2027-\d{2}-\d{2}$/.test(r.date)&&id.slice(0,8)===r.date.replace(/-/g,"")&&venues[id.slice(8,10)]===r.venue&&Number(id.slice(-2))>=1&&Number(id.slice(-2))<=12&&!ids.has(id),m+"レースID不正またはファイル内重複");ids.add(id);
  req(typeof r.name==="string"&&r.name.length>0&&root.RSAAnnualScope2027?.check(r.date,r.name,r.grade)?.ok===true&&["芝","ダート"].includes(r.surface)&&Number.isInteger(r.distance)&&r.distance>0&&Number.isInteger(n)&&n>=12&&n<=18,m+"対象条件不一致");
  const t=Date.parse(p.captured_at),st=Date.parse(p.scheduled_at);
  req(typeof p.captured_at==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(p.captured_at)&&Number.isFinite(t)&&new Date(t).toISOString()===p.captured_at&&typeof p.scheduled_at==="string"&&p.scheduled_at.slice(0,10)===r.date&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:00\+09:00$/.test(p.scheduled_at)&&Number.isFinite(st)&&t<st&&t<=now.getTime()&&new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t))===r.date&&p.id==="hidb-"+id+"-"+p.captured_at,m+"保存日時または発走時刻不正");
  req(p.schedule_checked===true&&p.roster_checked===true&&rt.number_mapping_confirmed===true&&Number.isInteger(p.generation)&&p.generation>0,m+"確認記録不正");
  req((p.status==="candidate"&&["S","A","B"].includes(p.tier)&&s?.version===V&&s.generation===p.generation&&s.numberMappingConfirmed===true&&Number(s.axis?.no)===p.axis)||(p.status==="skip"&&p.tier==="C"&&s===null),m+"判定・スナップショット不一致");
  req(Number.isInteger(p.axis)&&p.axis>=1&&p.axis<=n&&typeof p.structure==="string"&&Array.isArray(p.calibrated)&&p.calibrated.length===3&&p.calibrated.every(v=>finite(v)&&v>=0&&v<=1),m+"軸・確率不正");
  req(Array.isArray(p.horses)&&p.horses.length===n&&p.horses.every((h,j)=>h?.no===j+1&&typeof h.name==="string"&&h.name.trim().length>0&&finite(h.odds)&&h.odds>=1&&finite(h.c_score)&&finite(h.m3_score)&&nullable(h.remaining600)&&nullable(h.first_corner)&&nullable(h.p10)&&(h.m4_ranks===null||Array.isArray(h.m4_ranks)&&h.m4_ranks.every(nullable))),m+"全馬の予測値不正");
  for(const k of ["c_rank","m3_rank"])req(p.horses.map(h=>h[k]).sort((a,b)=>a-b).every((v,j)=>v===j+1),m+"順位不正");
 }
 return doc.records;
}
function restorePlan(incoming,existing){
 const map=new Map(existing.map(p=>[p.race.race_id,p])),fresh=[],same=[],conflicts=[];
 for(const p of incoming){const id=p.race.race_id,old=map.get(id);if(!old)fresh.push(p);else if(canonical(old)===canonical(p))same.push(id);else conflicts.push(id);}
 return {fresh,same,conflicts};
}
async function restoreAtomic(incoming){
 const db=await open();try{return await new Promise((resolve,reject)=>{
  const t=db.transaction("predictions","readwrite"),store=t.objectStore("predictions");let outcome,reason;
  t.oncomplete=()=>resolve(outcome);t.onabort=()=>reject(reason||t.error||Error("復元を中止しました"));t.onerror=()=>{};
  try{const read=store.getAll();read.onsuccess=()=>{try{
   const plan=restorePlan(incoming,read.result);req(!plan.conflicts.length,"内容が異なる保存済みID： "+plan.conflicts.join("、")+"。全件中止");
   outcome={added:plan.fresh.length,skipped:plan.same.length};for(const p of plan.fresh)store.add(p);
  }catch(e){reason=e;t.abort()}};}catch(e){reason=e;t.abort()}
 });}finally{db.close()}
}
if(!D)return;
let busy=false,key="",readToken=0,lastExport=null,restoreRows=null,restoreToken=0;
const say=m=>{if($("hidb24Status"))$("hidb24Status").textContent=m};
async function refreshStored(){
 const el=$("hidb36Stored");if(!el)return;const token=++readToken,id=norm(val("hidb24RaceId"));
 el.textContent="端末内記録を確認中…";
 try{const rows=await all();if(token!==readToken)return;const current=rows.find(r=>r.race?.race_id===id);
 const state=/^\d{16}$/.test(id)?current?"このレース：保存済み":"このレース：未保存":"レースID入力後に個別確認";
 const backup=lastExport?(lastExport.count===rows.length?"今回のセッションでJSON書き出し開始済み（保存先未確認）":"書き出し開始後に記録追加あり：再書き出し推奨"):"このセッションのJSON書き出し未確認";
 el.textContent="端末内 "+rows.length+"件｜"+state+"｜"+backup;
 }catch(err){if(token===readToken)el.textContent="端末内記録を確認できません。未保存とは限りません。 "+String(err?.message||err);}
}
function download(rows){const u=root.URL.createObjectURL(new Blob([JSON.stringify({schema:"hidb-forward-v1",records:rows},null,2)],{type:"application/json;charset=utf-8"}));const a=D.createElement("a");a.href=u;a.download="hidb_predictions_"+new Date().toISOString().replace(/[:.]/g,"-")+".json";D.body.appendChild(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(u),3000)}
function refresh(){
 let el=$("hidb24Receipt");
 if(!el){const host=D.querySelector("main.view");if(!host)return;el=D.createElement("details");el.id="hidb24Receipt";el.className="card";el.innerHTML='<summary>HIDB研究記録｜発走前分析を保存</summary><p>軸・購入・予算判定には影響しません。候補と見送りを研究用に記録します。時刻は利用者確認と端末時計です。</p><p id="hidb24Context"></p><label>公式16桁レースID <input id="hidb24RaceId" inputmode="numeric" maxlength="16" autocomplete="off"></label><label>発走予定時刻（JST） <input id="hidb24Time" type="time" step="60"></label><label><input id="hidb24Checked" type="checkbox"> 公式発走時刻・レースIDを照合済み</label><label><input id="hidb24Roster" type="checkbox"> 全馬の馬番・馬名を照合済み</label><button type="button" id="hidb24Save">発走前分析を固定保存</button><button type="button" id="hidb24Export">全記録JSON</button><p id="hidb36Stored" role="status" aria-live="polite">開いて端末内記録を確認</p><button type="button" id="hidb36Refresh">保存状況を確認</button><details><summary>JSONバックアップから復元</summary><p>元のHIDB書き出しファイルのみ使用してください。形式・時刻の整合性は確認しますが、改変されていないことや公式発走時刻は証明できません。</p><label>バックアップJSON <input id="hidb37File" type="file" accept=".json,application/json"></label><p id="hidb37Preview" role="status" aria-live="polite">ファイルを選択してください。</p><label><input id="hidb37Confirm" type="checkbox"> 自分が発走前に保存した未改変の記録であることを確認</label><button type="button" id="hidb37Restore" disabled>未登録記録を復元</button></details><p id="hidb24Status" role="status" aria-live="polite"></p><small>端末内保存。機種変更・履歴消去で失われる場合があります。PCへのバックアップを推奨。判定保留・取消等は未対応。</small>';
 const anchor=$("axis8Primary");if(anchor?.parentNode===host)anchor.insertAdjacentElement("afterend",el);else host.appendChild(el);
 $("hidb37File").addEventListener("change",async e=>{const token=++restoreToken;restoreRows=null;$("hidb37Confirm").checked=false;refresh();$("hidb37Preview").textContent="検証中…";try{const f=e.target.files?.[0];req(f&&f.size<=MAX_BACKUP_BYTES,"25MB以下のJSONを選択してください");const rows=validateBackup(JSON.parse(await f.text()));const plan=restorePlan(rows,await all());if(token!==restoreToken)return;req(!plan.conflicts.length,"内容が異なる保存済みID： "+plan.conflicts.join("、")+"。復元不可");restoreRows=rows;$("hidb37Preview").textContent=rows.length+"件検証｜追加候補 "+plan.fresh.length+"件｜同一記録 "+plan.same.length+"件";}catch(err){if(token===restoreToken)$("hidb37Preview").textContent=String(err?.message||err)}finally{if(token===restoreToken)refresh()}});$("hidb37Confirm").addEventListener("change",refresh);el.addEventListener("toggle",()=>{if(el.open)refreshStored()});$("hidb24RaceId").addEventListener("input",()=>{++readToken;$("hidb36Stored").textContent="レースID入力中。入力確定後に確認します。"});$("hidb24RaceId").addEventListener("change",refreshStored);el.addEventListener("click",async e=>{const id=e.target?.id;if(id==="hidb36Refresh"){refreshStored();return;}if(!["hidb24Save","hidb24Export","hidb37Restore"].includes(id)||busy)return;busy=true;refresh();try{
 if(id==="hidb24Save"){const p=capture({raceId:norm(val("hidb24RaceId")),time:val("hidb24Time"),checked:$("hidb24Checked").checked,rosterChecked:$("hidb24Roster").checked});await add(p);$("hidb24Checked").checked=false;$("hidb24Roster").checked=false;say("保存しました。JSONをバックアップしてください。");}
 else if(id==="hidb37Restore"){req(restoreRows&&$("hidb37Confirm").checked,"復元内容を確認してください");const rows=validateBackup({schema:"hidb-forward-v1",records:restoreRows});const result=await restoreAtomic(rows);restoreRows=null;$("hidb37File").value="";$("hidb37Confirm").checked=false;$("hidb37Preview").textContent="復元完了：追加 "+result.added+"件／同一 "+result.skipped+"件。既存記録は変更なし。";say("バックアップから復元しました。再度JSONを書き出してください。");}else{const rows=await all();req(rows.length,"保存記録がありません");download(rows);lastExport={count:rows.length};say(rows.length+"件のJSON書き出しを開始しました。保存先は端末のファイルアプリで確認してください。");}
 }catch(err){if(id==="hidb37Restore"){restoreRows=null;$("hidb37Confirm").checked=false;$("hidb37File").value="";$("hidb37Preview").textContent="復元中止。ファイルを選択し直してください。";}say(err?.name==="ConstraintError"?"同じレースIDは保存済みです。上書きしません。":String(err?.message||err))}finally{busy=false;refresh();refreshStored()}});
 }
 const k=JSON.stringify(fields.map(val));if(k!==key){key=k;$("hidb24RaceId").value="";$("hidb24Time").value="";$("hidb24Checked").checked=false;$("hidb24Roster").checked=false;if(el.open)refreshStored();}
 const x=root.RSAAxis8PrimaryState;$("hidb24Context").textContent=fields.slice(0,3).map(val).filter(Boolean).join("｜")+"｜"+(x?.ready?x.status==="skip"?"見送り":x.status==="candidate"?"分析成立":"判定待ち":"判定待ち");
 $("hidb24Save").disabled=busy||!x?.ready||!["candidate","skip"].includes(x.status);$("hidb24Export").disabled=busy;$("hidb37File").disabled=busy;$("hidb37Confirm").disabled=busy||!restoreRows;$("hidb37Restore").disabled=busy||!restoreRows||!$("hidb37Confirm").checked;
}
root.addEventListener("axis8-comparison-changed",refresh);root.addEventListener("axis8-snapshot-changed",refresh);root.addEventListener("rsa-analysis-start",()=>{if($("hidb24Checked")){$("hidb24Checked").checked=false;$("hidb24Roster").checked=false}refresh()});D.addEventListener("change",e=>{if(fields.includes(e.target?.id))refresh()},true);
root.addEventListener("focus",()=>{if($("hidb24Receipt")?.open)refreshStored()});root.addEventListener("pageshow",()=>{if($("hidb24Receipt")?.open)refreshStored()});
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",refresh,{once:true});else refresh();
})(window);
