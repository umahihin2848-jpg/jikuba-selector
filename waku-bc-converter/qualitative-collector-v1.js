/* Phase 2: manual evidence capture only. No fetch, scoring or production model writes. */
(function(root){"use strict";
const VERSION="qe-collector-20261205-v1",PREFIX="QE2:";
const hints=Object.freeze({
 "前走不利":"前走の日付・競馬場・R、映像の地点、観察した接触・進路・出遅れ・外回し等。着差の補正値は推測しない。",
 "当日馬場":"対象と同じ芝／ダートの終了済みレース、距離・馬場・ペース・内外・先行差しの事実。反例も記録。",
 "対戦レベル":"過去対戦レース名と相手馬、今回の発走前に判明した次走成績。将来の成績は禁止。",
 "ラップ適性":"過去レースの日付・距離・ラップ・位置取りと今回条件との違い。既存M3等の数値を転記しない。",
 "展開・進路":"過去映像・発走前コメント等で観察した行動。騎手の意図や今回の隊列は事実と混同しない。"
});
const kinds=["公式成績・裁決","レース映像","公表記事・回顧","公表コメント","自身の観察"];
const overlaps=["未確認","既存情報の再記述","追加情報候補"];
const clean=v=>typeof v==="string"?v.trim():"",fail=m=>{throw Error(m)};
function single(v,max,field){v=clean(v);if(!v||v.length>max||/[\r\n|]/.test(v))fail(field+"を確認（改行・区切り文字不可）");return v}
function time(v){return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?\+09:00$/.test(v)?Date.parse(v):NaN}
function date(v){return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v}
function raceKey(r){if(!r||!date(r.raceDate))fail("対象レースの日付を確認");return JSON.stringify([r.raceDate,single(r.venue,30,"競馬場"),single(r.raceName,120,"レース名"),single(r.surface,10,"芝・ダート"),single(r.distance,8,"距離")])}
function build(input,race,now,cutoff){
 const key=raceKey(race),factor=clean(input.factor),horse=single(input.horse,100,"対象馬名（馬場全体は全体）"),kind=clean(input.kind),overlap=clean(input.overlap);
 if(!Object.hasOwn(hints,factor)||!kinds.includes(kind)||!overlaps.includes(overlap))fail("評価項目・資料種別・重複区分を確認");
 if(horse==="全体"&&factor!=="当日馬場")fail("馬場全体以外は対象馬名が必要");
 const observed=clean(input.observed),available=clean(input.available),source=single(input.source,500,"出典"),reference=single(input.reference,160,"観察対象レース／資料箇所"),fact=single(input.fact,1000,"観察事実");
 if(!Number.isFinite(time(observed))||!Number.isFinite(time(available))||time(observed)>time(available)||time(available)>now||time(available)>=cutoff||!Number.isFinite(cutoff)||now>=cutoff)fail("観察・入手日時と発走前締切を確認");
 if(factor==="前走不利"&&observed.slice(0,10)>=race.raceDate)fail("前走不利は今回より前の日付のレースに限定");
 if(factor==="当日馬場"&&observed.slice(0,10)!==race.raceDate)fail("当日馬場は対象日と同日の終了済み別レースに限定");
 if(input.otherRace!==true)fail("今回レースの結果・発走後情報ではないことを確認");
 const metadata={version:VERSION,target:key,factor,horse,kind,overlap,observed,reference,fact};
 const detail=PREFIX+JSON.stringify(metadata);
 if(detail.length>2000)fail("資料が長すぎます");
 return {line:available+" | "+source+" | "+detail,metadata};
}
function decode(detail,source,available,race,now,cutoff){
 if(!detail.startsWith(PREFIX))return null;
 let x;try{x=JSON.parse(detail.slice(PREFIX.length))}catch{fail("構造化資料の形式が不正")};
 if(x?.version!==VERSION||x.target!==raceKey(race))fail("別レースの資料です。今回の資料に差し替えてください");
 const b=build({...x,source,available,otherRace:true},race,now,cutoff);
 return b.metadata;
}
function append(raw,line){const lines=clean(raw).split(/\r?\n/).filter(x=>x.trim());if(lines.length>=50)fail("資料は50件まで");
 if(lines.some(x=>x.trim()===line.trim()))fail("同一資料は追加済み");return [...lines,line].join("\n")}
const C=Object.freeze({VERSION,hints,kinds:Object.freeze(kinds),overlaps:Object.freeze(overlaps),build,decode,append});
root.RSAQualitativeCollectorV1=C;
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),val=id=>clean($(id)?.value);
function bind(){if(!$("qecAdd"))return;
 const status=$("qecStatus"),raw=$("qeEvidence"),factor=$("qecFactor");
 function hint(){$("qecHint").textContent=hints[val("qecFactor")]||""}
 function count(){const n=clean(raw.value).split(/\r?\n/).filter(x=>x.trim()).length;status.textContent="登録資料 "+n+"件 / 50件｜追加候補は未検証"}
 factor.addEventListener("change",hint);raw.addEventListener("input",count);
 $("qecAdd").addEventListener("click",()=>{try{
 const race=Object.fromEntries(["raceDate","venue","raceName","surface","distance"].map(id=>[id,val(id)]));
 const cutoff=Date.parse(race.raceDate+"T"+val("qeTime")+":00+09:00"),jst=id=>val(id)?val(id)+"+09:00":"";
 const b=build({factor:val("qecFactor"),horse:val("qecHorse"),kind:val("qecKind"),overlap:val("qecOverlap"),observed:jst("qecObserved"),available:jst("qecAvailable"),source:val("qecSource"),reference:val("qecReference"),fact:val("qecFact"),otherRace:$("qecAttest").checked},race,Date.now(),cutoff);
 raw.value=append(raw.value,b.line);raw.dispatchEvent(new root.Event("input",{bubbles:true}));
 $("qecFact").value="";$("qecAttest").checked=false;count();
 }catch(e){status.textContent=e.message}});
 hint();count();
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window==="undefined"?globalThis:window);
