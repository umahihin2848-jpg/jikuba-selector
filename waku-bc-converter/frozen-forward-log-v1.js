/* Independent prospective log; browser-local, manual attestation; no alteration of frozen prediction. */
(function(root){'use strict';
function forwardCore(){
 const VERSION="axis60-forward-log-v1",clone=x=>JSON.parse(JSON.stringify(x)),ok=(v,m)=>{if(!v)throw Error(m);};
 const key=m=>[m.raceDate,m.venue,m.raceName].map(s=>String(s||"").normalize("NFKC").trim().replace(/\s+/g," ")).join("|");
 const jst=ms=>new Date(ms+9*3600000).toISOString().slice(0,19)+"+09:00";
 function freeze({state,off,now,attested,records,exclude=""}){
  const m=state?.meta||{};ok(/^\d{4}-\d{2}-\d{2}$/.test(m.raceDate)&&m.raceDate>="2026-12-07"&&m.venue?.trim()&&m.raceName?.trim(),"日付・競馬場・レース名（12月7日以降）を確認");
  ok(["G1","G2","G3"].includes(m.grade)&&["芝","ダート","ダ"].includes(m.surface)&&!/障害|ジャンプ|J[・.\s-]*G(?:[123]|I{1,3})/i.test(m.raceName)&&Number(m.fieldSize)>=12&&Number(m.fieldSize)<=18&&Number.isInteger(Number(m.fieldSize))&&Number(m.distance)>0&&!(m.surface!=="芝"&&Number(m.distance)>=1800),"研究対象外");
  ok(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(off),"発走予定時刻を入力（JST）");const offAt=m.raceDate+"T"+off+":00+09:00",offMs=Date.parse(offAt);
  ok(Number.isFinite(now)&&Number.isFinite(offMs),"日時不正");ok(attested===true,"発走前・取得オッズの自己申告が必要");
  const k=key(m);ok(!records.some(r=>r.key===k),"固定済み。上書きしません");
  const delta=(offMs-now)/1000,windowOK=delta>=540&&delta<=660;
  const exc=String(exclude).trim();ok(!exc||["オッズ取得・時刻欠損","判定未確定","馬番・データ不一致","その他（主評価対象外）"].includes(exc),"除外理由不正");
  if(!exc){ok(windowOK,"発走10分前±1分に記録してください");ok(state.ready&&state.forecast?.version==="axis60-research-v1","予測未確定。未確定の場合は除外として記録");}
  const status=exc?"excluded":state.forecast.status==="skip"?"skip":"evaluated";
  return clone({version:VERSION,key:k,meta:m,offAt,capturedAt:jst(now),secondsBeforeOff:delta,status,excludeReason:exc||null,attested:true,axisVersion:state.axisVersion||null,tier:state.tier||null,input:state.input||null,winInput:state.raw||"",forecast:state.forecast||null,reason:state.reason||state.forecast?.reason||null,outcome:null});
 }
 function settle(r,{now,official,voidReason,quinella,wide}){
  ok(r?.version===VERSION&&!r.outcome,"記録済みの結果は上書きしません");ok(official===true,"公式結果を確認してください");ok(Number.isFinite(now)&&now>=Date.parse(r.offAt),"発走前は結果を固定できません");
  const why=String(voidReason||"").trim();if(why){ok(["取消・除外","競走不成立","結果・払戻欠損"].includes(why),"除外理由不正");return {...clone(r),outcome:{recordedAt:jst(now),voidReason:why}};}
  const horseSet=new Set(r.input?.horses?.map(h=>h.no)||[]);
  function parse(s){const a=String(s||"").trim().split(/\r?\n/).filter(Boolean).map(line=>{const m=line.trim().match(/^(\d+)[,\s]+(\d+)[,\s]+(\d+)$/);ok(m,"払戻は 馬番 馬番 円（100円あたり）");const x=+m[1],y=+m[2],pay=+m[3];ok(x!==y&&x>=1&&x<=18&&y>=1&&y<=18&&(!horseSet.size||horseSet.has(x)&&horseSet.has(y))&&Number.isSafeInteger(pay)&&pay>=100,"払戻入力不正");return {a:Math.min(x,y),b:Math.max(x,y),pay};});ok(a.length&&new Set(a.map(v=>v.a+"-"+v.b)).size===a.length,"的中組の欠損・重複");return a;}
  const q=parse(quinella),w=parse(wide);ok(q.length>=1&&w.length>=3,"公式的中組をすべて入力（ワイド3組以上）");
  const results={q:{},w:{}};for(const [t,pays] of [["q",q],["w",w]])for(const [name,list] of Object.entries(r.forecast?.policies?.[t]||{})){const hits=list.map(z=>pays.find(v=>v.a===Math.min(r.input.axis_no,z.opp)&&v.b===Math.max(r.input.axis_no,z.opp))?.pay||0);results[t][name]={points:list.length,hits:hits.filter(x=>x>0).length,stake:100*list.length,payout:hits.reduce((a,b)=>a+b,0)};}
  return {...clone(r),outcome:{recordedAt:jst(now),official:true,quinella:q,wide:w,results}};
 }
 return {version:VERSION,freeze,settle};
}
function forwardUI(root,C){
 const D=root.document;if(!D)return;const $=id=>D.getElementById(id),store="rsa-frozen60-forward-v1";
 let current="",busy=false;
 function records(){const a=JSON.parse(root.localStorage.getItem(store)||"[]");if(!Array.isArray(a)||a.some(x=>x?.version!==C.version||typeof x.key!=="string")||new Set(a.map(x=>x.key)).size!==a.length)throw Error("保存形式不正。上書きしません");return a;}
 function write(a){root.localStorage.setItem(store,JSON.stringify(a));}
 function msg(s){$("f60Status").textContent=s;}
 function read(){return root.RSAFrozenForwardInputV1?.read()||{ready:false,reason:"軸モデル未読込"};}
 function refresh(){try{const a=records();$("f60Count").textContent=a.length+"件（除外 "+a.filter(r=>r.status==="excluded"||r.outcome?.voidReason).length+"件）";if(!a.some(r=>r.key===current))current=a.at(-1)?.key||"";const pick=$("f60Pick");pick.replaceChildren();for(const r of a){const o=D.createElement("option");o.value=r.key;o.textContent=r.key+"｜"+r.status;pick.appendChild(o);}pick.value=current;const r=a.find(x=>x.key===current);$("f60Result").hidden=!r||!!r.outcome;$("f60Summary").textContent=r?(r.outcome?"結果固定済み":"結果未記録")+"｜"+(r.forecast?.policies?.q?.gate_adaptive_mean1?.map(h=>h.opp).join("・")||"馬連なし")+" ／ "+(r.forecast?.policies?.w?.gate_fixed2?.map(h=>h.opp).join("・")||"ワイドなし"):"保存なし";}catch(e){msg(e.message);}}
 function mount(){if($("f60Log"))return;const host=D.querySelector("main.view");if(!host)return;const el=D.createElement("details");el.id="f60Log";el.className="card";el.innerHTML='<summary>前向き検証記録（研究用）</summary><p>端末内保存・仮想100円。発走10分前±1分に手動で固定。時刻・オッズは自己申告であり真正性を保証しません。</p><label>発走予定（日本時間）<input type="time" id="f60Off"></label><label><input type="checkbox" id="f60Attest"> 発走前・今回取得したデータを確認済み</label><label>主評価からの除外（必要時のみ）<select id="f60Exclude"><option value="">なし</option><option>オッズ取得・時刻欠損</option><option>判定未確定</option><option>馬番・データ不一致</option><option>その他（主評価対象外）</option></select></label><button type="button" id="f60Freeze">予測・見送りを固定</button><p id="f60Count"></p><label>記録済みレース<select id="f60Pick"></select></label><p id="f60Summary"></p><div id="f60Result" hidden><label>除外理由（該当時のみ）<select id="f60Void"><option value="">なし</option><option>取消・除外</option><option>競走不成立</option><option>結果・払戻欠損</option></select></label><label>公式馬連払戻（馬番 馬番 円）<textarea id="f60Q" rows="2" placeholder="3 5 1200"></textarea></label><label>公式ワイド払戻（全的中組・1行ずつ）<textarea id="f60W" rows="4" placeholder="3 5 500&#10;3 8 600&#10;5 8 400"></textarea></label><label><input type="checkbox" id="f60Official"> 公式結果・払戻または除外理由を確認済み</label><button type="button" id="f60Settle">結果を固定</button></div><button type="button" id="f60Export">全記録JSONを保存</button><p id="f60Status" role="status" aria-live="polite"></p>';host.appendChild(el);
 el.addEventListener("change",e=>{if(e.target.id==="f60Pick"){current=e.target.value;for(const id of ["f60Q","f60W","f60Void"])$(id).value="";$("f60Official").checked=false;refresh();}});
 el.addEventListener("click",e=>{const id=e.target.id;if(!["f60Freeze","f60Settle","f60Export"].includes(id)||busy)return;busy=true;try{const a=records();if(id==="f60Freeze"){const r=C.freeze({state:read(),off:$("f60Off").value,now:Date.now(),attested:$("f60Attest").checked,records:a,exclude:$("f60Exclude").value});write([...a,r]);current=r.key;$("f60Attest").checked=false;$("f60Exclude").value="";$("f60Off").value="";for(const id of ["f60Q","f60W","f60Void"])$(id).value="";$("f60Official").checked=false;refresh();msg("固定しました。端末内保存です。");}if(id==="f60Settle"){const i=a.findIndex(r=>r.key===current);if(i<0)throw Error("レースを選択してください");a[i]=C.settle(a[i],{now:Date.now(),official:$("f60Official").checked,voidReason:$("f60Void").value,quinella:$("f60Q").value,wide:$("f60W").value});write(a);for(const id of ["f60Q","f60W","f60Void"])$(id).value="";$("f60Official").checked=false;refresh();msg("結果を固定しました。");}if(id==="f60Export"){const u=root.URL.createObjectURL(new Blob([JSON.stringify({version:C.version,records:a},null,2)],{type:"application/json"}));const link=D.createElement("a");link.href=u;link.download="axis60-forward-log.json";D.body.appendChild(link);link.click();link.remove();root.setTimeout(()=>root.URL.revokeObjectURL(u),1000);}}catch(e){msg(e.message||String(e));}finally{busy=false;}});
 refresh();}
 if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
}
const C=forwardCore();root.RSAFrozenForwardLogV1=Object.freeze(C);forwardUI(root,C);
})(typeof window==='object'?window:globalThis);
