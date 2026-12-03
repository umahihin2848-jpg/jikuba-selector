/* All-horse independent comparison and local read-only HIDB profiles. */
(function(root){"use strict";
const D=root.document;if(!D)return;
const $=id=>D.getElementById(id),val=id=>String($(id)?.value??""),norm=v=>String(v??"").normalize("NFKC").trim(),txt=(id,t)=>{if($(id))$(id).textContent=t;},req=(x,m)=>{if(!x)throw Error(m)};
const fields=["raceDate","venue","raceName","grade","surface","distance","fieldSize","going"],key=()=>JSON.stringify(fields.map(val)),dbName="rsa-hidb-profile-local-v1";
let model=null,store=null,gen=null,started=0,runKey="",file=null,valid=false,confirmedOdds=null,load=0,renderKey="",ids=new Map(),busy=false,csvIds=new Map(),identityPending=false,identityRevision=0;
function openDb(){return new Promise((resolve,reject)=>{let q;try{q=root.indexedDB.open(dbName,1)}catch(e){reject(e);return}let blocked=false;q.onupgradeneeded=()=>q.result.createObjectStore("profile");q.onblocked=()=>{blocked=true;reject(Error("他のタブでDB使用中"))};q.onerror=()=>reject(q.error);q.onsuccess=()=>{if(blocked){q.result.close();return}q.result.onversionchange=()=>q.result.close();resolve(q.result)}})}
async function transact(mode,fn){const db=await openDb();try{return await new Promise((resolve,reject)=>{const t=db.transaction("profile",mode);let q;t.oncomplete=()=>resolve(q?.result);t.onabort=()=>reject(q?.error||t.error||Error("端末保存失敗"));try{q=fn(t.objectStore("profile"))}catch(e){t.abort();reject(e)}})}finally{db.close()}}
const validate=raw=>root.RSAHIDBMarketProfileV1.validate(JSON.parse(raw)),dbText=s=>s.data.counts.horses.toLocaleString()+"頭／"+s.data.counts.starts.toLocaleString()+"走｜"+s.data.through_observed+"まで";
function reset(){identityRevision++;identityPending=false;csvIds.clear();valid=false;confirmedOdds=null;ids.clear();renderKey="";if($("hidbFieldConfirm"))$("hidbFieldConfirm").checked=false;render()}
function get(){
 const t=root.RSAAnalysisTransitionState,m=root.MobileAnalysisCoreState,f=root.Finish600State,a=root.M3PureAbilityState,n=Number(val("fieldSize")),grade=val("grade");
 if(!valid||!file||file!==$("csvFile")?.files?.[0]||key()!==runKey||t?.status!=="ready"||t.generation!==gen||!m?.ready||m.generation!==gen||f?.generation!==gen||!f?.ready||!a?.ready||!(Number(f.at)>=started)||!(Number(a.at)>=started)||(a.generation!=null&&a.generation!==gen))return null;
 const expected={date:val("raceDate"),venue:val("venue"),raceName:val("raceName"),grade,surface:val("surface"),distance:Number(val("distance")),fieldSize:n,going:val("going")};
 if(!["G1","G2","G3","L","OP","3勝"].includes(grade)||!["芝","ダ","ダート"].includes(expected.surface)||/障害|ジャンプ|J[・.\s-]*G(?:[123]|I{1,3})/i.test(norm(expected.raceName))||!Number.isInteger(n)||n<12||n>18||!/^\d{4}-\d{2}-\d{2}$/.test(expected.date)||!["札幌","函館","福島","新潟","東京","中山","中京","京都","阪神","小倉"].includes(expected.venue)||Object.entries(expected).some(([k,v])=>String(m.meta?.[k])!==String(v)))return null;
 if(!Array.isArray(f.rows)||!Array.isArray(a.rows)||f.rows.length!==n||a.rows.length!==n)return null;
 const aa=new Map(a.rows.map(h=>[Number(h.no),h])),roster=f.rows.map(h=>({no:Number(h.no),name:norm(h.name),rank:Number(h.finishRank),ar:aa.get(Number(h.no))?.abilityRank}));
 if(aa.size!==n||new Set(roster.map(h=>h.no)).size!==n||new Set(roster.map(h=>h.name)).size!==n||roster.some(h=>!Number.isInteger(h.no)||h.no<1||h.no>n||!h.name||norm(aa.get(h.no)?.name)!==h.name||!Number.isInteger(h.rank)||h.rank<1||h.rank>n))return null;
 return {roster,meta:expected,input:{finish:f,odds:val("oddsPaste"),model,field:n,grade,surface:expected.surface,name:expected.raceName}};
}
const put=(host,tag,text,cls)=>{const e=D.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;host.append(e);return e},pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+"%":"—",pt=v=>Number.isFinite(v)?(v>0?"+":"")+(v*100).toFixed(1)+"pt":"—";
function identityFor(h){return identityPending?{status:"pending"}:csvIds.get(norm(h.name));}
function metric(host,label,value,sub){const el=put(host,"span",label);put(el,"b",value);if(sub)put(el,"small",sub);return el}
function profile(host,h,meta){host.replaceChildren();if(!store){put(host,"p","カルテDB未読込");return;}
 const core=root.RSAHIDBMarketProfileV1,token=h.no+"|"+h.name,identity=identityFor(h),match=core.resolveIdentity(store,h.name,meta.date,identity,ids.get(token));
 if(match.status==="pending"){put(host,"small","CSV個体ID確認中");return;}
 if(["conflict","mismatch","no-history"].includes(match.status)){put(host,"p",({conflict:"CSVの個体IDが不整合：カルテ保留",mismatch:"CSVとDBの個体IDが一致しません", "no-history":"対象日前の収録履歴なし"})[match.status]);return;}
 const body=put(host,"div",null,"hidbCompactProfile");
 if(match.id){try{const a=core.summarize(store,h.name,match.id,meta.date,meta);
 const header=put(body,"div",null,"hidbProfileHead");put(header,"b","HIDBカルテ");put(header,"small",match.status==="csv"?"CSV自動照合済":match.status==="manual"?"手動照合済":"馬名一致・未照合",match.status==="name"?"hidbIdentityWarn":"hidbIdentityOK");
 const tone=x=>x===null||!Number.isFinite(x)?"hidbNoData":x>0?"hidbFieldGapPlus":x<0?"hidbFieldGapMinus":"";
 const overall=put(body,"div",null,"hidbProfileHero");const left=put(overall,"div");put(left,"small","過去の市場期待差");const number=put(left,"strong",pt(a.residual),tone(a.residual));put(left,"small",a.residual===null?"有効データなし":a.residual>0?"期待以上":a.residual<0?"期待以下":"期待どおり");const right=put(overall,"div");put(right,"small","過去3着内率");put(right,"strong",pct(a.n?a.top3/a.n:null));put(right,"small",a.top3+"/"+a.n+"走｜"+a.wins+"勝");
 put(body,"small","収録"+a.n+"走・市場期待差は有効"+a.marketN+"走の平均（今回の確率ではない）");
 const labels=["芝・ダート","距離帯","競馬場","馬場","クラス"],grades={"195":"G1","179":"G2","163":"G3","115":"L","131":"OP","67":"3勝"};
 const conditions=put(body,"div",null,"hidbConditionOverview");put(conditions,"b","今回の条件での実績");const desc=put(conditions,"small","好走＝3着以内｜期待差＝過去の平均");
 const heading=put(conditions,"div",null,"hidbQuickCondition hidbQuickHead");for(const t of ["条件","好走数","期待差"])put(heading,"span",t);
 for(const [i,e] of a.effects.entries()){const o=e.observed,r=put(conditions,"div",null,"hidbQuickCondition");const name=put(r,"div");put(name,"b",i===0?(e.key??"芝・ダート"):i===4?(grades[e.key]??e.key??"クラス"):String(e.key??labels[i]).replace(/^(芝|ダート) /,""));if(e.effect===null&&o.starts>0)put(name,"small","条件差は保留","hidbIdentityWarn");else if(!o.starts)put(name,"small","履歴なし");const results=put(r,"div");put(results,"strong",o.starts?o.top3+"/"+o.starts:"—");if(o.starts)put(results,"small",pct(o.top3/o.starts));const market=put(r,"div");put(market,"strong",pt(o.mean),tone(o.mean));if(o.marketN!==o.starts)put(market,"small","有効"+o.marketN+"走");}
 const cond=put(body,"details",null,"hidbProfileFold");put(cond,"summary","条件差の統計判定・詳細");for(const [i,e] of a.effects.entries()){const r=put(cond,"div",null,"hidbCondRow"),l=put(r,"div");put(l,"b",labels[i]+"｜"+(i===4?(grades[e.key]??e.key??"—"):(e.key??"—")));put(l,"small","有効：今回 "+e.n+"走／その他 "+e.m+"走");put(r,"strong",e.effect===null?"判定保留":pt(e.effect),tone(e.effect));}
 put(cond,"small","双方5走以上のときだけ縮小補正値を表示。条件差は因果効果や将来の適性を証明しません。");
 const d=put(body,"details",null,"hidbProfileFold");put(d,"summary","過去走｜直近"+a.history.length+"走");for(const r of a.history){const line=put(d,"div",null,"hidbCondRow");const l=put(line,"div");put(l,"b",r[2]+" "+r[3]+r[4]+"m");put(l,"small",r[0]+"｜"+r[6]+"/"+r[5]+"着");put(line,"strong",pt(r[15]),tone(r[15]));}
 if(match.status!=="name")return;
 }catch(e){put(body,"p",String(e.message||e));return;}}
 const fold=put(body,"details",null,"hidbProfileFold");fold.open=match.status==="ambiguous";put(fold,"summary",match.status==="name"?"個体IDを確認（任意）":"同名馬あり：個体IDの照合が必要");put(fold,"small","候補ID："+match.eligible.join("、")+"。TARGETで本人照合してください。");
 const label=put(fold,"label","血統登録番号（10桁）"),input=put(label,"input");input.inputMode="numeric";input.maxLength=10;input.autocomplete="off";const btn=put(fold,"button","IDを照合して表示");btn.type="button";const msg=put(fold,"p");btn.addEventListener("click",()=>{const s=get(),id=norm(input.value);if(!s||s.roster.every(x=>x.no!==h.no||x.name!==h.name)||!core.resolveIdentity(store,h.name,s.meta.date,identityFor(h),id).eligible.includes(id)){msg.textContent="個体ID・今回の出走馬が一致しません";return}ids.set(token,id);profile(host,h,s.meta);renderKey="";render();});
}
async function readIdentity(f,revision){
 try{const c=root.ShapeCore,buf=root.RSATargetCsvCache?.arrayBuffer?await root.RSATargetCsvCache.arrayBuffer(f):await f.arrayBuffer();if(revision!==identityRevision||f!==file)return;csvIds=root.RSAHIDBMarketProfileV1.extractIdentity(c.parseCSV(c.decode(buf)));}
 catch(e){if(revision===identityRevision)csvIds=new Map();}
 finally{if(revision===identityRevision){identityPending=false;renderKey="";render();}}
}
let profileRevision=0;
function notifyProfiles(){profileRevision++;root.dispatchEvent(new root.CustomEvent("hidb-profile-view-changed"));}
function render(){
 const panel=$("hidbFieldRows");if(!panel)return;const s=get();$("hidbFieldControls").hidden=!s;if(!s){const changed=!!renderKey||panel.hasChildNodes();renderKey="";panel.replaceChildren();txt("hidbFieldStatus","今回のCSV・レース条件を確認して解析してください。");if(changed)notifyProfiles();return;}
 const raw=val("oddsPaste");if(confirmedOdds!==raw){confirmedOdds=null;$("hidbFieldConfirm").checked=false;}
 const core=root.RSAHIDBFieldMarketGapV1,base=model?core?.modelOnly(s.input):null,full=confirmedOdds!==null&&model?core?.compare(s.input):null,sort=val("hidbFieldSort"),byNo=new Map((full?.ready?full.rows:base?.ready?base.rows:[]).map(h=>[h.no,h]));
 const rows=s.roster.map(h=>({...h,...byNo.get(h.no)})).sort((a,b)=>sort==="gap"&&full?.ready?b.gap-a.gap||a.no-b.no:sort==="m3"&&base?.ready?b.m3Top3-a.m3Top3||a.no-b.no:a.no-b.no);
 txt("hidbFieldStatus",s.roster.length+"頭｜"+(full?.ready?"市場とM3の比較（研究用）":full&&!full.ready?full.reason:!model?"M3確率モデル読込待ち":!base?.ready?base?.reason||"確率計算待ち":"オッズ照合前：独立M3好走率・カルテを表示"));
 const k=JSON.stringify([gen,s.meta,rows,store?.data.through_observed,load,sort,identityPending,identityRevision]);if(k===renderKey)return;renderKey=k;
 const opened=new Set([...panel.querySelectorAll("details[data-hidb-no][open]")].map(d=>d.dataset.hidbNo));panel.replaceChildren();
 for(const h of rows){const d=put(panel,"details",null,"hidbFieldHorse");d.dataset.hidbNo=String(h.no);d.open=opened.has(String(h.no));const label=put(d,"summary",h.no+"番 "+h.name+" ｜ M3 "+pct(h.m3Top3)+(full?.ready?" ／ 差 "+pt(h.gap):""));if(Number.isFinite(h.gap))label.classList.add(h.gap>=0?"hidbFieldGapPlus":"hidbFieldGapMinus");const grid=put(d,"div",null,"hidbFieldMetrics");for(const [l,v] of (full?.ready?[["M3 3着内",pct(h.m3Top3)],["市場3着内",pct(h.marketTop3)],["乖離",pt(h.gap)]]:[["M3 3着内",pct(h.m3Top3)],["Ability",(h.ar??"—")+"位"],["M3順位",h.rank+"位"]])){const c=put(grid,"span",l);put(c,"b",v)}if(full?.ready)put(d,"small","Ability "+(h.ar??"—")+"位／M3 "+h.rank+"位｜単勝 "+(Number.isFinite(h.odds)?h.odds.toFixed(1)+"倍":"未照合"));const host=put(d,"div");if(d.open)profile(host,h,s.meta);else d.addEventListener("toggle",()=>{if(d.open&&!host.hasChildNodes()&&get())profile(host,h,s.meta)});}
 notifyProfiles();
}
function jump(no){const setup=$("mpuSetup");if(setup)setup.open=true;const p=$("hidbFieldPanel");p.open=true;render();const row=[...$("hidbFieldRows").querySelectorAll("[data-hidb-no]")].find(d=>d.dataset.hidbNo===no);if(row)row.open=true;(row||p).scrollIntoView({block:"start"});}
function bind(){if(!$("hidbFieldPanel"))return;
 $("hidbFieldConfirm").addEventListener("change",()=>{confirmedOdds=$("hidbFieldConfirm").checked&&get()?val("oddsPaste"):null;renderKey="";render()});$("hidbFieldSort").addEventListener("change",render);
 $("hidbFieldFile").addEventListener("change",async e=>{if(busy)return;const token=++load,f=e.target.files?.[0];if(!f)return;busy=true;$("hidbFieldForget").disabled=true;$("hidbFieldFile").disabled=true;try{req(f.size<=50*1024*1024,"50MiB以下のJSONを選択");const raw=await f.text(),v=validate(raw);if(token!==load)return;store=v;ids.clear();renderKey="";render();try{await transact("readwrite",s=>s.put(raw,"latest"));txt("hidbFieldDbStatus",dbText(v)+"｜端末に保存済み")}catch(err){txt("hidbFieldDbStatus",dbText(v)+"｜端末保存失敗・今回のみ")}}catch(err){txt("hidbFieldDbStatus","更新拒否："+String(err.message||err)+"｜既存データは維持")}finally{busy=false;$("hidbFieldForget").disabled=false;$("hidbFieldFile").disabled=false}});
 $("hidbFieldForget").addEventListener("click",async()=>{if(busy||!root.confirm("保存カルテDBを解除しますか？ 研究予測記録は削除しません。"))return;busy=true;++load;try{await transact("readwrite",s=>s.delete("latest"));store=null;ids.clear();renderKey="";$("hidbFieldFile").value="";txt("hidbFieldDbStatus","未読込");render()}catch(e){txt("hidbFieldDbStatus","解除失敗："+String(e.message||e))}finally{busy=false}});
 D.addEventListener("click",e=>{const b=e.target?.closest?.("[data-hidb-field]");if(b){e.preventDefault();jump(b.dataset.hidbField);return}if(["parseCsvBtn","clearCsvBtn"].includes(e.target?.id))reset();if(["applyOddsBtn","clearOddsBtn"].includes(e.target?.id)){confirmedOdds=null;$("hidbFieldConfirm").checked=false;root.setTimeout(render,0)}},true);
 for(const ev of ["input","change","keyup","focusout"])D.addEventListener(ev,e=>{if(["input","change"].includes(ev)&&[...fields,"csvFile"].includes(e.target?.id))reset();else if(e.target?.id==="oddsPaste"&&confirmedOdds!==val("oddsPaste")){confirmedOdds=null;$("hidbFieldConfirm").checked=false;render()}},true);
 root.addEventListener("rsa-analysis-start",()=>{const t=root.RSAAnalysisTransitionState;gen=t?.generation;started=Number(t?.startedWall)||0;runKey=key();file=$("csvFile")?.files?.[0];valid=!!started&&!!file;ids.clear();csvIds.clear();identityPending=valid;const rev=++identityRevision;if(valid)readIdentity(file,rev);confirmedOdds=null;$("hidbFieldConfirm").checked=false;renderKey="";render()});
 for(const ev of ["rsa-analysis-complete","rsa-analysis-error","finish600-ready","m3-pure-ability-ready"])root.addEventListener(ev,render);
 const token=++load;transact("readonly",s=>s.get("latest")).then(raw=>{if(token!==load)return;if(!raw){txt("hidbFieldDbStatus","未読込：カルテJSONを選択");return}store=validate(raw);txt("hidbFieldDbStatus",dbText(store)+"｜端末保存から復元");renderKey="";render()}).catch(e=>{if(token===load)txt("hidbFieldDbStatus","復元できません。JSONを選択してください")});
 root.fetch("data/m3_top3_probability_v1.json",{cache:"no-store"}).then(r=>{if(!r.ok)throw Error("model");return r.json()}).then(x=>{model=x;render();root.dispatchEvent(new root.CustomEvent("hidb-field-comparison-ready"))}).catch(()=>txt("hidbFieldStatus","M3モデル読込失敗。カルテは閲覧可能"));
 render();
}
function matchedHorse(no,name,generation){const s=get(),h=s?.roster.find(r=>r.no===Number(no)&&r.name===norm(name));return s&&h&&generation===gen?{s,h}:null;}
root.RSAHIDBFieldProfileViewV1=Object.freeze({
 getComparison(){const s=get();if(!s||!model)return null;const x=root.RSAHIDBFieldMarketGapV1?.compare(s.input);return x?.ready?JSON.parse(JSON.stringify({generation:gen,meta:s.meta,rows:x.rows.map(h=>({...h,abilityRank:s.roster.find(r=>r.no===h.no)?.ar??null}))})):null;},
 revision(){return profileRevision;},
 getProfileSummary(no,name,generation){const m=matchedHorse(no,name,generation);if(!m||!store)return null;try{const core=root.RSAHIDBMarketProfileV1,match=core.resolveIdentity(store,m.h.name,m.s.meta.date,identityFor(m.h),ids.get(m.h.no+"|"+m.h.name));if(!match.id)return {status:match.status};const a=core.summarize(store,m.h.name,match.id,m.s.meta.date,m.s.meta),dist=a.effects[1].observed;return {status:match.status,n:a.n,marketN:a.marketN,residual:a.residual,top3:a.top3,distance:{starts:dist.starts,top3:dist.top3,mean:dist.mean,marketN:dist.marketN}};}catch{return null;}},
 mountProfile(host,no,name,generation){if(!host||host.ownerDocument!==D)return false;const m=matchedHorse(no,name,generation);if(!m){host.replaceChildren();return false;}profile(host,m.h,m.s.meta);return true;}
});
if(D.readyState==="loading")D.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})(typeof window!=="undefined"?window:globalThis);
