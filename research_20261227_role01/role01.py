"""Research-only partner decision separation; preserves fixed external axis and Q probabilities."""
import argparse,copy,datetime as dt,itertools,json,sys
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from scipy.special import expit,softmax
ROOT=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(ROOT/'research_20261227_fusion01'),str(ROOT/'research_20261227_forward01')]
import fusion01 as f
import forward01 as fw
pos=f.pos
MODELS=['Q','XA','A3','R3']
def check(p,msg):fw.check(bool(p),msg)
def model_spec(s,b,cols):return fw.feature_spec(s,b,cols)
def fit(d,end):
    d=d[d.year.between(2023,end)].copy()
    mods,meta=f.fit(d,end)
    h=d[d.finish<=3];y=(h.popularity>=6).astype(int)
    check(len(h)==3*meta['races'] and len(set(y))==2,'invalid teacher')
    sc=StandardScaler().fit(h[f.Q]);m=LogisticRegression(C=.25,solver='lbfgs',max_iter=2000,tol=1e-10).fit(sc.transform(h[f.Q]),y)
    check(m.n_iter_.max()<2000,'role head convergence')
    return {'q':model_spec(*mods['Q'],f.Q),'xa':model_spec(*mods['X_A'],f.COLS['X_A']),
            'head':{**model_spec(sc,m.coef_[0],f.Q),'intercept':float(m.intercept_[0])},
            'training':{**meta,'start':2023,'end':end,'show_horses':len(h),'hole_show_horses':int(y.sum()),'constant_hole_rate':float(y.mean())}}
def distribution(g,m):
    c,I=f.trio.set_design(len(g));p={}
    for k in ['q','xa']:
        spec=m[k];p[k]=f.asc.probs(softmax(fw.z(g,spec)@spec['coef']),3)[0]
    f.check_dist(p)
    s=m['head'];r=expit(fw.z(g,s)@s['coef']+s['intercept'])
    check(np.all(np.isfinite(r)) and np.all((r>=0)&(r<=1)),'invalid head')
    return c,p,r
def pick(c,p,r,a):
    ix,q,cond,mar,top4,_,_=pos.candidate_sets(c,p['q'],a)
    _,_,_,ma,ta,_,_=pos.candidate_sets(c,p['xa'],a)
    pairs=c[ix][c[ix]!=a].reshape(-1,2)
    others=np.array([i for i in range(len(mar)) if i!=a and i not in top4[:3]])
    h=mar*r
    picks={'Q':top4,'XA':ta,'A3':np.r_[top4[:3],others[np.argmax(ma[others])]],'R3':np.r_[top4[:3],others[np.argmax(h[others])]]}
    check(all(len(set(s))==4 and a not in s for s in picks.values()),'four distinct nonaxis candidates')
    check(np.all(h<=mar+1e-12),'hole score bounds')
    return q,pairs,cond,mar,h,picks
def info(g,m,a):
    c,p,r=distribution(g,m);q,pairs,cond,mar,h,picks=pick(c,p,r,a)
    nums=g.horse_no.to_numpy()
    return {'axis_show_Q_research':q,'partner_prob_Q':[{'horse_no':int(nums[i]),'p_given_axis':float(mar[i]),'hole_label_given_show':float(r[i]),'hole_priority_proxy':float(h[i])} for i in range(len(nums)) if i!=a],
        'all_pair_prob_Q':[{'horses':nums[pr].tolist(),'p_given_axis':float(pp)} for pr,pp in zip(pairs,cond)],
        'models':{k:{'partner4':nums[v].tolist(),'formation6':[sorted(pair) for pair in itertools.combinations(nums[v].tolist(),2)],
                      'formation_mass_Q':float(cond[np.isin(pairs,v).all(axis=1)].sum())} for k,v in picks.items()}}
def outcomes(pred,axis,top,holes):
    hit=axis in top;partners=top-{axis} if hit else set();holes=holes&partners
    return {'axis_event':int(hit),'hole_event':int(bool(holes)),'hole_n':len(holes),'models':{k:{'cand_hole':len(set(s['partner4'])&holes),'cand_partner':len(set(s['partner4'])&partners),
        'form_hit':int(hit and partners<=set(s['partner4'])),'form_hole':int(bool(holes) and partners<=set(s['partner4'])),'mass':s['formation_mass_Q']} for k,s in pred['models'].items()}}
