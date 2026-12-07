/* HIDB Phase 40: independent retrospective/prospective research display only.
 * Core copied from pinned axis8-primary-v1.js with scope/model/version changes only.
 * No writes, no production snapshot, no purchase or budget connections. */
(function(root){"use strict";
const C=(()=>{
 const V="hidb-axis8-v1-nongraded-research-20261130";
 const grades=["3勝","G1","G2","G3","L","OP"];
 // Exact affine-logit representation recovered from the saved 2026 walk-forward
 // odds_cal predictions (trained on years <2026); maximum logit error <4e-14.
 const coeff=[
 [-0.46570457852944824,-0.30366092626726093,-0.4676590079722154,-0.4287509713976949,-0.4936064994005354,-0.5247281922535826,0.9599073958857633,0.020636892846395374],
 [-0.8381550006352151,-0.6915710443976434,-0.7652505288537059,-0.7146780394139741,-0.7195725631303089,-0.7784591941445397,0.8872235277727947,0.03668494681396805],
 [-0.8296275943034034,-0.6813815042724765,-0.7871952419328174,-0.7620975750039273,-0.77474678110233,-0.8511399974402233,0.7079564584196831,0.03212973303637613]];
 const n=x=>x==null||String(x).trim()===""?NaN:Number(x), norm=x=>String(x??"").normalize("NFKC").trim(), sum=a=>a.reduce((s,x)=>s+x,0);
 const bad=(reason,status="hold")=>({ready:false,status,reason,version:V});
 function parseOdds(raw,rows){
  const map=new Map();
  for(const line of norm(raw).split(/\r?\n/)){if(!line.trim())continue;const m=line.trim().match(/^(\d+)[,\s]+(\d+(?:\.\d+)?)$/);if(!m)return null;const no=String(+m[1]),o=+m[2];if(map.has(no)||!Number.isFinite(o)||o<1)return null;map.set(no,o);}
  if(map.size!==rows.length||rows.some(r=>!map.has(r.no)))return null;
  return rows.map(r=>({...r,od:map.get(r.no)})).sort((a,b)=>a.od-b.od||+a.no-+b.no).map((r,i)=>({...r,pop:i+1}));
 }
 function pl(rows){
  const N=rows.length, w=rows.map(h=>1/h.od),p=w.map(x=>x/sum(w));
  const two=Array(N).fill(0),three=Array(N).fill(0),q=Array.from({length:N},()=>Array(N).fill(0)),wide=Array.from({length:N},()=>Array(N).fill(0));
  for(let i=0;i<N;i++)for(let j=0;j<N;j++)if(i!==j){
    const v=p[i]*p[j]/(1-p[i]);two[i]+=v;two[j]+=v;q[i][j]+=v;q[j][i]+=v;
    for(let k=0;k<N;k++)if(k!==i&&k!==j){const z=v*p[k]/(1-p[i]-p[j]);for(const u of [i,j,k])three[u]+=z;for(const [a,b] of [[i,j],[i,k],[j,k]]){wide[a][b]+=z;wide[b][a]+=z;}}
  }
  if(Math.abs(sum(p)-1)>1e-8||Math.abs(sum(two)-2)>1e-8||Math.abs(sum(three)-3)>1e-8)return null;
  return {p,two,three,q,wide};
 }
 function cal(raw,g,N,k){const b=coeff[k],x=Math.max(1e-6,Math.min(1-1e-6,raw));return 1/(1+Math.exp(-(b[grades.indexOf(g)]+b[6]*Math.log(x/(1-x))+b[7]*N)));}
 function rank(p){return p>=.7?"S":p>=.6?"A":p>=.5?"B":"C";}
 function gradedScope(grade,surface,name){return ["L","OP","3勝"].includes(grade)&&["芝","ダ","ダート"].includes(surface)&&!/障害|ジャンプ|J[・.\s-]*G(?:[123]|I{1,3})/i.test(norm(name));}
 function preliminary({grade,field,surface,name,ability,finish}){
  if(!gradedScope(grade,surface,name)||!Number.isInteger(field)||field<12||field>18)return bad("対象外：JRA平地OP・L・3勝・12〜18頭のみ","out");
  if(!ability?.ready||!finish?.ready||!Array.isArray(ability.rows)||!Array.isArray(finish.rows))return bad("Ability・M3の計算待ち");
  if(ability.activeModel!=="v1")return bad("Ability v1の計算待ち");
  const tied=ability.leaderAmbiguous||finish.m3Top3BoundaryAmbiguous||ability.rows.some(h=>n(h.abilityTieStart)<=3&&n(h.abilityTieEnd)>n(h.abilityTieStart));
  const map=new Map(finish.rows.map(h=>[String(+h.no),h])),rows=ability.rows.map(h=>{const no=String(+h.no),f=map.get(no);return {no,name:norm(h.name),ar:n(h.abilityRank),mr:n(f?.finishRank),matched:!!f&&norm(f.name)===norm(h.name)};});
  if(rows.length!==field||map.size!==field||finish.rows.length!==field||new Set(rows.map(h=>h.no)).size!==field||rows.some(h=>!h.matched||!h.name||!Number.isInteger(+h.no)||+h.no<1||+h.no>18||!Number.isInteger(h.ar)||!Number.isInteger(h.mr)||h.ar<1||h.mr<1||h.ar>field||h.mr>field))return bad("全頭の馬番・馬名・順位の照合待ち");
  const uniqueTop=["ar","mr"].every(k=>[1,2,3].every(i=>rows.filter(h=>h[k]===i).length===1));
  if(rows.some(h=>+h.no>field)||new Set(rows.map(h=>h.name)).size!==field)return bad("全頭の確定馬番・馬名が不一致");
  if(tied||!uniqueTop)return {ready:true,structure:null,candidates:[],rows,reason:"上位順位の同点：構造判定保留"};
  const candidates=rows.filter(h=>h.ar<=3&&h.mr<=3).sort((a,b)=>a.ar-b.ar),structure=candidates.length?candidates.map(h=>"A"+h.ar).join("+"):"none";
  return {ready:true,structure,candidates,rows};
 }
 function compute(input){
  const {grade,field,odds}=input,pre=preliminary(input);
  if(!pre.ready)return pre;
  if(pre.structure===null)return bad(pre.reason);
  const {rows,candidates,structure}=pre;
  const market=parseOdds(odds,rows);if(!market)return {...bad("全頭の単勝オッズを馬番と照合してください"),structure};
  const list=candidates.length?market.filter(h=>candidates.some(c=>c.no===h.no)):market.filter(h=>h.ar===1);
  const axis=list[0];if(!axis)return bad("軸候補未確定");
  if((list.length>1&&list[0].od===list[1].od)||market.some(h=>h.no!==axis.no&&h.od===axis.od&&Math.min(h.pop,axis.pop)<=6&&Math.max(h.pop,axis.pop)>6))return {...bad("軸選定または人気6位境界が同オッズのため保留"),structure};
  const P=pl(market);if(!P)return bad("市場確率の整合性エラー");
  const i=market.findIndex(h=>h.no===axis.no),raw=[P.p[i],P.two[i],P.three[i]],c=raw.map((p,k)=>cal(p,grade,field,k));
  // Independent calibrated focal marginals are not claimed to be full-field coherent.
  // The gate uses the exact Phase 5 top3 model, never projected/recalibrated again.
  if(!(c[0]<=c[1]&&c[1]<=c[2]))return bad("較正後の勝率・連対率・3着内率が逆転：保留");
  const others=market.filter(h=>h.no!==axis.no).map(h=>{const j=market.indexOf(h);return {...h,w:P.wide[i][j]/P.three[i],q:P.q[i][j]/P.two[i]};});
  if(Math.abs(sum(others.map(h=>h.w))-2)>1e-8||Math.abs(sum(others.map(h=>h.q))-1)>1e-8)return bad("条件付き確率の整合性エラー");
  const tier=axis.pop>6?"C":rank(c[2]);
  return {ready:true,version:V,structure,axis,tier,status:tier==="C"?"skip":"candidate",reason:axis.pop>6?"軸が7番人気以下":c[2]<.5?"較正3着内確率50%未満":"レース選別条件クリア",calibrated:c,raw,rows:market,others};
 }

return Object.freeze({V,gradedScope,preliminary,compute});
})();
root.RSAHIDBNonGradedV1=C;
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),val=id=>String($(id)?.value??"");
const fields=["raceDate","venue","raceName","grade","surface","distance","fieldSize","going"];
const key=()=>JSON.stringify(fields.map(val));
let start=0,gen=0,runKey="",file=null,confirmed=false,odds="",confirmedSignature="",invalid=true;
function scope(){if(root.RSAOperationScopeV1?.check(val("surface"),val("distance"))?.ok===false)return false;const n=Number(val("fieldSize"));return C.gradedScope(val("grade"),val("surface"),val("raceName"))&&Number.isInteger(n)&&n>=12&&n<=18;}
function clear(){confirmed=false;odds="";confirmedSignature="";if($("hidb40Confirm"))$("hidb40Confirm").checked=false;}
function get(){
 const t=root.RSAAnalysisTransitionState,m=root.MobileAnalysisCoreState,a=root.M3PureAbilityState,f=root.Finish600State;
 if(!scope()||invalid||!start||t?.status!=="ready"||t.generation!==gen||runKey!==key()||file!==$("csvFile")?.files?.[0]||!m?.ready||m.generation!==gen||f?.generation!==gen||!a?.ready||!f?.ready||!(Number(a.at)>=start)||!(Number(f.at)>=start)||(a.generation!=null&&a.generation!==gen))return {ready:false,reason:"CSV・レース条件を確認して今回の解析を実行"};
 const k=m.meta||{}, expected={date:val("raceDate"),venue:val("venue"),raceName:val("raceName"),grade:val("grade"),surface:val("surface"),distance:Number(val("distance")),fieldSize:Number(val("fieldSize")),going:val("going")};
 if(Object.entries(expected).some(([x,y])=>String(k[x])!==String(y)))return {ready:false,reason:"レース条件が不一致：再解析してください"};
 if(!["札幌","函館","福島","新潟","東京","中山","中京","京都","阪神","小倉"].includes(expected.venue)||!file)return {ready:false,reason:"JRA競馬場とCSVを確認"};
 const input={grade:expected.grade,field:expected.fieldSize,surface:expected.surface,name:expected.raceName,ability:a,finish:f,odds:val("oddsPaste")};
 const pre=C.preliminary(input);if(!pre.ready)return pre;
 return {ready:true,pre,input};
}
function signature(p){return JSON.stringify([p.pre.rows,p.input.ability.rows.map(h=>[h.no,h.logit]),p.input.finish.rows.map(h=>[h.no,h.score])]);}
function render(){
 try{renderBody();}finally{if(typeof root.dispatchEvent==="function"&&typeof root.CustomEvent==="function")root.dispatchEvent(new root.CustomEvent("hidb-nongraded-snapshot-changed"));}
}
// Research-only extension: same frozen partner policy, independent non-graded axis.
function paintFrozenPartners(x){
 const host=$("hidb63Partners");if(!host)return;host.replaceChildren();host.hidden=!x?.ready;if(host.hidden)return;
 const add=(parent,tag,text,cls)=>{const node=D.createElement(tag);node.textContent=text;if(cls)node.className=cls;parent.append(node);return node;};
 add(host,"h3","相手馬診断｜拡張研究");
 if(x.status==="skip"){add(host,"p","見送り");return;}
 let result=null;try{result=root.RSAFrozenPartner60V1?.predict({eligible:true,axis_no:+x.axis.no,axis_cal:x.calibrated[2],horses:x.rows.map(h=>({no:+h.no,odds:h.od}))});}catch{}
 if(result?.status!=="evaluated"){add(host,"p","判定保留：確率計算を確認してください。");return;}
 for(const [label,list] of [["馬連",result.policies.q.gate_adaptive_mean1],["ワイド",result.policies.w.gate_fixed2]]){
  const section=add(host,"section","","a63ticket");add(section,"strong",label+"｜"+(list.length?"最終候補 "+list.length+"頭":"見送り"));
  for(const p of list){const horse=x.rows.find(h=>+h.no===p.opp);const row=add(section,"div","","a63line");add(row,"b",p.opp+"番 "+(horse?.name||""));add(row,"small","共同好走推定 "+(100*p.joint_p).toFixed(1)+"%");}
 }
 add(host,"small","重賞と同じ絞り込み基準を参考適用。重賞外の精度・収益性は同等と実証されていません。下の枠連・全相手分析は旧方式の参考資料です。");
}
let stage="1",currentForm=null;
function drawFormation(){
 const host=$("hidb73FormationBody");if(!host)return;
 const m=currentForm,api=root.RSAAxis8Core;
 if(!m?.ready||!api){host.textContent=m?.reason||"今回の軸馬確定待ち";return;}
 if(stage!=="1"&&!m.corners?.ready){host.textContent=m.corners?.reason||"3・4角の予測待ち";return;}
 const plot=stage==="1"?api.verticalFormation(m):api.lateFormation(m,stage);
 host.innerHTML=plot.svg;
 if(plot.unknown.length){const p=D.createElement("p");p.textContent="位置取り不明："+plot.unknown.map(h=>h.no+"番 "+h.name).join("、");host.append(p);}
}
function paintFormation(x){
 const host=$("hidb73Formation");if(!host)return;host.hidden=!x?.ready||x.status==="skip";currentForm=null;
 if(host.hidden){drawFormation();return;}
 const api=root.RSAAxis8Core;
 if(api){currentForm=api.formation(x,[],root.ValidatedQueueState,root.PositionRiskState,root.MobileAnalysisCoreState,root.RSAAnalysisTransitionState,start);
 if(currentForm.ready)currentForm={...currentForm,corners:api.cornerProjection(currentForm,root.RaceCorner34V1,{venue:val("venue"),surface:val("surface"),distance:Number(val("distance"))})};}
 drawFormation();
}
function paintAxis(x){
 const host=$("hidb73Axis");if(!host)return;host.replaceChildren();host.hidden=!x?.ready;if(host.hidden)return;
 const add=(p,t,v,c)=>{const e=D.createElement(t);e.textContent=v;if(c)e.className=c;p.append(e);return e;};
 if(x.status==="skip"){add(host,"h3","見送り");return;}
 add(host,"strong",x.tier+" ランク","a73rank");add(host,"h3",x.axis.no+"番 "+x.axis.name,"a73horse");add(host,"small",x.axis.pop+"番人気");
 const facts=add(host,"div","","a73facts");
 ["勝率","連対率","3着内率"].forEach((name,i)=>{const item=add(facts,"div","");add(item,"small",name);add(item,"b",(100*x.calibrated[i]).toFixed(1)+"%");});
 add(host,"small","重賞外｜Ability v1 × M3。較正参考値。");
}
function renderBody(){
 paintFrozenPartners(null);paintAxis(null);paintFormation(null);
 const panel=$("hidb40Panel");if(!panel)return;panel.hidden=!scope();if(panel.hidden)return;
 const out=$("hidb40Output"),list=$("hidb40Rows"),confirm=$("hidb40Confirm"),p=get();
 confirm.disabled=!p.ready||p.pre?.structure===null;if(out.dataset)out.dataset.tier="";list.replaceChildren();
 if(!p.ready){clear();out.textContent=p.reason;return;}
 const pre=p.pre;
 for(const h of pre.rows.slice().sort((a,b)=>a.ar-b.ar)){const tr=D.createElement("tr");for(const v of [h.no,h.name,h.ar,h.mr]){const td=D.createElement("td");td.textContent=String(v);tr.append(td);}list.append(tr);}
 if(pre.structure===null){clear();out.textContent="見送り（事前）";return;}
 if(confirmed&&(odds!==val("oddsPaste")||confirmedSignature!==signature(p)))clear();
 const screen=root.RSAPreOddsScreenV1?.evaluate(pre);
 const x=confirmed&&odds.trim()?C.compute(p.input):null;
 if(!x?.ready){
  if(screen?.state==="skip"){out.textContent="見送り（事前）";return;}
  if(screen?.state==="candidate"){const h=screen.axis;out.textContent="軸候補（事前）｜"+h.name+"｜Ability "+h.ar+"位／M3 "+h.mr+"位｜単勝未照合";return;}
  out.textContent=x?.reason||"馬番・馬名・全頭オッズを確認してください。";return;
 }
 paintFrozenPartners(x);paintAxis(x);paintFormation(x);
 if(out.dataset)out.dataset.tier=x.tier;out.textContent=x.status==="skip"?"見送り":"研究判定 "+x.tier+"｜馬番照合済み";
}
// Fresh read only; no production state or storage writes.
root.RSAHIDBNonGradedReadV1=Object.freeze({getPreview(){const p=get();return p.ready?root.RSAPreOddsScreenV1?.evaluate(p.pre)||null:null;},getSnapshot(){
 const p=get();if(!p.ready||!confirmed||odds!==val("oddsPaste")||!$("hidb40Confirm")?.checked||confirmedSignature!==signature(p))return null;
 const x=C.compute(p.input);if(!x.ready)return null;
 const m=root.MobileAnalysisCoreState.meta,a=p.input.ability,f=p.input.finish;
 const horses=x.rows.map(h=>{const ar=a.rows.find(v=>String(v.no)===h.no),fr=f.rows.find(v=>String(v.no)===h.no);return {no:Number(h.no),name:h.name,v1_rank:h.ar,m3_rank:h.mr,odds:h.od,v1_score:ar?.logit,m3_score:fr?.score};}).sort((a,b)=>a.no-b.no);
 return JSON.parse(JSON.stringify({version:C.V,generation:gen,race:{date:m.date,venue:m.venue,name:m.raceName,grade:m.grade,surface:m.surface,distance:m.distance,field_size:m.fieldSize},going:m.going,status:x.status,tier:x.tier,axis:Number(x.axis.no),structure:x.structure,calibrated:x.calibrated,horses}));
}});
function invalidate(){stage="1";invalid=true;clear();render();}
function bind(){
 for(const k of ["1","3","4"])$("hidb73Stage"+k)?.addEventListener("click",()=>{stage=k;for(const v of ["1","3","4"])$("hidb73Stage"+v)?.setAttribute?.("aria-pressed",String(v===k));drawFormation();});
 $("hidb40Confirm")?.addEventListener("change",()=>{const p=get();confirmed=!!$("hidb40Confirm").checked&&p.ready&&p.pre.structure!==null;odds=val("oddsPaste");confirmedSignature=confirmed?signature(p):"";render();});
 for(const ev of ["input","change","keyup","focusout"])D.addEventListener(ev,e=>{if(["input","change"].includes(ev)&&(fields.includes(e.target?.id)||e.target?.id==="csvFile"))invalidate();else if(e.target?.id==="oddsPaste"&&(["input","change"].includes(ev)||(confirmed&&odds!==val("oddsPaste")))){clear();render();}},true);
 D.addEventListener("click",e=>{if(["parseCsvBtn"].includes(e.target?.id))invalidate();if(["applyOddsBtn","clearOddsBtn"].includes(e.target?.id)){clear();render();}},true);
 root.addEventListener("rsa-analysis-start",()=>{const t=root.RSAAnalysisTransitionState;stage="1";start=Number(t?.startedWall)||0;gen=t?.generation;runKey=key();file=$("csvFile")?.files?.[0];invalid=false;clear();render();});
 for(const ev of ["rsa-analysis-complete","finish600-ready","m3-pure-ability-ready","validated-queue-ready","pageshow"])root.addEventListener(ev,render);
 render();
}
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window!=="undefined"?window:globalThis);
