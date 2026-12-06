/* Stage60 frozen research predictor: numerical port of config.json and predict.py. Live preview only, not a timestamp-validated prospective record. */
(function(root){'use strict';
function frozen60(){
 const version="axis60-research-v1";
 const models={q:{mean:[-1.1447409085247102,2.74516779281601],scale:[0.7986976646797674,0.12434182752081109],coef:[0.5864869170053039,0.0025475688666684857],intercept:-1.1757018586303367},w:{mean:[-0.49735376824352295,2.74516779281601],scale:[0.8846714106392599,0.12434182752081109],coef:[0.5707958649509598,-0.06429892695904937],intercept:-0.6125922530181737}};
 const rules={q:{fixed2:[null,null,2],gate_fixed2:[.4019358742507798,null,2],gate_adaptive_mean1:[.4019358742507798,.1049000684962902,3]},w:{fixed2:[null,null,2],gate_fixed2:[.5330760760632851,null,2],gate_adaptive_mean2:[.5330760760632851,.1626933389618684,3]}};
 const primary={q:"gate_adaptive_mean1",w:"gate_fixed2"};
 const sum=a=>a.reduce((s,x)=>s+x,0);
 function cal(raw,n,m){raw=Math.max(1e-7,Math.min(1-1e-7,raw));const x=[Math.log(raw/(1-raw)),Math.log(n)];return 1/(1+Math.exp(-(m.intercept+sum(x.map((v,i)=>m.coef[i]*(v-m.mean[i])/m.scale[i])))));}
 function predict(d){
  const policies={q:Object.fromEntries(Object.keys(rules.q).map(k=>[k,[]])),w:Object.fromEntries(Object.keys(rules.w).map(k=>[k,[]]))};
  const out={version,status:"skip",reason:null,axis:null,policies};
  if(typeof d.eligible!=="boolean")throw Error("eligible must be boolean");
  if(!d.eligible){out.reason="race_ineligible";return out;}
  const hs=[...d.horses].sort((a,b)=>a.no-b.no),n=hs.length;
  if(n<12||n>18||new Set(hs.map(h=>h.no)).size!==n||hs.some(h=>!Number.isInteger(h.no)||h.no<1||h.no>18||!Number.isFinite(h.odds)||h.odds<1))throw Error("invalid field/odds");
  if(d.axis_no==null||d.axis_cal==null){out.reason="axis_abstain";return out;}
  const ai=hs.findIndex(h=>h.no===d.axis_no),ac=d.axis_cal;
  if(ai<0||!Number.isFinite(ac)||ac<0||ac>1)throw Error("invalid axis");
  const odds=hs.map(h=>h.odds),pop=1+odds.filter(o=>o<odds[ai]).length;
  if(pop>6||odds.filter(o=>o<=odds[ai]).length>6||ac<.5){out.reason="axis_gate";return out;}
  const inv=odds.map(o=>1/o),den=sum(inv),p=inv.map(v=>v/den),Q=Array.from({length:n},()=>Array(n).fill(0)),W=Array.from({length:n},()=>Array(n).fill(0)),pairs=[];
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){Q[i][j]=p[i]*p[j]/(1-p[i])+p[j]*p[i]/(1-p[j]);pairs.push({i,j,prod:odds[i]*odds[j]});}
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(i!==j)for(let k=0;k<n;k++)if(k!==i&&k!==j){
    const t=p[i]*p[j]/(1-p[i])*p[k]/(1-p[i]-p[j]);for(const [a,b] of [[i,j],[i,k],[j,k]])W[Math.min(a,b)][Math.max(a,b)]+=t;
  }
  const ap=pairs.filter(z=>z.i===ai||z.j===ai),q=sum(ap.map(z=>Q[z.i][z.j])),w=sum(ap.map(z=>W[z.i][z.j]))/2,p2=cal(q,n,models.q),p3=cal(w,n,models.w);
  out.axis={pop,p_win_raw:p[ai],p2_research:p2,p3_research:p3};out.status="evaluated";
  const rows=ap.map(z=>({opp:hs[z.i===ai?z.j:z.i].no,rank:1+pairs.filter(a=>a.prod<z.prod).length,q:Q[z.i][z.j]/q*p2,w:W[z.i][z.j]/w*p3})).filter(z=>z.rank<=30);
  for(const [t,pa] of [["q",p2],["w",p3]]){
    const ordered=[...rows].sort((a,b)=>Math.round(b[t]*1e12)-Math.round(a[t]*1e12)||a.opp-b.opp);
    for(const [key,[gate,cut,cap]] of Object.entries(rules[t]))if(gate===null||pa>=gate)policies[t][key]=ordered.slice(0,cap).filter(z=>cut===null||z[t]>=cut).map(z=>({opp:z.opp,joint_p:z[t],pair_rank:z.rank}));
  }
  return out;
 }
 return Object.freeze({version,primary:Object.freeze(primary),predict});
}
root.RSAFrozenPartner60V1=frozen60();
})(typeof window==='object'?window:globalThis);