def summary(rows):
    res=[r for r in rows if r.get('state','resolved')=='resolved']
    o={'races':len(res),'excluded':len(rows)-len(res),'axis_events':sum(r['axis_event'] for r in res),'hole_events':sum(r['hole_event'] for r in res),'hole_n':sum(r['hole_n'] for r in res),'models':{}}
    if not res:return {**o,'sample_floor_met':False}
    for k in MODELS:
        o['models'][k]={c:sum(r['models'][k][c] for r in res) for c in ['cand_hole','cand_partner','form_hit','form_hole']}
        o['models'][k]['mean_formation_mass_Q']=float(np.mean([r['models'][k]['mass'] for r in res]))
    df=pd.DataFrame([{**{k:v for k,v in r.items() if k!='models'},**{k+'_'+c:v for k,s in r['models'].items() for c,v in s.items()}} for r in res])
    holes=df[df.hole_event==1]
    o['contrasts']={k:pos.ratio_ci(holes,holes.R3_cand_hole-holes[k+'_cand_hole'],'hole_n') for k in ['Q','A3']}
    o['sample_floor_met']=o['axis_events']>=50 and o['hole_events']>=30
    return o
def check_model(m):
    check(m['schema']=='role01-model-v1' and m['model_sha256']==fw.digest({k:v for k,v in m.items() if k!='model_sha256'}),'model digest')
    check(m['training']['end']==2024 and m['training']['start']==2023,'model span')
    for k,cols in [('q',f.Q),('xa',f.COLS['X_A']),('head',f.Q)]:
        s=m[k];check(s['cols']==cols,'column mismatch')
        check(all(len(s[i])==len(cols) and np.isfinite(s[i]).all() for i in ['mean','scale','coef']) and min(s['scale'])>0,'model dimensions')
    check(np.isfinite(m['head']['intercept']),'head intercept')
def validate(x):
    # Extend exact FORWARD01 input allowlist by one feature per horse and LCI provenance.
    check(x['schema']=='role01-input-v1','schema')
    y=copy.deepcopy(x);y['schema']='forward01-input-v1'
    lc=y['origin'].pop('lci_model_sha256');par=y['origin'].pop('lci_parity_audit_sha256')
    check(fw.is_sha(lc) and (par is None or fw.is_sha(par)),'LCI source hashes')
    check(1200<=y['race']['distance']<=2500,'distance scope')
    vals={h['horse_no']:h.pop('lci_A') for h in y['horses']}
    check(all(isinstance(v,(float,int)) and not isinstance(v,bool) and np.isfinite(v) for v in vals.values()),'LCI numeric')
    g=fw.prepare_input(y);g['lci_A']=g.horse_no.map(vals)
    return g
def make(x,m):
    check_model(m);g=validate(x);a=int(np.flatnonzero(g.horse_no.to_numpy()==x['axis']['horse_no'])[0])
    return info(g,m,a)
def forecast(x,m,now):
    check(x['race']['date']>='2027-01-01' and now.tzinfo is not None,'scope')
    check(fw.timestamp(x['origin']['captured_at'])<=now<fw.timestamp(x['race']['post_at']),'not pre-start')
    s={'schema':'role01-snapshot-v1','research_only':True,'production_impact':False,'clock_proof':'local_only','created_at':now.isoformat(),'model_sha256':m['model_sha256'],'input':x,'prediction':make(x,m)}
    s['snapshot_sha256']=fw.digest(s);return s
def settle(s,r,m):
    check(s['schema']=='role01-snapshot-v1' and s['research_only'] is True and s['production_impact'] is False and s['snapshot_sha256']==fw.digest({k:v for k,v in s.items() if k!='snapshot_sha256'}),'snapshot digest')
    x=s['input'];check(s['model_sha256']==m['model_sha256'],'model mismatch')
    check(x['race']['date']>='2027-01-01' and fw.timestamp(x['origin']['captured_at'])<=fw.timestamp(s['created_at'])<fw.timestamp(x['race']['post_at']),'not prospective')
    check(fw.digest(make(x,m))==fw.digest(s['prediction']),'payload altered')
    check(set(r)=={'race_id','date','status','horses'} and r['race_id']==x['race']['race_id'] and r['date']==x['race']['date'],'result identity')
    b={'race_id':r['race_id'],'date':r['date'],'snapshot_sha256':s['snapshot_sha256'],'model_sha256':m['model_sha256'],'certified':False}
    hs=r['horses'];n=len(x['horses']);expected={h['horse_no']:f.asc.norm(h['horse_name']) for h in x['horses']}
    if r['status']!='normal':return {**b,'state':'excluded','reason':'non-normal'}
    check(all(set(h)=={'horse_no','horse_name','finish','popularity'} for h in hs),'result fields')
    actual={h['horse_no']:f.asc.norm(h['horse_name']) for h in hs}
    if len(hs)!=n or actual!=expected or any(type(h['finish']) is not int or type(h['popularity']) is not int for h in hs) or sorted(h['finish'] for h in hs)!=list(range(1,n+1)) or sorted(h['popularity'] for h in hs)!=list(range(1,n+1)):
        return {**b,'state':'excluded','reason':'roster, tie or invalid result/popularity'}
    return {**b,'state':'resolved',**outcomes(s['prediction'],x['axis']['horse_no'],{h['horse_no'] for h in hs if h['finish']<=3},{h['horse_no'] for h in hs if h['popularity']>=6})}
