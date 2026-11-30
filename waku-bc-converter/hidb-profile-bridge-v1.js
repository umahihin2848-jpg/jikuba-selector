/* HIDB Phase 34: read-only historical reference; never changes production decisions. */
(function(root){'use strict';
const D=root.document;if(!D||D.getElementById('hidb34'))return;
const $=id=>D.getElementById(id),norm=v=>String(v??'').normalize('NFKC').trim(),date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v),idok=v=>/^\d{10}$/.test(v),V='axis8-primary-20261125-v1';
let data=null,nameIndex=null,key='',loading=0;
function snapshot(){
 const s=root.RSAAxis8SnapshotV1?.getSnapshot?.(),x=root.RSAAxis8PrimaryState,t=root.RSAAnalysisTransitionState;
 if(!s||s.version!==V||s.numberMappingConfirmed!==true||!['S','A','B'].includes(s.tier)||x?.status!=='candidate'||x?.tier!==s.tier||t?.status!=='ready'||s.generation!==t.generation)return null;
 const m=s.meta||{},r=s.roster;
 if(!date(m.raceDate)||root.RSAAnnualScope2027?.check(m.raceDate,m.raceName,m.grade)?.ok!==true||!Array.isArray(r)||r.length!==Number(m.fieldSize)||r.length<12||r.length>18||new Set(r.map(h=>String(h.no))).size!==r.length||r.some(h=>!norm(h.name)||!Number.isInteger(Number(h.no))))return null;
 if(Object.entries(m).some(([k,v])=>String($(k)?.value??'')!==String(v)))return null;
 return s;
}
function valid(d){
 if(d?.schema!=='hidb-profile-bridge-v1'||d.source!=='HIDB Phase 33 / Ver.4'||d.cutoff!=='2026-10-04'||!d.horses||!d.columns||Object.keys(d.horses).length!==8287)throw Error('Ver.4専用データを選択してください');
 const required={c21:['ability_c_rank','ability_c_logit','ability_hist_n','eloMatched','eloTotal','contextPairN'],m32:['variant','m3_rank','m3_score','m_hist_n','m_pr_n','m_last3f_n','m_gap_n','m_front_n','m_fallback_features'],p30:['all_n','all_level','all_trend'],p31:['st_n','st_raw_sd','st_excess_var','st_high_n','st_high_miss'],joint32:['both_top3']};
 for(const [k,ks] of Object.entries(required))if(!Array.isArray(d.columns[k])||ks.some(v=>!d.columns[k].includes(v)))throw Error('列定義が不正です');
 let n=0,hist=0;
 for(const [id,h] of Object.entries(d.horses)){
 if(!idok(id)||!Array.isArray(h)||typeof h[0]!=='string'||!Array.isArray(h[1])||!Array.isArray(h[2]))throw Error('個体データが不正です');
 for(const r of h[1]){if(!Array.isArray(r)||!date(r[0])||r[0]>d.cutoff||!/^\d{16}$/.test(r[1])||!r[9]||typeof r[9]!=='object')throw Error('対象走データが不正です');n++;}
 for(const r of h[2]){if(!Array.isArray(r)||!date(r[0])||r[0]>d.cutoff)throw Error('履歴データが不正です');hist++;}
 }if(n!==52060||hist!==97970)throw Error('データ件数が不一致です');return d;
}
function indexNames(d){const index=new Map();for(const entry of Object.entries(d.horses)){const name=norm(entry[1][0]);if(!index.has(name))index.set(name,[]);index.get(name).push(entry);}return index;}
function txt(id,v){$(id).textContent=v}
function option(v,t){const o=D.createElement('option');o.value=v;o.textContent=t;return o}
function ensure(){if($('hidb34'))return true;const host=$('a8RecordHost');if(!host)return false;const el=D.createElement('details');el.id='hidb34';el.hidden=true;el.className='a8fold';el.innerHTML='<summary>HIDB｜馬個体カルテ参照（研究）</summary><p>過去研究の閲覧専用。能力・軸判定には反映しません。対象日より前の収録走だけを表示します。後年の凍結モデル・確定オッズによる過去研究であり、当時の事前予測ではありません。</p><label>Ver.4専用データ <input id="hidb34File" type="file" accept=".json,application/json"></label><p id="hidb34Status" role="status"></p><label>今回の出走馬 <select id="hidb34Horse"></select></label><p id="hidb34Candidates"></p><label>TARGETで照合した血統登録番号（10桁） <input id="hidb34Id" inputmode="numeric" maxlength="10" autocomplete="off"></label><button type="button" id="hidb34Show">過去カルテを表示</button><div id="hidb34Body" aria-live="polite"></div>';host.appendChild(el);
 $('hidb34File').addEventListener('change',async e=>{const token=++loading;data=null;nameIndex=null;clear();txt('hidb34Status','参照データを読み込み・検証中…');refresh();try{const f=e.target.files?.[0];if(!f||f.size>25*1024*1024)throw Error('専用JSON（25MB以下）を選択してください');const d=valid(JSON.parse(await f.text()));if(token!==loading)return;const index=indexNames(d);data=d;nameIndex=index;txt('hidb34Status','8,287頭の参照データを読込済み。端末内のみ。');}catch(err){if(token===loading)txt('hidb34Status',String(err.message||err));}finally{if(token===loading)refresh()}});
 $('hidb34Horse').addEventListener('change',clear);$('hidb34Id').addEventListener('input',()=>txt('hidb34Body',''));$('hidb34Show').addEventListener('click',show);return true;}
function matches(s,h){return data&&nameIndex&&h?(nameIndex.get(norm(h.name))||[]).filter(([id,v])=>v[1].some(r=>r[0]<s.meta.raceDate)):[]}
function clear(){if(!$('hidb34'))return;$('hidb34Id').value='';txt('hidb34Body','');const s=snapshot(),h=s?.roster.find(v=>String(v.no)===$('hidb34Horse').value),m=s?matches(s,h):[];txt('hidb34Candidates',!data?'データを読み込んでください':m.length?'馬名一致の候補ID（本人確認前）：'+m.map(x=>x[0]).join('、'):'過去の馬名一致候補なし');}
function refresh(){if(!ensure())return;const s=snapshot(),el=$('hidb34');el.hidden=!s;if(!s){el.open=false;key='';$('hidb34Horse').replaceChildren();clear();return;}const k=JSON.stringify([s.generation,s.meta,s.roster.map(h=>[h.no,h.name])]);if(k!==key){key=k;$('hidb34Horse').replaceChildren(option('','出走馬を選択'),...[...s.roster].sort((a,b)=>Number(a.no)-Number(b.no)).map(h=>option(String(h.no),h.no+'番 '+h.name)));clear();} $('hidb34Show').disabled=!data;}
function show(){const s=snapshot();txt('hidb34Body','');if(!s){refresh();return;}const h=s.roster.find(v=>String(v.no)===$('hidb34Horse').value),id=norm($('hidb34Id').value),m=matches(s,h).find(v=>v[0]===id);if(!m){txt('hidb34Body','馬名と照合済み個体IDが一致しません。');return;}const b=$('hidb34Body'),put=(tag,t)=>{const el=D.createElement(tag);el.textContent=t;b.appendChild(el)},day=s.meta.raceDate,rows=m[1][1].filter(r=>r[0]<day),hist=m[1][2].filter(r=>r[0]<day),fmt=v=>v==null?'—':typeof v==='number'?String(Math.round(v*10000)/10000):String(v),read=(r,k,f)=>fmt(r[9][k]?.[data.columns[k]?.indexOf(f)]);
 put('h3',h.name+'｜'+id);put('p','対象日前の収録：対象走 '+rows.length+'件 / 全収録履歴 '+hist.length+'件。データ終端 '+data.cutoff+'。');
 for(const r of rows.slice(0,10)){put('h4',r[0]+' '+r[2]+'｜'+fmt(r[8])+'着 / '+r[3]+'頭');if(r[9].c21)put('p','C Phase21：'+read(r,'c21','ability_c_rank')+'位 / スコア '+read(r,'c21','ability_c_logit')+' / 上級履歴 '+read(r,'c21','ability_hist_n')+' / Elo '+read(r,'c21','eloMatched')+'/'+read(r,'c21','eloTotal')+' / 対戦 '+read(r,'c21','contextPairN'));if(r[9].m32)put('p','M3 '+read(r,'m32','variant')+'：'+read(r,'m32','m3_rank')+'位 / スコア '+read(r,'m32','m3_score')+' / 履歴 '+read(r,'m32','m_hist_n')+' / PCI・RPCI '+read(r,'m32','m_pr_n')+' / 上がり '+read(r,'m32','m_last3f_n')+' / 地点差 '+read(r,'m32','m_gap_n')+' / 位置 '+read(r,'m32','m_front_n'));if(r[9].p30)put('p','P30 当該過去走時点：履歴 '+read(r,'p30','all_n')+' / 平均残差 '+read(r,'p30','all_level')+' / 近走傾向 '+read(r,'p30','all_trend'));if(r[9].p30){const cs=[['distance','距離'],['course','競馬場'],['rest','休養'],['class','クラス'],['position','位置'],['pace','ペース']];put('p','P30 条件別残差差（当該走）：'+cs.map(([k,label])=>label+' '+read(r,'p30','all_'+k+'_effect')+'（一致/その他 '+read(r,'p30','all_'+k+'_match_n')+'/'+read(r,'p30','all_'+k+'_other_n')+'）').join('｜'));}if(r[9].p31)put('p','P31 当該過去走時点：標準偏差 '+read(r,'p31','st_raw_sd')+' / 高期待時下振れ '+read(r,'p31','st_high_miss'));if(!Object.keys(r[9]).length)put('p','追加研究値なし');}
 put('h4','収録済み競走履歴（直近5走）');for(const r of hist.slice(0,5))put('p',r[0]+' '+r[4]+r[5]+'m｜'+fmt(r[7])+'着 / '+fmt(r[6])+'頭');put('small','現在の適性推定ではありません。欠損は—。元のカルテVer.4で詳細を確認できます。');}
 for(const e of ['axis8-snapshot-changed','axis8-comparison-changed','rsa-analysis-start','rsa-analysis-complete'])root.addEventListener(e,refresh);
 D.addEventListener('input',e=>{if(['raceDate','venue','raceName','grade','surface','distance','going','fieldSize','oddsPaste','axis8Pairs'].includes(e.target?.id))refresh()},true);D.addEventListener('change',e=>{if(['csvFile','axis8Confirm','raceDate','venue','raceName','grade','surface','distance','going','fieldSize','oddsPaste','axis8Pairs'].includes(e.target?.id))refresh()},true);
 if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',refresh,{once:true});else refresh();
})(window);
