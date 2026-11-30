/* Phase 41. Separate research storage. No production ledger/budget writes. */
(function(root){"use strict";
const S="hidb-nongraded-forward-v1",V="hidb-axis8-v1-nongraded-research-20261130",DB="rsa-hidb-nongraded-forward-v1",venues={"01":"札幌","02":"函館","03":"福島","04":"新潟","05":"東京","06":"中山","07":"中京","08":"京都","09":"阪神","10":"小倉"};
const req=(b,m)=>{if(!b)throw Error(m)},finite=x=>typeof x==="number"&&Number.isFinite(x),norm=x=>String(x??"").normalize("NFKC").trim();
function capture(s,{raceId,time,checked},at=new Date()){
 req(s?.version===V&&Number.isInteger(s.generation)&&s.generation>0,"今回の研究判定と馬番確認が必要");
 const r=s.race,n=r?.field_size;
 req(checked===true&&r&&typeof r.name==="string"&&norm(r.name)&&["OP","L","3勝"].includes(r.grade)&&["芝","ダ","ダート"].includes(r.surface)&&!/障害|ジャンプ|J[・.\s-]*G(?:[123]|I{1,3})/i.test(norm(r.name))&&Number.isInteger(n)&&n>=12&&n<=18&&Number.isInteger(r.distance)&&r.distance>600,"研究対象条件・公式情報を確認");
 req(typeof raceId==="string"&&/^\d{16}$/.test(raceId)&&raceId.slice(0,8)===r.date.replace(/-/g,"")&&venues[raceId.slice(8,10)]===r.venue&&+raceId.slice(-2)>=1&&+raceId.slice(-2)<=12,"16桁ID・日付・競馬場を確認");
 req(/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time),"日時形式不正");
 const st=r.date+"T"+time+":00+09:00",cap=at.toISOString();
 req(at.getTime()<Date.parse(st)&&new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit"}).format(at)===r.date,"当日かつ予定発走前のみ保存");
 const hs=s.horses;
 req(Array.isArray(hs)&&hs.length===n&&hs.every((h,i)=>h.no===i+1&&norm(h.name)&&finite(h.odds)&&h.odds>=1&&finite(h.v1_score)&&finite(h.m3_score))&&new Set(hs.map(h=>norm(h.name))).size===n,"全頭の名簿・能力値不正");
 for(const k of ["v1_rank","m3_rank"])req(hs.map(h=>h[k]).sort((a,b)=>a-b).every((v,i)=>v===i+1),"順位不正");
 const ability={ready:true,activeModel:"v1",rows:hs.map(h=>({no:h.no,name:h.name,abilityRank:h.v1_rank}))},finish={ready:true,rows:hs.map(h=>({no:h.no,name:h.name,finishRank:h.m3_rank}))};
 const x=root.RSAHIDBNonGradedV1?.compute({grade:r.grade,field:n,surface:r.surface,name:r.name,ability,finish,odds:hs.map(h=>h.no+" "+h.odds).join("\n")});
 req(x?.ready&&x.version===V&&+x.axis.no===s.axis&&x.structure===s.structure&&x.status===s.status&&x.tier===s.tier&&Array.isArray(s.calibrated)&&s.calibrated.length===3&&s.calibrated.every((v,i)=>finite(v)&&Math.abs(v-x.calibrated[i])<1e-10),"研究判定再照合エラー");
 return JSON.parse(JSON.stringify({schema:S,kind:"prediction",id:"hidb-ng-"+raceId+"-"+cap,race:{...r,surface:r.surface==="ダ"?"ダート":r.surface,race_id:raceId},captured_at:cap,scheduled_at:st,schedule_checked:true,roster_checked:true,version:V,generation:s.generation,status:x.status,tier:x.tier,axis:s.axis,structure:x.structure,calibrated:x.calibrated,horses:hs,runtime:{scope:"nongraded-research",ability:"v1",going:s.going,number_mapping_confirmed:true}}));
}
function open(){return new Promise((resolve,reject)=>{let q;try{q=root.indexedDB.open(DB,1)}catch(e){reject(e);return}let blocked=false;q.onupgradeneeded=()=>q.result.createObjectStore("predictions",{keyPath:"race.race_id"});q.onblocked=()=>{blocked=true;reject(Error("他タブがDBを使用中"))};q.onerror=()=>reject(q.error);q.onsuccess=()=>{if(blocked){q.result.close();return}q.result.onversionchange=()=>q.result.close();resolve(q.result)}})}
async function tx(mode,fn){const db=await open();try{return await new Promise((resolve,reject)=>{const t=db.transaction("predictions",mode);let q;t.oncomplete=()=>resolve(q?.result);t.onabort=()=>reject(q?.error||t.error||Error("記録失敗"));t.onerror=()=>{};try{q=fn(t.objectStore("predictions"))}catch(e){t.abort();reject(e)}})}finally{db.close()}}
const add=p=>tx("readwrite",s=>s.add(p)),all=()=>tx("readonly",s=>s.getAll());
root.RSAHIDBNonGradedRecordV1=Object.freeze({capture,add,all,schema:S,dbName:DB});
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),val=id=>String($(id)?.value??"").trim(),say=s=>{if($("hidb41Status"))$("hidb41Status").textContent=s};
let busy=false;
function reset(){const c=$("hidb41Checked");if(c)c.checked=false;}
function bind(){
 const host=$("hidb41Record");if(!host)return;
 host.addEventListener("click",async e=>{const id=e.target?.id;if(!["hidb41Save","hidb41Export"].includes(id)||busy)return;busy=true;$("hidb41Save").disabled=true;$("hidb41Export").disabled=true;try{
 if(id==="hidb41Save"){const p=capture(root.RSAHIDBNonGradedReadV1?.getSnapshot(),{raceId:norm(val("hidb41RaceId")),time:val("hidb41Time"),checked:$("hidb41Checked").checked});await add(p);reset();say("保存成功｜重賞外DBに固定しました。JSONを書き出してください。");}
 else{const records=await all();req(records.length,"記録なし");const url=root.URL.createObjectURL(new Blob([JSON.stringify({schema:S,records},null,2)],{type:"application/json"}));const a=D.createElement("a");a.href=url;a.download="hidb_nongraded_"+new Date().toISOString().replace(/[:.]/g,"-")+".json";D.body.append(a);a.click();a.remove();root.setTimeout(()=>root.URL.revokeObjectURL(url),3000);say(records.length+"件の書き出しを開始。保存先を確認してください。");}
 }catch(err){say(err?.name==="ConstraintError"?"同一レースIDは保存済み。上書きしません。":String(err?.message||err))}finally{busy=false;$("hidb41Save").disabled=false;$("hidb41Export").disabled=false;}});
 const resetFields=["raceDate","venue","raceName","grade","surface","distance","fieldSize","going","csvFile","oddsPaste","hidb40Confirm","hidb41RaceId","hidb41Time"];
 for(const ev of ["input","change"])D.addEventListener(ev,e=>{if(resetFields.includes(e.target?.id))reset()},true);
 D.addEventListener("click",e=>{if(["parseCsvBtn","applyOddsBtn","clearOddsBtn"].includes(e.target?.id))reset()},true);
 root.addEventListener("rsa-analysis-start",()=>{reset();$("hidb41RaceId").value="";$("hidb41Time").value="";});
 host.addEventListener("toggle",async()=>{if(host.open&&!busy)try{say("端末内記録 "+(await all()).length+"件")}catch(e){say("DB確認失敗："+String(e.message||e))}});
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window!=="undefined"?window:globalThis);
