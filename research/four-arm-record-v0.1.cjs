/* Draft-only four-arm record validation. No outcome scoring, no model fit, no production writes. */
"use strict";
const V="four-arm-forward-draft-v0.1";
const req=(b,m)=>{if(!b)throw Error(m)},norm=x=>typeof x==="string"?x.normalize("NFKC").trim():"",finite=Number.isFinite;
const utc=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s)&&finite(Date.parse(s))&&new Date(Date.parse(s)).toISOString()===s;
const day=t=>new Date(t+9*3600000).toISOString().slice(0,10);
const jst=(s,d)=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:00\+09:00$/.test(s)&&finite(Date.parse(s))&&s.slice(0,10)===d&&new Date(Date.parse(s)+9*3600000).toISOString().slice(0,19)===s.slice(0,19);
const venues={"01":"札幌","02":"函館","03":"福島","04":"新潟","05":"東京","06":"中山","07":"中京","08":"京都","09":"阪神","10":"小倉"};
const keys=(x,allowed,label)=>req(x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).every(k=>allowed.includes(k)),label+" unexpected field");
const sameRoster=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((h,i)=>h?.no===b[i].no&&norm(h.name)===norm(b[i].name)&&h.odds===b[i].odds);
function noOutcomeFields(x){
 if(!x||typeof x!=="object")return;
 for(const [k,v] of Object.entries(x)){req(!["outcome","outcomes","result","results","actual_finish","actual_top3","payout","payouts","settlement"].includes(k.toLowerCase()),"outcome field in pre-race record");noOutcomeFields(v);}
}
function validate(doc,F,replay,now=Date.now()){
 req(finite(now)&&doc?.version===V&&doc.mode==="draft_only"&&Array.isArray(doc.records)&&doc.records.length<=117,"draft envelope required");
 keys(doc,["version","mode","records"],"document");noOutcomeFields(doc);
 const seen=new Set(),annual=new Set(),rows=[];
 for(const x of doc.records){
  keys(x,["race","common","B","C","D"],"record");
  const r=x.race,c=x.common,b=x.B,a=x.C,d=x.D,id=r?.race_id;
  keys(r,["race_id","date","venue","name","grade","surface","distance","field_size","scheduled_at"],"race");
  const reg=replay.RSAAnnualScope2027.check(r.date,r.name,r.grade);
  req(typeof id==="string"&&/^\d{16}$/.test(id)&&id.slice(0,8)===r.date.replace(/-/g,"")&&venues[id.slice(8,10)]===r.venue&&+id.slice(-2)>=1&&+id.slice(-2)<=12&&!seen.has(id)&&reg.ok===true,"race ID/annual scope mismatch");
  const k=JSON.stringify([reg.race.date,reg.race.name]);req(!annual.has(k),"duplicate annual race");seen.add(id);annual.add(k);
  req(["芝","ダ","ダート"].includes(r.surface)&&Number.isInteger(r.distance)&&r.distance>0&&!(r.surface!=="芝"&&r.distance>=1800)&&Number.isInteger(r.field_size)&&r.field_size>=12&&r.field_size<=18&&jst(r.scheduled_at,r.date),"formal race scope or schedule invalid");
  keys(c,["snapshot_id","cutoff","odds_at","odds_source","schedule_source","attested","horses"],"common");
  const start=Date.parse(r.scheduled_at),cut=Date.parse(c.cutoff),od=Date.parse(c.odds_at),h=c.horses;
  // Proposed T-15 cutoff, explicitly a draft policy; not a released operational rule.
  req(norm(c.snapshot_id)&&utc(c.cutoff)&&cut===start-15*60000&&utc(c.odds_at)&&day(od)===r.date&&od<=cut&&cut<=now&&norm(c.odds_source)&&norm(c.schedule_source)&&c.attested===true,"common snapshot/time invalid");
  req(Array.isArray(h)&&h.length===r.field_size&&h.every((v,i)=>{keys(v,["no","name","odds"],"horse");return v.no===i+1&&norm(v.name)&&finite(v.odds)&&v.odds>=1;})&&new Set(h.map(v=>norm(v.name))).size===h.length,"common roster invalid");
  function arm(z,allowed,label){
   keys(z,["status","reason",...allowed],label);req(["valid","hold","missing","out"].includes(z.status),label+" invalid status");
   if(z.status!=="valid"){req(norm(z.reason)&&Object.keys(z).every(k=>["status","reason"].includes(k)),label+" nonvalid payload");return false;}
   req(z.reason===undefined,label+" valid with reason");return true;
  }
  function finish(s){return utc(s)&&Date.parse(s)>=cut&&Date.parse(s)<start&&Date.parse(s)<=now;}
  const bValid=arm(b,["snapshot_id","completed_at","hidb","input_attested"],"B");
  if(bValid){
   const p=b.hidb;
   req(b.snapshot_id===c.snapshot_id&&b.input_attested===true&&finish(b.completed_at)&&p?.captured_at===b.completed_at,"B snapshot or time mismatch");
   req(p.race?.race_id===id&&["date","venue","name","grade","surface","distance","field_size"].every(k=>p.race[k]===r[k])&&p.scheduled_at===r.scheduled_at&&sameRoster(p.horses,h),"B race/roster/odds mismatch");
   F.evaluate({schema:"hidb-forward-v1",records:[p]},[],replay);
  }
  const cValid=arm(a,["snapshot_id","completed_at","model","prompt_id","prompt_status","raw_response","independent_attested","input_attested","sources","horses","probabilities","axis"],"C");
  if(cValid){
   req(a.snapshot_id===c.snapshot_id&&finish(a.completed_at)&&norm(a.model)&&norm(a.prompt_id)&&a.prompt_status==="prototype_unfrozen"&&norm(a.raw_response)&&a.independent_attested===true&&a.input_attested===true&&sameRoster(a.horses,h),"C draft input/independence mismatch");
   req(Array.isArray(a.sources)&&a.sources.length>0&&a.sources.length<=100&&a.sources.every(s=>{keys(s,["source","available_at","collected_at"],"source");return norm(s.source)&&utc(s.available_at)&&utc(s.collected_at)&&Date.parse(s.available_at)<=Date.parse(s.collected_at)&&Date.parse(s.collected_at)<=cut;}),"C source after cutoff or missing");
   const ps=a.probabilities;
   req(Array.isArray(ps)&&ps.length===h.length&&ps.every((p,i)=>{keys(p,["no","name","p1","p2","p3"],"probability");return p.no===h[i].no&&norm(p.name)===norm(h[i].name)&&[p.p1,p.p2,p.p3].every(v=>finite(v)&&v>=0&&v<=1)&&p.p1<=p.p2&&p.p2<=p.p3;}),"C probability/roster invalid");
   for(const [key,total] of [["p1",1],["p2",2],["p3",3]])req(Math.abs(ps.reduce((s,p)=>s+p[key],0)-total)<=1e-5,"C probability sum mismatch");
   req(a.axis===null||Number.isInteger(a.axis)&&a.axis>=1&&a.axis<=h.length,"C axis invalid");
  }
  // No learned frozen D model exists yet. No caller-supplied probability accepted.
  req(arm(d,[],"D")===false&&d.status==="hold","D must remain HOLD until separately frozen");
  const market=F.market(h),min=Math.min(...h.map(v=>v.odds)),fav=h.filter(v=>v.odds===min),ref=bValid?b.hidb.axis:null;
  rows.push({race_id:id,A:{status:"valid",favorite:fav.length===1?fav[0].no:null,reference_p3:ref===null?null:market[ref-1]},B:{status:b.status,reference_axis:ref,selection:bValid?b.hidb.status:null,reference_p3:bValid?b.hidb.calibrated[2]:null},C:{status:a.status,prototype_only:true,axis:cValid?a.axis:null,reference_p3:cValid&&ref!==null?a.probabilities[ref-1].p3:null},D:{status:"hold",reference_p3:null},eligible_for_scoring:false});
 }
 return {version:V,mode:"draft_only",records:rows.length,rows,limitations:["Draft validation only; no actual forecast comparison or adoption.","Source times, input equality and AI independence are self-attested; raw response extraction cannot be authenticated.","Common cutoff T-15 is provisional. AI prompt and model are not frozen.","D is HOLD; no probabilities reconstructed from ranks.","Outcomes are separate. Structural field checks cannot prove free text contains no future information."]};
}
module.exports={V,validate};
if(require.main===module){
 const fs=require("node:fs"),path=require("node:path"),F=require("../waku-bc-converter/forward-evaluation-v1.cjs");
 if(process.argv.length!==3)throw Error("usage: node research/four-arm-record-v0.1.cjs draft.json");
 const replay=F.loadReplay(p=>fs.readFileSync(path.join(__dirname,"../waku-bc-converter",p),"utf8"));
 console.log(JSON.stringify(validate(JSON.parse(fs.readFileSync(process.argv[2],"utf8")),F,replay),null,2));
}
