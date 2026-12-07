/* Presentation only. Existing gates and controls remain authoritative. */
(function(root){"use strict";const D=root.document;if(!D)return;const $=id=>D.getElementById(id),value=id=>String($(id)?.value??"");
const research=()=>["OP","L","3勝"].includes(value("grade"));
const graded=()=>["G1","G2","G3"].includes(value("grade"));
const operation=()=>root.RSAOperationScopeV1?.check(value("surface"),value("distance"))||{ok:true};
const blocked=()=>!operation().ok||!graded()&&!research()||!["芝","ダート"].includes(value("surface"))||Number(value("fieldSize"))<12||Number(value("fieldSize"))>18;
function visible(el){if(!el)return false;for(let x=el;x&&x.nodeType===1;x=x.parentElement){if(x.hidden||root.getComputedStyle(x).display==="none"||root.getComputedStyle(x).visibility==="hidden")return false;}return true;}
function reveal(el){if(!el)return false;for(let x=el;x&&x.nodeType===1;x=x.parentElement)if(x.hidden||root.getComputedStyle(x).display==="none")return false;const opened=[];for(let x=el;x&&x.nodeType===1;x=x.parentElement)if(x.tagName==="DETAILS"&&!x.open){x.open=true;opened.push(x)}if(!visible(el)){for(const x of opened)x.open=false;return false;}el.scrollIntoView({block:"start",behavior:"auto"});return true;}
function snapshot(){try{return research()?root.RSAHIDBNonGradedReadV1?.getSnapshot():graded()?root.RSAAxis8SnapshotV1?.getSnapshot():null}catch{return null}}
function status(){const t=root.RSAAnalysisTransitionState,s=snapshot(),x=root.RSAAxis8PrimaryState;
 const op=operation();if(!op.ok)return {state:op.pending?"waiting":"excluded",label:op.pending?"距離を確認":"× 対象外",detail:op.reason};
 if(blocked())return {state:"scope",label:!value("grade")?"レース条件を入力":"対象条件を確認",detail:"平地・12〜18頭｜重賞外は研究"};
 if(t?.status==="running")return {state:"waiting",label:"解析中",detail:"過去走・能力・展開を計算"};
 if(t?.status!=="ready")return {state:"waiting",label:"解析待ち",detail:"レース条件とTARGET CSVを確認"};
 if(s&&s.generation===t.generation){const tier=s.tier;if(tier==="C"||s.status==="skip")return {state:"skip",tier:"C",label:"見送り",detail:""};return {state:"ready",tier:["S","A","B"].includes(tier)?tier:"",label:"軸候補",detail:research()||op.researchOnly?"拡張研究｜参考判定":""};}
 if(graded()&&x?.ready&&x.tier==="C"&&$("axis8Result")?.querySelector('[data-tier="C"]'))return {state:"skip",tier:"C",label:"見送り",detail:""};
 const preview=research()?root.RSAHIDBNonGradedReadV1?.getPreview?.():x?.screen;
 if(preview?.state==="skip")return {state:"skip",label:"見送り",detail:"事前判定"};
 if(preview?.state==="candidate")return {state:"pre",label:"軸候補（事前）",detail:preview.axis.name+"｜単勝未照合"};
 const unresolved=["軸候補未確定","上位順位の同点：構造判定保留","軸選定または人気6位境界が同オッズのため保留"];
 const reason=research()?$("hidb40Output")?.textContent:(!x?.ready&&$("axis8Confirm")?.checked?x?.reason:null);
 if(unresolved.includes(reason))return {state:"waiting",label:(research()?"研究｜":"")+"見送り（軸未確定）",detail:reason};
 return {state:"waiting",label:"解析済み・最終判定待ち",detail:"確定馬番・単勝オッズの照合を確認"};
}
function tab(name){const b=$("a8Tab-"+name);if(!b||b.disabled||!visible(b))return false;b.click();const el=$("a8Panel-"+name);return visible(el)&&reveal(el);}
function navigate(key){const msg=$("rsaDiagNotice");let ok=false;try{
 if(key==="edit"){ok=reveal($("raceCondCard"));}
 if(key==="race"){const t=root.RSAAnalysisTransitionState;if(t?.status==="ready")ok=research()?reveal($("hidb40Panel")):graded()?tab("axis"):false;if(!ok)ok=reveal($("raceCondCard"));}
 if(key==="axis"&&operation().ok){ok=research()?reveal($("hidb40Panel")):graded()?tab("axis"):false;}
 if(key==="partners"&&!blocked()&&status().state!=="skip"){ok=graded()?tab("partners"):reveal($("hidb63Partners"));}
 if(key==="formation"&&!blocked()&&status().state!=="skip")ok=research()?reveal($("hidb73Formation")):graded()?tab("formation"):false;
 if(key==="review"&&operation().ok&&status().state!=="skip"){ok=research()?reveal($("hidb41Record")):reveal($("hidb24Receipt"));if(!ok&&graded())ok=tab("axis")&&reveal($("axis8Ledger"));}
 }catch{ok=false}
 if(msg)msg.textContent=ok?"":"現在の条件ではこの詳細を表示できません。レース入力・既存の判定条件をご確認ください。";
 return ok;
}
function refresh(){const panel=$("rsaDiagnosis");if(!panel)return;const s=status();$("rsaDiagStatus").textContent=s.label;$("rsaDiagDetail").textContent=s.detail;panel.dataset.state=s.state;D.documentElement.dataset.rsaScreen=s.state;panel.dataset.tier=s.tier||"";const line=[value("venue"),value("surface")&&value("distance")?value("surface")+value("distance")+"m":"",value("fieldSize")?value("fieldSize")+"頭":"",value("grade")].filter(Boolean).join("｜");$("rsaDiagRace").textContent=value("raceName")||"レース診断";$("rsaDiagMeta").textContent=line||"条件未入力";const a=$("rsaDiagFormation");a.disabled=blocked()||s.state==="skip"||(research()?$("hidb73Formation")?.hidden!==false:$("a8Tab-formation")?.disabled===true);const b=$("rsaDiagPartners");b.disabled=blocked()||s.state==="skip"||s.state==="pre"||(research()&&$("hidb63Partners")?.hidden!==false);const review=panel.querySelector('[data-rsa-diag="review"]');if(review)review.disabled=s.state==="skip";}
let queued=false;function schedule(){if(queued)return;queued=true;root.requestAnimationFrame(()=>{queued=false;refresh()});}
function bind(){const panel=$("rsaDiagnosis");if(!panel)return;panel.addEventListener("click",e=>{const edit=e.target.closest?.("#rsaDiagEdit");if(edit){navigate("edit");return;}const key=e.target.closest?.("[data-rsa-diag]")?.dataset.rsaDiag;if(key)navigate(key);});for(const ev of ["input","change"])D.addEventListener(ev,schedule,true);for(const ev of ["rsa-analysis-start","rsa-analysis-complete","rsa-analysis-error","axis8-comparison-changed","axis8-snapshot-changed","hidb-nongraded-snapshot-changed","pageshow"])root.addEventListener(ev,schedule);refresh();}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(window);