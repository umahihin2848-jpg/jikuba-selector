/* Annual coverage audit only. No analysis, probabilities, purchases or production writes. */
(function(root){"use strict";
const V="rsa-annual-coverage-v1",STORE="rsa.annualCoverage.dispositions.v1";
const req=(b,m)=>{if(!b)throw Error(m)},norm=v=>String(v??"").normalize("NFKC").trim();
const day=t=>new Date(t+9*3600000).toISOString().slice(0,10);
const utc=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString()===s;
const jst=(s,date)=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:00\+09:00$/.test(s)&&s.slice(0,10)===date&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)+9*3600000).toISOString().slice(0,19)===s.slice(0,19);
const key=r=>JSON.stringify([r.date,r.name]);
const kinds=["pre_skip","hold","scope_out"];
function registry(A){req(A?.rows?.length===117&&typeof A.lookup==="function","年間登録117Rを確認");const rows=A.rows;req(new Set(rows.map(key)).size===rows.length,"年間登録重複");return rows;}
function dispositions(doc,A,now){
 registry(A);req(doc?.version===V&&Array.isArray(doc.records)&&doc.records.length<=117,"事前理由記録の形式不正");const seen=new Set();
 for(const p of doc.records){const r=A.lookup(p?.date,p?.name);req(r&&p.name===r.name&&p.date===r.date&&p.grade===r.grade&&!seen.has(key(r)),"登録外・重複理由記録");seen.add(key(r));
 req(kinds.includes(p.kind)&&typeof p.reason==="string"&&p.reason.trim().length>0&&p.reason.length<=300&&p.attested===true&&p.clock_trust==="client_unverified","事前理由・確認情報不正");
 req(utc(p.captured_at)&&jst(p.cutoff,r.date)&&day(Date.parse(p.captured_at))===r.date&&Date.parse(p.captured_at)<Date.parse(p.cutoff)&&Date.parse(p.captured_at)<=now,"事前理由の時刻不正");
 }return doc.records;
}
function register(doc,input,A,now){
 const old=dispositions(doc,A,now),r=A.lookup(input.date,input.name);req(r&&!old.some(p=>key(p)===key(r)),"未登録レースまたは既に記録済み");
 const p={date:r.date,name:r.name,grade:r.grade,kind:input.kind,reason:norm(input.reason),cutoff:input.cutoff,captured_at:new Date(now).toISOString(),attested:input.attested===true,clock_trust:"client_unverified"};
 const out={version:V,records:[...old,p]};dispositions(out,A,now);return out;
}
const venues={"01":"札幌","02":"函館","03":"福島","04":"新潟","05":"東京","06":"中山","07":"中京","08":"京都","09":"阪神","10":"小倉"};
function report(pred,doc,A,now){
 const annual=registry(A),ds=dispositions(doc,A,now),dm=new Map(ds.map(p=>[key(p),p])),pm=new Map(),unmatched=[],issues=[],ids=new Map(),duplicateKeys=new Set();
 req(Number.isFinite(now)&&pred?.schema==="hidb-forward-v1"&&Array.isArray(pred.records)&&pred.records.length<=117,"重賞HIDB書き出しJSONが必要");
 for(const p of pred.records){
 const r=p?.race,a=A.lookup(r?.date,r?.name),id=r?.race_id,k=a?key(a):null;
 if(!a){unmatched.push({id:id??null,date:r?.date??null,name:r?.name??null});continue;}
 if(pm.has(k)||duplicateKeys.has(k)){duplicateKeys.add(k);pm.delete(k);issues.push({key:k,id,reason:"年間レース重複"});continue;}
 if(ids.has(id)&&ids.get(id)!==k){duplicateKeys.add(ids.get(id));pm.delete(ids.get(id));issues.push({key:ids.get(id),id,reason:"レースID重複"});}
 if(typeof id!=="string"||!/^\d{16}$/.test(id)||ids.has(id)||id.slice(0,8)!==r.date.replace(/-/g,"")||venues[id.slice(8,10)]!==r.venue||+id.slice(-2)<1||+id.slice(-2)>12){duplicateKeys.add(k);issues.push({key:k,id,reason:"レースID不正・重複"});continue;}
 ids.set(id,k);
 const n=r.field_size,h=p.horses;
 const valid=p.schema===pred.schema&&p.kind==="prediction"&&p.version==="axis8-primary-20261125-v1"&&A.check(r.date,r.name,r.grade).ok===true&&["芝","ダート","ダ"].includes(r.surface)&&Number.isInteger(r.distance)&&r.distance>0&&!(r.surface!=="芝"&&r.distance>=1800)&&Number.isInteger(n)&&n>=12&&n<=18&&Array.isArray(h)&&h.length===n&&h.every((x,i)=>x.no===i+1&&norm(x.name)&&Number.isFinite(x.odds)&&x.odds>=1)&&new Set(h.map(x=>norm(x.name))).size===n&&utc(p.captured_at)&&jst(p.scheduled_at,r.date)&&day(Date.parse(p.captured_at))===r.date&&Date.parse(p.captured_at)<Date.parse(p.scheduled_at)&&Date.parse(p.captured_at)<=now&&p.id==="hidb-"+id+"-"+p.captured_at&&p.schedule_checked===true&&p.roster_checked===true&&p.runtime?.number_mapping_confirmed===true&&Number.isInteger(p.axis)&&p.axis>=1&&p.axis<=n&&["S","A","B","C"].includes(p.tier)&&p.status===(p.tier==="C"?"skip":"candidate");
 if(!valid){duplicateKeys.add(k);issues.push({key:k,id,reason:"保存形式・対象・時刻・名簿の要確認"});continue;}pm.set(k,p);
 }
 const today=day(now);
 const rows=annual.map(r=>{const k=key(r),p=pm.get(k),d=dm.get(k);let state;
 if(duplicateKeys.has(k))state="review";
 else if(p&&d&&(Date.parse(d.captured_at)>Date.parse(p.captured_at)||d.cutoff!==p.scheduled_at||d.kind==="scope_out"))state="review";
 else if(p)state=p.status==="skip"?"final_skip":"candidate";
 else if(d)state=d.kind;
 else if(r.grade==="L")state="registry_pending";
 else if(r.date>today)state="future";
 else if(r.date===today)state="today_unconfirmed";
 else state="missing";
 return {...r,key:k,state,record_id:p?.id??null,disposition:d??null,elapsed_day:r.date<today};
 });
 const counts={};for(const row of rows)counts[row.state]=(counts[row.state]||0)+1;
 const past=rows.filter(r=>r.elapsed_day),validPast=past.filter(r=>["candidate","final_skip"].includes(r.state)).length;
 return {version:V,registry_total:annual.length,counts,elapsed_calendar_days_races:past.length,elapsed_saved_prediction_records:validPast,elapsed_record_fraction:past.length?validPast/past.length:null,rows,issues,unmatched,limitations:["Coverage only: records are not authenticated or replay-validated. Use PR #57 for scoring.","Annual calendar includes pending classifications and races later found outside operational scope; no official start times are embedded.","Today without a record is not automatically missing. Missing is absence from the supplied export, not proof of non-analysis.","Preliminary dispositions are manual attestations, not a final Axis8 prediction. No backfill."]};
}
root.RSAAnnualCoverageV1=Object.freeze({V,STORE,register,report,dispositions});
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),A=root.RSAAnnualScope2027,empty=()=>({version:V,records:[]});
let pred={schema:"hidb-forward-v1",records:[]},imported=false;
const load=()=>JSON.parse(root.localStorage.getItem(STORE)||JSON.stringify(empty()));
const labels={candidate:"軸候補・保存記録あり",final_skip:"確定C見送り・保存記録あり",pre_skip:"事前見送り（自己申告）",hold:"判定保留（自己申告）",scope_out:"対象外（自己申告）",registry_pending:"格付け保留",future:"今後",today_unconfirmed:"当日・未確認",missing:"読込記録なし",review:"要確認"};
const status=m=>{$("acStatus").textContent=m};
function render(){const result=report(pred,load(),A,Date.now());$("acSummary").textContent="年間登録 "+result.registry_total+"件｜"+(imported?"HIDB読込済":"HIDB未読込（記録なしとは断定しない）")+"｜経過日対象 "+result.elapsed_calendar_days_races+"件｜保存記録あり "+result.elapsed_saved_prediction_records+"件";$("acCounts").textContent=Object.entries(result.counts).map(([k,n])=>(!imported&&k==="missing"?"HIDB未読込":labels[k])+" "+n+"件").join("｜");$("acIssues").textContent=result.issues.length+"件の要確認入力、登録外 "+result.unmatched.length+"件";
 const out=$("acList");out.replaceChildren();for(const r of result.rows){const li=D.createElement("li");li.textContent=r.date+" "+r.name+" "+r.grade+"｜"+(!imported&&r.state==="missing"?"HIDB未読込":labels[r.state])+(r.disposition?"｜"+r.disposition.reason:"");out.appendChild(li);}
}
function bind(){
 registry(A);const s=$("acRace");for(const r of A.rows){const op=D.createElement("option");op.value=key(r);op.textContent=r.date+" "+r.name+" "+r.grade;s.appendChild(op);}
 $("acImport").addEventListener("change",async e=>{try{const f=e.target.files[0];if(!f)return;req(f.size<=25000000,"25MB以下のJSONを選択");const x=JSON.parse(await f.text());report(x,load(),A,Date.now());pred=x;imported=true;render();status("読込完了。評価用の確定結果や購入判定は変更しません。");}catch(err){status(err.message)}});
 $("acSave").addEventListener("click",()=>{try{const [date,name]=JSON.parse(s.value),before=load(),now=Date.now();const x=register(before,{date,name,kind:$("acKind").value,reason:$("acReason").value,cutoff:date+"T"+$("acTime").value+":00+09:00",attested:$("acAttest").checked},A,now);req(JSON.stringify(load())===JSON.stringify(before),"別画面で記録変更");root.localStorage.setItem(STORE,JSON.stringify(x));$("acAttest").checked=false;render();status("事前理由を端末内に保存しました。HIDBとは別の記録です。");}catch(err){status(err.message)}});
 $("acRefresh").addEventListener("click",()=>{try{render();status("更新しました。")}catch(err){status(err.message)}});
 $("acExport").addEventListener("click",()=>{try{const x=load();dispositions(x,A,Date.now());const u=root.URL.createObjectURL(new Blob([JSON.stringify(x,null,2)],{type:"application/json"})),a=D.createElement("a");a.href=u;a.download="rsa-annual-dispositions-v1.json";D.body.appendChild(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(u),1000);status("書き出し開始。ファイルを確認してください。");}catch(err){status(err.message)}});
 try{render()}catch(err){status(err.message)}
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window==="undefined"?globalThis:window);
