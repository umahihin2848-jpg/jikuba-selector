const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname,"axis8-primary-v1.js"),"utf8");
const C = new Function("window", source+"\nreturn window.RSAAxis8Core;")({});
const expect=(v,msg)=>{if(!v)throw Error(msg)};
const rankCases=[[.7,1,"S"],[.69999,1,"A"],[.6,6,"A"],[.59999,1,"B"],[.5,6,"B"],[.49999,1,"C"],[.4,1,"C"],[.39999,1,"D"],[.9,7,"D"]];
for(const [p,pop,r] of rankCases)expect(C.displayRank({ready:true,axis:{pop},calibrated:[0,0,p]})===r,"rank boundary "+r);
expect(C.displayRank({ready:false})===null,"invalid rank");
const structs=[[],[1],[2],[3],[1,2],[1,3],[2,3],[1,2,3]];
function make(overlap,oddsOverride){
 const field=12;
 const rows=Array.from({length:field},(_,i)=>({no:String(i+1),name:"Horse"+(i+1),abilityRank:i+1}));
 const top=[...overlap,...[4,5,6].slice(0,3-overlap.length)];
 const order=[...top,...rows.map(h=>+h.no).filter(i=>!top.includes(i))];
 const finish=rows.map(h=>({...h,finishRank:order.indexOf(+h.no)+1}));
 const odds=rows.map(h=>h.no+" "+(oddsOverride?.[h.no]??(h.no==="2"?1.2:h.no==="1"?2.4:h.no==="3"?7:15+Number(h.no)))).join("\n");
 return {grade:"G1",field,surface:"芝",name:"Test",ability:{ready:true,activeModel:"C",rows},finish:{ready:true,rows:finish},odds};
}
for(const overlap of structs){
 const x=C.compute(make(overlap));
 const structure=overlap.length?overlap.map(i=>"A"+i).join("+"):"none";
 const winner=overlap.includes(2)?2:overlap.includes(1)?1:overlap.includes(3)?3:1;
 expect(x.ready&&x.structure===structure&&Number(x.axis.no)===winner,"one axis "+structure);
 expect((x.status==="candidate") === (x.axis.pop<=6&&x.calibrated[2]>=.5),"gate "+structure);
}
const tie=C.compute(make([1,2],{1:2,2:2}));expect(!tie.ready,"equal odds must hold");
const idx=source.indexOf(" function axisVerdict(x){"),end=source.indexOf(" function ensure(){",idx);
const render=new Function("C","esc","pct",source.slice(idx,end)+"\nreturn axisVerdict;")(C,String,x=>(x*100).toFixed(1)+"%");
for(const [p,pop,tier,r] of [[.71,1,"S","S"],[.65,2,"A","A"],[.55,3,"B","B"],[.45,5,"C","C"],[.35,6,"C","D"],[.51,7,"C","D"]]){
 const html=render({ready:true,tier,axis:{no:"5",name:"HorseA",pop,ar:1,mr:2},calibrated:[.1,.2,p],structure:"A1+A2",reason:"secret"});
 const plain=html.replace(/<[^>]+>/g,"");
 expect(tier==="C"?plain==="見送り":plain.includes(r+" ランク")&&plain.includes("◎")&&["勝率10.0%","連対率20.0%","3着内率"+(p*100).toFixed(1)+"%","市場由来推定"].every(t=>plain.includes(t))&&!plain.includes("secret"),"compact verdict "+r);
}
const pre=render({ready:false,status:"hold",reason:"オッズ待ち",pre:{ready:true,structure:"A1+A2",candidates:[{no:"1",name:"HorseA"},{no:"2",name:"HorseB"}]}});
expect(pre.includes("判定保留")&&!pre.includes("HorseA")&&!pre.includes("◎"),"unconfirmed axis");
console.log("axis8 rank display checks passed");
