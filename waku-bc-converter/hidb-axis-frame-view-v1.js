/* Read-only axis partner frame analysis UI. */
(function(root){"use strict";const D=root.document;if(!D)return;const $=id=>D.getElementById(id),val=id=>String($(id)?.value??""),put=(host,tag,text,cls)=>{const e=D.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;host.append(e);return e},pct=x=>Number.isFinite(x)?(100*x).toFixed(1)+"%":"—",pt=x=>Number.isFinite(x)?(x>0?"+":"")+(100*x).toFixed(1)+"pt":"—",rank=a=>a[0]===a[1]?String(a[0]):a.join("〜");
let last="",approved=null,quoteContext="";
function snapshot(){const grade=val("grade");if(["G1","G2","G3"].includes(grade)){const s=root.RSAAxis8SnapshotV1?.getSnapshot();if(!s?.numberMappingConfirmed||s.tier==="C")return null;return {generation:s.generation,axis:Number(s.axis.no),name:s.axis.name,roster:s.roster.map(h=>({no:Number(h.no),name:h.name,odds:Number(h.od)}))};}
 if(["OP","L","3勝"].includes(grade)){const s=root.RSAHIDBNonGradedReadV1?.getSnapshot();if(!s||s.status!=="candidate")return null;return {generation:s.generation,axis:s.axis,name:s.horses.find(h=>h.no===s.axis)?.name,roster:s.horses};}return null}
function current(){const s=snapshot(),c=root.RSAHIDBFieldProfileViewV1?.getComparison();if(!s||!c||s.generation!==c.generation||s.roster.length!==c.rows.length||!s.roster.every(h=>c.rows.some(x=>x.no===h.no&&x.name===h.name&&x.odds===h.odds)))return null;return {...s,rows:c.rows,key:JSON.stringify([s.generation,s.axis,s.roster.map(h=>[h.no,h.name,h.odds]),c.meta])}}
function invalidate(){approved=null;if($("hidbFrameConfirm"))$("hidbFrameConfirm").checked=false;}
function render(){const host=$("hidbFrameRows");if(!host)return;const s=current(),status=$("hidbFrameStatus");$("hidbFrameInput").hidden=!s;if(!s){last="";invalidate();host.replaceChildren();status.textContent="軸馬確定・全頭単勝照合後に表示（見送りレースは対象外）";return}
 if(quoteContext&&quoteContext!==s.key){$("hidbFrameOdds").value="";$("hidbFramePair").value="";invalidate();}quoteContext=s.key;
 const frame=val("hidbFrameOdds"),pair=val("hidbFramePair"),k=JSON.stringify([s.key,frame,pair]);if(approved!==k)invalidate();
 status.textContent="軸："+s.axis+"番 "+s.name+"｜"+root.RSAHIDBAxisFrameReviewV1.frames(s.rows.length)[s.axis-1]+"枠";
 if(!approved){last="";host.replaceChildren();put(host,"p","全枠連オッズを入力し、枠番・オッズを照合してください。");return}
 if(last===k)return;last=k;host.replaceChildren();const x=root.RSAHIDBAxisFrameReviewV1.analyze({axis:s.axis,rows:s.rows,frameRaw:frame,pairRaw:pair});if(!x.ready){put(host,"p",x.reason);return}
 put(host,"small","過去3,435R：3〜8人気の1頭以上3着内93.2%。軸1人気・確定オッズでの集計。個別馬や今回の確率ではない。自動選定・除外なし。");
 for(const [band,label] of [["focus","3〜8人気｜重点精査"],["boundary","人気境界・同オッズ｜保留"],["other","その他の相手馬"]]){const rows=x.rows.filter(h=>h.band===band);if(!rows.length)continue;const group=put(host,"details");group.open=band==="focus";put(group,"summary",label+"｜"+rows.length+"頭");for(const h of rows){const d=put(group,"details",null,"hidbFieldHorse");put(d,"summary",h.no+"番 "+h.name+"｜"+rank(h.pop)+"人気・"+h.label+"｜軸枠 "+rank(h.relative)+"位");const g=put(d,"div",null,"hidbFieldMetrics");for(const [l,v] of [["M3好走率",pct(h.m3Top3)],["市場3着内",pct(h.marketTop3)],["確率乖離",pt(h.gap)],["枠連",h.frameOdds.toFixed(1)+"倍"],["軸枠内支持比",pct(h.frameSupport)],["馬連",h.pairOdds===null?"未入力":h.pairOdds.toFixed(1)+"倍"]]){const e=put(g,"span",l);put(e,"b",v)}if(h.pairOdds!==null){put(d,"p",h.priceNote);put(d,"p","損益分岐的中率 "+pct(h.breakEven)+"｜単勝PL参考同時連対率 "+pct(h.marketPairPL));put(d,"small","参考PL×馬連オッズ "+(h.priceRatio*100).toFixed(1)+"%（独立期待値ではない）");}else put(d,"small","馬連オッズ未入力：配当判断不可");for(const reason of h.reasons)put(d,"p","・"+reason);const btn=put(d,"button","この馬のHIDBカルテ");btn.type="button";btn.dataset.hidbField=String(h.no);}}
}
function bind(){if(!$("hidbFramePanel"))return;
 $("hidbFrameConfirm").addEventListener("change",()=>{const s=current();approved=$("hidbFrameConfirm").checked&&s?JSON.stringify([s.key,val("hidbFrameOdds"),val("hidbFramePair")]):null;last="";render()});
 for(const ev of ["input","change","keyup","focusout"])D.addEventListener(ev,e=>{if(["hidbFrameOdds","hidbFramePair","oddsPaste"].includes(e.target?.id)){if(["input","change"].includes(ev)||approved){const s=current();if(!s||approved!==JSON.stringify([s.key,val("hidbFrameOdds"),val("hidbFramePair")]))invalidate();render()}}},true);
 D.addEventListener("click",e=>{if(e.target?.closest?.("[data-hidb-frame-jump]")){$("mpuSetup")&&($("mpuSetup").open=true);$("hidbFramePanel").open=true;render();$("hidbFramePanel").scrollIntoView({block:"start"})}},true);
 for(const ev of ["axis8-snapshot-changed","hidb-nongraded-snapshot-changed","rsa-analysis-start","rsa-analysis-complete","hidb-field-comparison-ready","pageshow"])root.addEventListener(ev,render);
 $("hidbFramePanel").addEventListener("toggle",render);render();
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window!=="undefined"?window:globalThis);
