/* Phase 6: local research operations. No prediction or purchase writes. */
(function(root){"use strict";
const RECORD_KEY="rsa.qualitativeEvidence.v1",RESULT_KEY="rsa.qualitativeResults.v1",fail=m=>{throw Error(m)},str=v=>typeof v==="string"?v.trim():"";
function data(recordText,resultText,now,E){
 const rs=E.records(recordText),os=E.outcomes(resultText,rs,now),matched=new Set(os.map(o=>o.key));
 const rows=rs.map(r=>({key:r.key,race:r.race,cutoff:r.cutoff,state:matched.has(r.key)?"matched":Date.parse(r.cutoff)<=now?"pending":"future",roster:r.roster}));
 return {rs,os,rows,counts:{total:rows.length,matched:os.length,pending:rows.filter(r=>r.state==="pending").length,future:rows.filter(r=>r.state==="future").length}};
}
function add(recordText,resultText,input,now,E){
 const d=data(recordText,resultText,now,E),r=d.rs.find(r=>r.key===input.key);
 if(!r||d.os.some(o=>o.key===r.key))fail("未照合の記録を選択してください（上書き不可）");
 if(input.attested!==true)fail("公式確定成績・全出走馬・取消除外・同着なしを確認してください");
 if(!Array.isArray(input.top)||input.top.length!==3||input.top.some(x=>!Number.isInteger(x))||new Set(input.top).size!==3)fail("1〜3着を別々の馬で指定してください");
 const top=input.top.map(no=>{const h=r.roster.find(h=>h.no===no);if(!h)fail("馬番不一致");return [h.no,h.name]}).flat();
 const values=[r.race.raceDate,r.race.venue,r.race.raceName,str(input.field),...top,str(input.confirmed),str(input.source),"確認済"].map(String);
 if(values.some(x=>!x||/[\r\n|]/.test(x)))fail("未入力または区切り文字の混入");
 const next=[str(resultText),values.join(" | ")].filter(Boolean).join("\n");
 data(recordText,next,now,E);return next;
}
const C=Object.freeze({data,add,RECORD_KEY,RESULT_KEY});root.RSAQualitativeOperationsV1=C;
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),val=id=>str($(id)?.value),E=()=>root.RSAQualitativeEvaluationV1;
function read(){const recordText=root.localStorage.getItem(RECORD_KEY)||"[]",resultText=root.localStorage.getItem(RESULT_KEY)||"";return {recordText,resultText,...data(recordText,resultText,Date.now(),E())}}
function option(select,value,label){const o=D.createElement("option");o.value=String(value);o.textContent=label;select.appendChild(o)}
function say(s){if($("qeoStatus"))$("qeoStatus").textContent=s}
function dashboard(){
 try{const d=read();$("qeoCounts").textContent="記録 "+d.counts.total+"件 ｜ 照合済 "+d.counts.matched+"件 ｜ 未照合 "+d.counts.pending+"件 ｜ 発走前 "+d.counts.future+"件";
 if($("qeoList")){$("qeoList").replaceChildren();for(const r of d.rows.slice().sort((a,b)=>b.race.raceDate.localeCompare(a.race.raceDate)).slice(0,100)){const p=D.createElement("p");p.textContent=r.race.raceDate+"｜"+r.race.venue+" "+r.race.raceName+"｜"+({matched:"照合済（自己確認）",pending:"結果待ち・未照合",future:"発走予定前"}[r.state]);$("qeoList").appendChild(p)}}
 return d;
 }catch(e){$("qeoCounts").textContent="研究記録の確認が必要："+e.message;say(e.message);return null}
}
function download(name,text,type){const u=root.URL.createObjectURL(new Blob([text],{type})),a=D.createElement("a");a.href=u;a.download=name;D.body.append(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(u),1000)}
function bind(){
 if(!$("qeoCounts"))return;
 dashboard();
 for(const ev of ["pageshow","storage","rsa-qe-record-saved"])root.addEventListener(ev,dashboard);
 if(!$("qeoRace"))return;
 let current=null;
 function fill(){
 const r=current?.rows.find(x=>x.key===val("qeoRace"));
 for(const id of ["qeoFirst","qeoSecond","qeoThird"]){const s=$(id);s.replaceChildren();option(s,"","選択");if(r)for(const h of r.roster)option(s,h.no,h.no+"番 "+h.name)}
 $("qeoField").value="";$("qeoConfirmed").value="";$("qeoSource").value="";$("qeoAttest").checked=false;$("qeoSave").disabled=!r;
 }
 function refresh(){current=dashboard();const s=$("qeoRace");s.replaceChildren();option(s,"","レースを選択");if(current)for(const r of current.rows.filter(r=>r.state==="pending").sort((a,b)=>b.race.raceDate.localeCompare(a.race.raceDate)))option(s,r.key,r.race.raceDate+"｜"+r.race.venue+" "+r.race.raceName);fill()}
 $("qeoRace").addEventListener("change",fill);
 $("qeoRefresh").addEventListener("click",refresh);
 $("qeoSave").addEventListener("click",()=>{try{
 const d=read(),confirmed=val("qeoConfirmed");
 const next=add(d.recordText,d.resultText,{key:val("qeoRace"),field:val("qeoField"),top:["qeoFirst","qeoSecond","qeoThird"].map(id=>Number(val(id))),confirmed:confirmed?confirmed+"+09:00":"",source:val("qeoSource"),attested:$("qeoAttest").checked},Date.now(),E());
 // Local research result key only; detect stale storage before append.
 if((root.localStorage.getItem(RESULT_KEY)||"")!==d.resultText||(root.localStorage.getItem(RECORD_KEY)||"[]")!==d.recordText)fail("別画面で記録が変化しました。再読込してください");
 root.localStorage.setItem(RESULT_KEY,next);refresh();say("確定結果を端末に保存しました（自己確認）。集計用入力に反映するには下のボタンを使用してください。");
 }catch(e){say(e.message)}});
 $("qeoUse").addEventListener("click",()=>{try{const d=read();$("qevRecords").value=d.recordText;$("qevResults").value=d.resultText;for(const id of ["qevRecords","qevResults"])$(id).dispatchEvent(new root.Event("input",{bubbles:true}));say("保存済み記録と結果を集計欄に読み込みました")}catch(e){say(e.message)}});
 $("qeoExportRecords").addEventListener("click",()=>{try{download("rsa-qualitative-evidence-v1.json",read().recordText,"application/json")}catch(e){say(e.message)}});
 $("qeoExportResults").addEventListener("click",()=>{try{download("rsa-qualitative-results-v1.txt",read().resultText,"text/plain;charset=utf-8")}catch(e){say(e.message)}});
 root.addEventListener("storage",refresh);refresh();
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window==="undefined"?globalThis:window);
