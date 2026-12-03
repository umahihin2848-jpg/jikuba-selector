function test(read){
const w={};new Function("window",read("hidb-market-profile-v1.js"))(w);const C=w.RSAHIDBMarketProfileV1;
let n=0;const ck=(x,m)=>{if(!x)throw Error(m);n++},fail=(fn,m)=>{let x=false;try{fn()}catch{ x=true }ck(x,m)};
const dates=Array.from({length:12},(_,i)=>"2026-01-"+String(i+1).padStart(2,"0"));
const rows=dates.map((d,i)=>[d,d.replace(/-/g,"")+"05010111","東京",i<6?"芝":"ダート",1600,12,i<6?2:6,"良","67",5,50,50,34,0.5,3,i<6?.3:-.3]);
const doc={schema:C.schema,columns:["date","race_id","venue","surface","distance","field_size","finish","going","grade_code","odds","pci","rpci","last3f","gap600","corner4","market_rank_residual"],through_requested:"2026-01-31",through_observed:dates[11],from:dates[0],counts:{horses:1,starts:12,races:12},market_coverage:{starts_total:12,races_total:12,eligible_starts:12},horses:{"2020100001":{name:"テスト",history:rows}}};
const v=C.validate(doc),meta={grade:"3勝",surface:"芝",distance:1600,venue:"東京",going:"良"};ck(v.index.get("テスト")[0]==="2020100001","index");
const a=C.summarize(v,"テスト","2020100001","2026-01-13",meta);ck(a.n===12&&a.top3===6&&a.wins===0,"stats");ck(Math.abs(a.effects[0].effect-.225)<1e-12,"shrink");ck(a.effects[4].effect===null,"no other condition");
const b=C.summarize(v,"テスト","2020100001","2026-01-06",meta);ck(b.n===5&&b.history[0][0]==="2026-01-05","strict cutoff");ck(b.effects[0].effect===null,"small sample");ck(C.summarize(v,"テスト","2020100001","2026-01-01",meta).n===0,"no prior");
fail(()=>C.summarize(v,"別馬","2020100001","2026-01-13",meta),"name");fail(()=>C.summarize(v,"テスト","2020100002","2026-01-13",meta),"ID");fail(()=>C.validate({...doc,schema:"hidb-profile-bridge-v1"}),"old schema");fail(()=>C.validate({...doc,counts:{...doc.counts,starts:13}}),"count");fail(()=>C.validate({...doc,through_observed:"2026-01-11"}),"cutoff");fail(()=>C.validate({...doc,columns:doc.columns.slice(1)}),"columns");
const change=(i,val)=>{const d=JSON.parse(JSON.stringify(doc));d.horses["2020100001"].history[0][i]=val;return d};
fail(()=>C.validate(change(1,"2026010106010111")),"venue");fail(()=>C.validate(change(15,2)),"residual");fail(()=>C.validate(change(6,13)),"finish");fail(()=>C.validate(change(0,"2026-02-30")),"bad date");
const d=JSON.parse(JSON.stringify(doc));d.horses["2020100002"]={name:"テスト",history:[rows[0]]};d.counts.horses=2;d.counts.starts=13;d.market_coverage.starts_total=13;d.market_coverage.eligible_starts=13;
const q=C.validate(d);ck(q.index.get("テスト").length===2,"homonym");ck(C.summarize(q,"テスト","2020100002","2026-01-13",meta).n===1,"explicit ID");
const grid=[["馬名","血統登録番号"],["テスト","2020100001"],["テスト","2020100001"],["別馬","2020100003"]];
const ids=C.extractIdentity(grid),day="2026-01-13";
ck(ids.get("テスト").id==="2020100001","repeated past starts same identity");
ck(C.resolveIdentity(q,"テスト",day,ids.get("テスト")).status==="csv","exact CSV ID resolves homonym");
ck(C.resolveIdentity(v,"テスト",day).status==="name","unique name provisional only");
ck(C.resolveIdentity(q,"テスト",day).status==="ambiguous","homonym requires manual");
ck(C.resolveIdentity(q,"テスト",day,null,"2020100002").status==="manual","manual valid");
ck(C.resolveIdentity(v,"テスト",day,{status:"csv",id:"2020100002"}).status==="mismatch","never fallback on explicit mismatch");
ck(C.resolveIdentity(v,"テスト","2026-01-01",ids.get("テスト")).status==="no-history","strict target date");
ck(C.extractIdentity([grid[0],grid[1],["テスト","2020100002"]]).get("テスト").status==="conflict","same name conflicting IDs");
ck(C.extractIdentity([grid[0],grid[1],["別馬","2020100001"]]).get("テスト").status==="conflict","same ID conflicting names");
ck(C.extractIdentity([grid[0],["テスト","2.0201E+09"]]).get("テスト").status==="conflict","reject malformed");
ck(C.extractIdentity([["馬名"],["テスト"]]).size===0,"no ID header");
ck(C.resolveIdentity(v,"テスト",day,{status:"pending"}).status==="pending","wait for identity");
ck(C.resolveIdentity(v,"テスト",day,{status:"conflict"},"2020100001").status==="conflict","no manual override of conflicting CSV");
ck(a.effects[0].observed.starts===6&&a.effects[0].observed.top3===6&&a.effects[0].observed.wins===0,"observed condition counts");ck(Math.abs(a.effects[0].observed.mean-.3)<1e-12,"observed condition residual");ck(b.effects[0].observed.starts===5&&b.effects[0].observed.top3===5&&b.effects[0].effect===null,"small sample shown without inference");const missing=JSON.parse(JSON.stringify(doc));missing.horses["2020100001"].history[0][15]=null;missing.market_coverage.eligible_starts--;const z=C.summarize(C.validate(missing),"テスト","2020100001","2026-01-13",meta);ck(z.effects[0].observed.starts===6&&z.effects[0].observed.marketN===5,"all actual finishes vs valid residual subset");ck(C.summarize(v,"テスト","2020100001","2026-01-01",meta).effects.every(e=>e.observed.starts===0&&e.observed.mean===null),"no fabricated zero sample values");
return n;
}
if(typeof require==="function"){const fs=require("node:fs"),p=require("node:path");console.log("Phase42 PASS",test(f=>fs.readFileSync(p.join(__dirname,"..",f),"utf8")));if(process.env.HIDB42_REAL_PROFILE){const w={};new Function("window",fs.readFileSync(p.join(__dirname,"..","hidb-market-profile-v1.js"),"utf8"))(w);const d=w.RSAHIDBMarketProfileV1.validate(JSON.parse(fs.readFileSync(process.env.HIDB42_REAL_PROFILE,"utf8")));console.log("actual profile validated",d.data.counts);}}
