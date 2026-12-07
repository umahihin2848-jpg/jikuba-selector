"use strict";
const RSARaceCapCore=(function makeCore(){
 "use strict";
 const CAP=4000, VERSION="race-cap-2027-v1";
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 function empty(){return {version:VERSION,totals:{}}}
 function key(r){if(!r||!/^2027-\d{2}-\d{2}$/.test(r.date)||typeof r.name!=="string"||!r.name.trim())throw Error("年間登録レースを確認してください");return r.date+"|"+r.name;}
 function validate(s,rows){if(!s||s.version!==VERSION||!s.totals||typeof s.totals!=="object"||Array.isArray(s.totals))throw Error("予算記録が不正です。上書きしません。");const valid=new Set(rows.map(key));for(const [k,v] of Object.entries(s.totals)){if(!valid.has(k)||!Number.isInteger(v)||v<100||v>CAP||v%100)throw Error("予算記録が不正です。上書きしません。");}return s}
 function amount(raw){if(!/^\d+$/.test(String(raw).trim()))throw Error("100円単位の正の整数を入力してください。");const n=Number(raw);if(!Number.isSafeInteger(n)||n<=0||n%100||n>CAP)throw Error("100円単位・4,000円以内で入力してください。");return n}
 function add(s,rows,r,raw){validate(s,rows);const k=key(r),n=amount(raw);if(!rows.some(x=>key(x)===k))throw Error("年間登録外です。");const old=own(s.totals,k)?s.totals[k]:0;if(old+n>CAP)throw Error("合計4,000円を超えるため登録できません。追加購入しないでください。");return {version:VERSION,totals:{...s.totals,[k]:old+n}}}
 function summary(s,r){const used=r?(s.totals[key(r)]||0):null;return {used,remaining:used===null?null:CAP-used,annual:Object.values(s.totals).reduce((a,b)=>a+b,0),count:Object.keys(s.totals).length}}
 return {CAP,VERSION,empty,key,validate,amount,add,summary}
})();
if(typeof module!=="undefined")module.exports=RSARaceCapCore;
(function ui(root,C){
 "use strict";
 if(!root.document)return;
 const d=root.document,$=id=>d.getElementById(id),yen=n=>n.toLocaleString("ja-JP")+"円";
 const schedule=root.RSAAnnualScope2027;
 if(!schedule)return;
 const rows=schedule.rows;
 let state=null,busy=false,problem="",notice="",lastKey="";
 function selected(){const r=schedule.check($("raceDate")?.value,$("raceName")?.value,$("grade")?.value);return r.ok&&root.RSAGradedScopeV1?.allowed()&&!root.RSAOperationScopeV1?.check($("surface")?.value,$("distance")?.value)?.researchOnly?r.race:null}
 function open(){return new Promise((resolve,reject)=>{let q;try{q=root.indexedDB.open("rsa-race-cap-2027",1)}catch(e){reject(e);return}let blocked=false;q.onupgradeneeded=()=>q.result.createObjectStore("budget");q.onblocked=()=>{blocked=true;reject(Error("別タブが予算記録を使用中です。"))};q.onerror=()=>reject(q.error||Error("予算記録を開けません。"));q.onsuccess=()=>{const db=q.result;if(blocked){db.close();return}db.onversionchange=()=>db.close();resolve(db)}})}
 async function transact(r,raw){const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction("budget",r?"readwrite":"readonly"),st=tx.objectStore("budget");let value,err;tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(err||tx.error||Error("予算記録が中断されました。"));tx.onerror=()=>{};const q=st.get("2027");q.onsuccess=()=>{try{value=C.validate(q.result===undefined?C.empty():q.result,rows);if(r){value=C.add(value,rows,r,raw);st.put(value,"2027")}}catch(e){err=e;tx.abort()}}})}finally{db.close()}}
 function draw(){
  const r=selected(),k=r?C.key(r):"";
  if(k!==lastKey){lastKey=k;$("raceCapAmount").value="";notice=""}
  const s=state?C.summary(state,r):null;
  $("raceCapCurrent").textContent=r?r.date+" "+r.name:"年間登録レースを入力してください。";
  $("raceCapUsed").textContent=s?.used!=null?yen(s.used):"—";
  $("raceCapRemaining").textContent=s?.remaining!=null?yen(s.remaining):"—";
  $("raceCapAnnual").textContent=s?yen(s.annual)+"（"+s.count+"レース）":"—";
  $("raceCapAmount").disabled=busy||!!problem||!r||!state||s?.remaining===0;
  $("raceCapAmount").max=s?.remaining??0;
  $("raceCapRecord").disabled=$("raceCapAmount").disabled;
  $("raceCapStatus").textContent=busy?"予算記録を確認中…":problem?"予算記録を確認できません。購入せずに確認してください："+problem:notice||(s?.remaining===0?"上限に達しました。このレースの追加購入はしないでください。":"上限は使い切る必要はありません。見送り分は他のレースへ振り替えません。");
 }
 async function refresh(){if(busy)return;busy=true;draw();try{state=await transact(null);problem=""}catch(e){state=null;problem=String(e.message||e)}finally{busy=false;draw()}}
 async function record(){if(busy||problem||!state)return;const r=selected();if(!r)return;const raw=$("raceCapAmount").value;let n;try{n=C.amount(raw);C.add(state,rows,r,n)}catch(e){notice=String(e.message||e);draw();return}if(!root.confirm(r.name+"："+yen(n)+"を上限管理の記録に追加します。実際の購入は行いません。記録後の取り消し・払い戻しによる枠の復活はできません。よろしいですか？"))return;
  busy=true;notice="";draw();try{state=await transact(r,n);$("raceCapAmount").value="";notice="記録済み。追加購入は累計上限内に限ります。";problem=""}catch(e){notice=String(e.message||e);try{state=await transact(null);problem=""}catch(e2){state=null;problem=String(e2.message||e2)}}finally{busy=false;draw()}
 }
 const host=$("raceCapPanel");if(!host)return;
 $("raceCapRecord").addEventListener("click",record);$("raceCapRefresh").addEventListener("click",refresh);
 for(const ev of ["input","change"])d.addEventListener(ev,e=>{if(["raceDate","raceName","grade","surface","distance"].includes(e.target?.id))draw()},true);
 root.addEventListener("focus",refresh);root.addEventListener("pageshow",refresh);
 d.addEventListener("visibilitychange",()=>{if(d.visibilityState==="visible")refresh()});
 draw();refresh()
})(typeof window!=="undefined"?window:globalThis,RSARaceCapCore);
