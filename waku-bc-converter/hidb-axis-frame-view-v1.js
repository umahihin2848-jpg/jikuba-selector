/* Read-only axis partner frame analysis UI. */
(function(root){"use strict";
/* Historical pair-popularity cap, reference only; no prediction or purchase-state writes. */
function pairPopularityCap(axis,rows){
 const limits=[9,9,8,7,7], hold={status:"hold",limit:null,axisRank:null,classify:()=>"hold"};
 if(!Array.isArray(rows)||rows.length<12||rows.length>18||!Number.isInteger(axis)||!rows.every(r=>Number.isInteger(r.no)&&r.no>=1&&r.no<=rows.length&&Number.isFinite(r.odds)&&r.odds>=1)||new Set(rows.map(r=>r.no)).size!==rows.length)return hold;
 const ranks=new Map(rows.map(r=>[r.no,[1+rows.filter(x=>x.odds<r.odds).length,rows.filter(x=>x.odds<=r.odds).length]])),ar=ranks.get(axis);
 if(!ar)return hold;
 if(ar[0]>5)return {status:"axis-out",limit:null,axisRank:ar,classify:no=>no===axis||!ranks.has(no)?"hold":"outside"};
 if(ar[1]>5||limits[ar[0]-1]!==limits[ar[1]-1])return {...hold,axisRank:ar};
 const limit=limits[ar[0]-1];
 return {status:"ready",limit,axisRank:ar,classify:no=>{const r=ranks.get(no);return no===axis||!r?"hold":r[1]<=limit?"within":r[0]>limit?"outside":"hold"}};
}
root.RSAPairPopularityCapShadowV1=Object.freeze({evaluate:pairPopularityCap});
const D=root.document;if(!D)return;const $=id=>D.getElementById(id),val=id=>String($(id)?.value??""),put=(host,tag,text,cls)=>{const e=D.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;host.append(e);return e},pct=x=>Number.isFinite(x)?(100*x).toFixed(1)+"%":"—",pt=x=>Number.isFinite(x)?(x>0?"+":"")+(100*x).toFixed(1)+"pt":"—",rank=a=>!a?"—":a[0]===a[1]?String(a[0]):a.join("〜");
let last="",approved=null,quoteContext="";
function snapshot(){const grade=val("grade");if(["G1","G2","G3"].includes(grade)){const s=root.RSAAxis8SnapshotV1?.getSnapshot();if(!s?.numberMappingConfirmed||s.tier==="C")return null;return {generation:s.generation,axis:Number(s.axis.no),name:s.axis.name,roster:s.roster.map(h=>({no:Number(h.no),name:h.name,odds:Number(h.od)}))};}
 if(["OP","L","3勝"].includes(grade)){const s=root.RSAHIDBNonGradedReadV1?.getSnapshot();if(!s||!["candidate","skip"].includes(s.status))return null;return {generation:s.generation,axis:s.axis,name:s.horses.find(h=>h.no===s.axis)?.name,roster:s.horses,research:true,skip:s.status==="skip"};}return null}
function current(){const s=snapshot(),c=root.RSAHIDBFieldProfileViewV1?.getComparison();if(!s||!c||s.generation!==c.generation||s.roster.length!==c.rows.length||!s.roster.every(h=>c.rows.some(x=>x.no===h.no&&x.name===h.name&&x.odds===h.odds)))return null;return {...s,rows:c.rows,key:JSON.stringify([s.generation,s.axis,s.roster.map(h=>[h.no,h.name,h.odds]),c.meta])}}
function mode(){return val("hidbFrameMode")==="axis"?"axis":"full";}
function quoteKey(s){return JSON.stringify([s.key,mode(),val("hidbFrameOdds"),val("hidbFramePair")]);}
function invalidate(){approved=null;if($("hidbFrameConfirm"))$("hidbFrameConfirm").checked=false;}
function render(){const host=$("hidbFrameRows");if(!host)return;const s=current(),status=$("hidbFrameStatus");$("hidbFrameInput").hidden=!s;if(!s){last="";invalidate();host.replaceChildren();const x=root.RSAAxis8PrimaryState,t=root.RSAAnalysisTransitionState,skip=["G1","G2","G3"].includes(val("grade"))&&t?.status==="ready"&&x?.ready&&x.tier==="C"&&$("axis8Result")?.querySelector('[data-tier="C"]');status.textContent=skip?"見送り｜条件を満たす軸馬なし":"軸馬・全頭単勝照合・M3比較の確定待ち（重賞Cは対象外、重賞外Cは参考分析可）";return}
 if(quoteContext&&quoteContext!==s.key){$("hidbFrameOdds").value="";$("hidbFramePair").value="";invalidate();}quoteContext=s.key;
 const frame=val("hidbFrameOdds"),pair=val("hidbFramePair"),k=quoteKey(s),view=root.RSAHIDBFieldProfileViewV1,displayKey=JSON.stringify([k,view?.revision()]);if(approved!==k)invalidate();
 const fs=root.RSAHIDBAxisFrameReviewV1.frames(s.rows.length),af=fs[s.axis-1],needed=fs.filter(f=>f===af).length>1?8:7;const cap=pairPopularityCap(s.axis,s.rows),capLabel=cap.status==="ready"?rank(cap.axisRank)+"人気 → 相手"+cap.limit+"人気まで":cap.status==="axis-out"?rank(cap.axisRank)+"人気：軸上限外":"人気同順位・情報不足：上限保留";status.textContent=(s.skip?"見送り（参考軸）｜":"軸：")+s.axis+"番 "+s.name+"｜"+af+"枠｜馬連人気上限（参考）："+capLabel;$("hidbFrameHint").textContent=mode()==="axis"?"軸 "+af+"枠を含む"+needed+"通りだけ入力（全体人気は算出しません）":"全"+(28+Math.min(s.rows.length-8,8))+"通りを入力（全体人気も表示）";
 if(!approved){const previewKey=JSON.stringify(["preview",s.key,view?.revision(),s.skip]);if(last===previewKey)return;last=previewKey;host.replaceChildren();if(s.research)put(host,"p",s.skip?"重賞外・C見送り｜参考軸の相手分析のみ":"重賞外・参考軸の相手分析");put(host,"p","馬連人気上限："+capLabel);put(host,"small","単勝照合済みの暫定一覧。枠連オッズを入力・照合すると詳細分析を表示します。");for(const [kind,label] of [["within","上限内の相手候補"],["hold","人気境界・保留"],["outside","上限外・参考馬"]]){const candidates=s.rows.filter(h=>h.no!==s.axis&&cap.classify(h.no)===kind).sort((a,b)=>a.odds-b.odds||a.no-b.no);if(!candidates.length)continue;const g=put(host,"details");g.open=kind!=="outside";put(g,"summary",label+"｜"+candidates.length+"頭");for(const h of candidates){const e=put(g,"div",null,"hidbFieldHorse");const pop=[1+s.rows.filter(r=>r.odds<h.odds).length,s.rows.filter(r=>r.odds<=h.odds).length];put(e,"b",h.no+"番 "+h.name+"｜"+rank(pop)+"人気");put(e,"small","Ability "+(h.abilityRank??"—")+"位｜M3 "+h.m3Rank+"位｜M3 3着内 "+pct(h.m3Top3)+"｜市場差 "+pt(h.gap));const b=put(e,"button","馬個体カルテ");b.type="button";b.dataset.hidbField=String(h.no);}}return}
 if(last===displayKey)return;last=displayKey;
 const openRows=new Set([...host.querySelectorAll("[data-partner-no][open]")].map(d=>d.dataset.partnerNo)),openProfiles=new Set([...host.querySelectorAll("[data-partner-profile][open]")].map(d=>d.dataset.partnerProfile)),groups=new Map([...host.querySelectorAll("[data-partner-band]")].map(d=>[d.dataset.partnerBand,d.open]));
 host.replaceChildren();const x=root.RSAHIDBAxisFrameReviewV1.analyze({axis:s.axis,rows:s.rows,frameRaw:frame,pairRaw:pair,mode:mode()});if(!x.ready){put(host,"p",x.reason);return}
 if(s.research)put(host,"p",s.skip?"重賞外・C見送り｜参考軸の相手分析のみ":"重賞外・参考軸の相手分析");
 put(host,"p","馬連人気上限（研究用）："+capLabel+"｜上限内 "+x.rows.filter(h=>cap.classify(h.no)==="within").length+"頭");
 put(host,"small","軸1〜5人気、相手上限9・9・8・7・7人気。過去5年の出現頻度による仮説。上限外も参考表示。正式候補・軸・ワイド・購入判定は変更しません。");
 put(host,"small","3〜8人気の重点精査は既存の3着内参考指標であり、馬連の的中率ではありません。");
 const tone=v=>!Number.isFinite(v)?"hidbNoData":v>0?"hidbFieldGapPlus":v<0?"hidbFieldGapMinus":"";
 const cell=(g,label,value,cls)=>{const e=put(g,"span");put(e,"small",label);put(e,"b",value,cls);return e};
 for(const [band,label] of [["cap-focus","馬連上限内｜3〜8人気・重点精査"],["cap-other","馬連上限内｜その他"],["cap-hold","人気境界・上限保留"],["cap-out","馬連上限外｜参考馬"]]){
 const rows=x.rows.filter(h=>{const c=cap.classify(h.no);return band==="cap-focus"?c==="within"&&h.band==="focus":band==="cap-other"?c==="within"&&h.band!=="focus":band==="cap-hold"?c==="hold":c==="outside"});if(!rows.length)continue;const group=put(host,"details");group.dataset.partnerBand=band;group.open=groups.has(band)?groups.get(band):band!=="cap-out";put(group,"summary",label+"｜"+rows.length+"頭");
 for(const h of rows){const d=put(group,"details",null,"hidbFieldHorse hidbPartnerCard");d.dataset.partnerNo=String(h.no);d.open=openRows.has(String(h.no));
 const head=put(d,"summary"),title=put(head,"div",null,"hidbPartnerTitle");put(title,"b",h.no+"番 "+h.name);put(title,"span",h.label,h.label==="重点分析"?"hidbFieldGapPlus":h.label==="配当注意"?"hidbIdentityWarn":"");
 put(head,"small",rank(h.pop)+"人気｜軸枠 "+rank(h.relative)+"位"+(h.global?"・全体 "+rank(h.global)+"位":""));
 const g=put(head,"div",null,"hidbPartnerQuick");cell(g,"M3",pct(h.m3Top3));cell(g,"今回の差",pt(h.gap),tone(h.gap));cell(g,"馬連",h.pairOdds===null?"未入力":h.pairOdds.toFixed(1)+"倍");
 const ps=view?.getProfileSummary(h.no,h.name,s.generation),ok=ps&&["csv","manual","name"].includes(ps.status);
 const sub=put(head,"div",null,"hidbPartnerPast");if(ok){put(sub,"span","過去期待差 ");put(sub,"b",pt(ps.residual),tone(ps.residual));put(sub,"span","（"+ps.marketN+"走）｜距離 "+(ps.distance.starts?ps.distance.top3+"/"+ps.distance.starts+"走":"履歴なし")+(ps.status==="name"?"・未照合":""));}else put(sub,"small","カルテ："+(ps?.status==="mismatch"||ps?.status==="conflict"?"ID不一致・保留":ps?.status==="ambiguous"?"同名馬・照合必要":"未読込・履歴なし"));
 put(d,"small","Ability "+(h.abilityRank??"—")+"位｜M3 "+h.m3Rank+"位｜単勝 "+h.odds.toFixed(1)+"倍");
 const detail=put(d,"div",null,"hidbFieldMetrics");for(const [l,v] of [["市場3着内",pct(h.marketTop3)],["枠連",h.frameOdds.toFixed(1)+"倍"],["軸枠内支持比",pct(h.frameSupport)]])cell(detail,l,v);
 if(h.pairOdds!==null){put(d,"p",h.priceNote);put(d,"p","損益分岐的中率 "+pct(h.breakEven)+"｜単勝PL参考同時連対率 "+pct(h.marketPairPL));put(d,"small","参考PL×馬連オッズ "+(h.priceRatio*100).toFixed(1)+"%（独立期待値ではない）");}else put(d,"small","馬連オッズ未入力：配当判断不可");
 const why=put(d,"details",null,"hidbProfileFold");put(why,"summary","評価の理由");for(const reason of h.reasons)put(why,"p","・"+reason);
 const fold=put(d,"details",null,"hidbProfileFold");fold.dataset.partnerProfile=String(h.no);fold.open=openProfiles.has(String(h.no));put(fold,"summary","馬個体カルテ（この画面で表示）");const target=put(fold,"div");
 const mount=()=>{if(fold.open&&!target.hasChildNodes()){if(!view?.mountProfile(target,h.no,h.name,s.generation))put(target,"small","再解析してください");}};fold.addEventListener("toggle",mount);if(fold.open)mount();
 const btn=put(d,"button","カルテDB設定・全頭比較へ");btn.type="button";btn.dataset.hidbField=String(h.no);
 }}

}
function bind(){if(!$("hidbFramePanel"))return;
 $("hidbFrameConfirm").addEventListener("change",()=>{const s=current();approved=$("hidbFrameConfirm").checked&&s?quoteKey(s):null;last="";render()});
 for(const ev of ["input","change","keyup","focusout"])D.addEventListener(ev,e=>{if(["hidbFrameMode","hidbFrameOdds","hidbFramePair","oddsPaste"].includes(e.target?.id)){if(["input","change"].includes(ev)||approved){if(e.target?.id==="hidbFrameMode"&&ev==="change"){$("hidbFrameOdds").value="";invalidate();}const s=current();if(!s||approved!==quoteKey(s))invalidate();render()}}},true);
 D.addEventListener("click",e=>{if(e.target?.closest?.("[data-hidb-frame-jump]")){$("mpuSetup")&&($("mpuSetup").open=true);$("hidbFramePanel").open=true;render();$("hidbFramePanel").scrollIntoView({block:"start"})}},true);
 for(const ev of ["axis8-snapshot-changed","hidb-nongraded-snapshot-changed","rsa-analysis-start","rsa-analysis-complete","hidb-field-comparison-ready","hidb-profile-view-changed","pageshow"])root.addEventListener(ev,render);
 root.addEventListener("axis8-comparison-changed",()=>root.requestAnimationFrame(render));
 $("hidbFramePanel").addEventListener("toggle",render);render();
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window!=="undefined"?window:globalThis);