def dev_and_freeze(a):
    d,meta=f.prepare(a)
    # No 2025/26 scoring, labels or model selection beyond strict historical joins.
    d=d[d.year.between(2023,2024)].copy()
    old=fit(d,2023);rows=[];y=[];p=[]
    for _,g in d[d.year==2024].groupby('race_id',sort=False):
        c,dist,r=distribution(g,old)
        show=g.finish.to_numpy()<=3;y.extend((g.popularity.to_numpy()[show]>=6).tolist());p.extend(r[show].tolist())
        ax=int(g.axis.iloc[0])
        if not ax:continue
        ai=int(np.flatnonzero(g.horse_no.to_numpy()==ax)[0])
        pr=info(g,old,ai);rows.append({'date':g.date.iloc[0],**outcomes(pr,ax,set(g.loc[g.finish<=3,'horse_no']),set(g.loc[g.popularity>=6,'horse_no']))})
    y=np.array(y,float);p=np.array(p);base=np.full(len(y),old['training']['constant_hole_rate'])
    def loss(p):return {'brier':float(np.mean((p-y)**2)),'logloss':float(-np.mean(y*np.log(p)+(1-y)*np.log1p(-p)))}
    m=fit(d,2024);m['schema']='role01-model-v1'
    m['source_hashes']={k:fw.filehash(getattr(a,k)) for k in ['db','master','ability','history','laps','umade','archive']}
    m['source_hashes']['results']=[fw.filehash(p) for p in a.results]
    m['model_sha256']=fw.digest(m);check_model(m)
    out={'historical_development_only':True,'2025_26_scored':0,'training_2023':old['training'],'validation_2024':{'races':int(d[d.year==2024].race_id.nunique()),'show_horses':len(y),'hole_show_horses':int(y.sum()),'head':loss(p),'constant':loss(base),'fixed':summary(rows)},
         'final_training':m['training'],'freeze_sha256':m['model_sha256'],'production_gate':False,'certified_prospective_races':0}
    fw.write_new(a.model,m);fw.write_new(a.output,out);print(json.dumps(out,ensure_ascii=False,indent=2),flush=True)
def main():
    ap=argparse.ArgumentParser();sub=ap.add_subparsers(dest='command',required=True)
    p=sub.add_parser('freeze')
    for k in ['db','master','ability','history','laps','umade','archive','model','output']:p.add_argument('--'+k,required=True)
    p.add_argument('--results',nargs=2,required=True)
    p=sub.add_parser('forecast')
    for k in ['input','model','output']:p.add_argument('--'+k,required=True)
    p=sub.add_parser('settle')
    for k in ['snapshot','result','model','output']:p.add_argument('--'+k,required=True)
    p=sub.add_parser('summarize');p.add_argument('--output',required=True);p.add_argument('settled',nargs='+')
    a=ap.parse_args()
    if a.command=='freeze':dev_and_freeze(a)
    elif a.command=='forecast':fw.write_new(a.output,forecast(fw.read(a.input),fw.read(a.model),dt.datetime.now(dt.timezone.utc)))
    elif a.command=='settle':fw.write_new(a.output,settle(fw.read(a.snapshot),fw.read(a.result),fw.read(a.model)))
    else:
        rs=[fw.read(p) for p in a.settled];check(len({r['race_id'] for r in rs})==len(rs) and len({r['model_sha256'] for r in rs})==1,'duplicate/mixed settlement')
        fw.write_new(a.output,{**summary(rs),'certified_prospective_races':0,'production_gate':False})
if __name__=='__main__':main()
