/* Independent research UI. Trusted same-origin code only, no user script evaluation. */
(async function(root){"use strict";
const D=root.document,$=id=>D.getElementById(id),say=s=>{$("faStatus").textContent=s},H=root.RSAFourArmCaptureV01;
let F,C,replay,records=[],draft=null,ready=null,busy=false,importToken=0;
function readArchive(){return JSON.parse(root.localStorage.getItem(H.STORE)||JSON.stringify(H.empty()));}
function invalidate(){draft=null;ready=null;$("faPrompt").value="";$("faAnswer").value="";$("faConfirm").checked=false;$("faPreview").textContent="";$("faCopy").disabled=true;$("faCheck").disabled=true;$("faMissing").disabled=true;$("faSave").disabled=true;}
function clearReady(){ready=null;$("faPreview").textContent="";$("faSave").disabled=true;}
function run(fn){try{fn()}catch(e){say(String(e?.message||e));}}
function download(name,obj){const u=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:"application/json"})),a=D.createElement("a");a.href=u;a.download=name;D.body.append(a);a.click();a.remove();root.setTimeout(()=>URL.revokeObjectURL(u),1500);}
function count(){const a=readArchive();$("faCount").textContent="端末内 "+a.entries.length+"件（試作・正式評価不可）";}
try{
 const paths=["forward-evaluation-v1.cjs","../research/four-arm-record-v0.1.cjs","axis8-primary-v1.js","hidb-nongraded-research-v1.js","annual-scope-2027-v1.js"];
 const src=Object.fromEntries(await Promise.all(paths.map(async p=>{const url=new URL(p,root.location.href);if(url.origin!==root.location.origin)throw Error("same-origin required");const r=await fetch(url,{cache:"no-cache"});if(!r.ok)throw Error("研究コード読込失敗: "+p);return [p,await r.text()]})));
 function load(p){const m={exports:{}};new Function("module","require",src[p])(m,{main:null});return m.exports;}
 F=load(paths[0]);C=load(paths[1]);replay=F.loadReplay(p=>src[p]);count();$("faImport").disabled=false;say("研究コード読込完了。HIDB JSONを選択してください。");
}catch(e){say("研究コードを読めません。"+e.message);return;}
$("faImport").addEventListener("change",async e=>{
 const token=++importToken;invalidate();$("faInputConfirm").checked=false;records=[];$("faRace").replaceChildren();$("faPrepare").disabled=true;
 try{const f=e.target.files[0];if(!f)return;if(f.size>25000000)throw Error("25MB以下のJSON");const x=JSON.parse(await f.text());if(token!==importToken)return;F.evaluate(x,[],replay);if(x.schema!=="hidb-forward-v1"||!x.records.length||x.records.length>117)throw Error("重賞HIDB全記録が必要");
 records=x.records;$("faRace").replaceChildren();for(const [i,p] of records.entries()){const o=D.createElement("option");o.value=String(i);o.textContent=p.race.date+" "+p.race.name+"｜"+p.race.field_size+"頭";$("faRace").append(o);}
 $("faPrepare").disabled=false;say(records.length+"件読込。軸・順位はAI依頼文に含めません。");
 }catch(err){if(token===importToken)say(err.message);}
});
for(const id of ["faRace","faOddsAt","faOddsSource","faScheduleSource","faMaterials","faInputConfirm"])$(id).addEventListener("input",()=>{invalidate();if(id!=="faInputConfirm")$("faInputConfirm").checked=false;});
$("faMatAdd").addEventListener("click",()=>run(()=>{
 const source=$("faMatSource").value.trim(),fact=$("faMatFact").value.trim(),available_at=H.jstInput($("faMatAvailable").value),collected_at=H.jstInput($("faMatCollected").value);
 if(!source||!fact||Date.parse(available_at)>Date.parse(collected_at)||Date.parse(collected_at)>Date.now())throw Error("資料内容・時刻を確認");
 const list=JSON.parse($("faMaterials").value||"[]");if(!Array.isArray(list)||list.length>=100)throw Error("資料一覧は100件まで");
 invalidate();$("faInputConfirm").checked=false;$("faMaterials").value=JSON.stringify([...list,{source,available_at,collected_at,fact}],null,2);$("faMatFact").value="";say("資料を追加しました。締切との整合性は依頼文作成時に確認します。");
}));
$("faPrepare").addEventListener("click",()=>run(()=>{
 invalidate();const p=records[Number($("faRace").value)];if(!p)throw Error("対象記録を選択");
 if(!root.crypto?.randomUUID)throw Error("安全な接続で開いてください");
 const ms=JSON.parse($("faMaterials").value),now=Date.now();
 draft=H.prepare(p,{snapshot_id:root.crypto.randomUUID(),odds_at:H.jstInput($("faOddsAt").value),odds_source:$("faOddsSource").value,schedule_source:$("faScheduleSource").value,attested:$("faInputConfirm").checked,input_attested:$("faInputConfirm").checked},ms,C,F,replay,now);
 $("faPrompt").value=draft.prompt;$("faCopy").disabled=false;$("faCheck").disabled=false;$("faMissing").disabled=false;say("独立AIへの依頼文を作成。別の新規チャットで実行してください。");
}));
$("faCopy").addEventListener("click",async()=>{try{if(!draft)throw Error("依頼文を作成");await navigator.clipboard.writeText(draft.prompt);say("依頼文をコピーしました。");}catch(e){$("faPrompt").select();say("自動コピーできません。選択した文章を手動コピーしてください。");}});
for(const id of ["faAnswer","faConfirm","faMissingReason"])$(id).addEventListener("input",clearReady);
function preview(entry){ready=entry;$("faPreview").textContent="形式照合完了｜AI状態: "+entry.record.C.status+"｜D HOLD。市場・アプリとの比較は固定保存後に表示します。";$("faSave").disabled=false;}
function savedPreview(entry){const r=entry.preview.rows[0],pct=v=>v===null?"—":(v*100).toFixed(2)+"%";if(r.B.selection==="skip")return "確定見送りの研究記録を保存済み。予測詳細は表示しません。";return ["固定保存後の試作照合（精度評価不可）","同一参考軸の3着内率","A 市場: "+pct(r.A.reference_p3),"B アプリ: "+pct(r.B.reference_p3),"C AI試作: "+pct(r.C.reference_p3)+" / "+r.C.status,"D HOLD（学習待ち）","既存の軸・購入判定は変更しません。"].join("\n");}
$("faCheck").addEventListener("click",()=>run(()=>{clearReady();if(!draft)throw Error("依頼文を作成");preview(H.finish(draft,$("faAnswer").value,$("faConfirm").checked,C,F,replay,Date.now()));say("形式照合完了。発走前に保存してください。");}));
$("faMissing").addEventListener("click",()=>run(()=>{clearReady();if(!draft)throw Error("依頼文を作成");preview(H.missing(draft,$("faMissingReason").value,C,F,replay,Date.now()));say("未取得理由を保存可能です。");}));
$("faSave").addEventListener("click",()=>run(()=>{if(busy||!ready)throw Error("照合が必要");busy=true;try{const before=readArchive(),next=H.append(before,ready,C,F,replay,Date.now());if(JSON.stringify(readArchive())!==JSON.stringify(before))throw Error("別画面で記録が変更されました");const message=savedPreview(ready);root.localStorage.setItem(H.STORE,JSON.stringify(next));invalidate();$("faPreview").textContent=message;count();say("研究専用記録を端末に保存しました。上書き不可。JSONを書き出してください。");}finally{busy=false;}}));
$("faExport").addEventListener("click",()=>run(()=>{const a=readArchive();C.validate(H.envelope(a.entries.map(e=>e.record),C),F,replay);download("rsa-four-arm-draft.json",H.envelope(a.entries.map(e=>e.record),C));say("記録JSONの出力を開始しました。");}));
$("faArchive").addEventListener("click",()=>run(()=>{const a=readArchive();download("rsa-four-arm-archive.json",a);say("原文・資料を含む研究バックアップの出力を開始しました。");}));
})(window);
