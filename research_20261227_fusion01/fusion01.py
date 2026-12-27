"""Chronological feature-block dropout pooling of exact trio probabilities."""
import argparse,json,sys
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from scipy.special import softmax
from sklearn.preprocessing import StandardScaler
ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'research_20261227_lci04'))
import lci04 as prior
lc=prior.lc;pos=prior.pos;asc=prior.asc;db02=prior.db02;trio=prior.trio
BLOCKS={'A':['aq','gap','history'],'M':['mq'],'L':['lci_A'],'P':[k for k in pos.C if k not in pos.B1]}
Q=prior.S2['Q']
assert set(sum(BLOCKS.values(),[]))==set(Q) and len(sum(BLOCKS.values(),[]))==len(Q)
EXPERTS=['Q','X_A','X_M','P0','X_P']
COLS={'Q':Q,'X_A':[k for k in Q if k not in BLOCKS['A']],'X_M':[k for k in Q if k not in BLOCKS['M']],
      'P0':prior.S2['P0'],'X_P':[k for k in Q if k not in BLOCKS['P']],'I':prior.S2['I']}
PRIOR=np.array([.5,.125,.125,.125,.125])
SUMMARY=EXPERTS+['I','B','W','M']
def fit(d,hi):
    tr=d[d.year.between(2023,hi)]
    groups=[g for _,g in tr.groupby('race_id',sort=False)]
    orders=[np.argsort(g.finish.to_numpy())[:3] for g in groups]
    model={}
    for k,cols in COLS.items():
        s=StandardScaler().fit(tr[cols]);b=trio.fit_pl_fast([s.transform(g[cols]) for g in groups],orders)
        model[k]=(s,b)
    return model,{'races':len(groups),'horses':len(tr)}

def score(g,model):
    c,I=trio.set_design(len(g));dist={};weights={}
    for k,(s,b) in model.items():
        w=softmax(s.transform(g[COLS[k]])@b)
        weights[k]=w;dist[k]=asc.probs(w,3)[0]
    check_dist(dist)
    return c,I,dist,weights

def check_dist(d):
    assert all(np.all(np.isfinite(v)) and np.all(v>0) and abs(v.sum()-1)<1e-8 for v in d.values())

def pool(p,w):
    w=np.asarray(w)
    if len(w)!=len(EXPERTS) or (w<-1e-10).any() or abs(w.sum()-1)>1e-8:raise ValueError('invalid simplex')
    return sum(q*p[k] for q,k in zip(w,EXPERTS))

def objective(w,actual):
    prob=actual@w
    if np.any(prob<=0):return 1e50,np.ones_like(w)*1e50
    return -np.log(prob).sum()+2*((w-PRIOR)**2).sum(),-(actual/prob[:,None]).sum(axis=0)+4*(w-PRIOR)

def train_pool(actual):
    assert len(actual)>0 and actual.shape[1]==len(EXPERTS) and np.all(actual>0)
    r=minimize(lambda w:objective(w,actual),PRIOR,jac=True,bounds=[(0,1)]*len(EXPERTS),
               constraints=[{'type':'eq','fun':lambda w:w.sum()-1,'jac':lambda w:np.ones_like(w)}],method='SLSQP',
               options={'ftol':1e-11,'maxiter':1000})
    if not r.success:raise RuntimeError(r.message)
    w=np.maximum(r.x,0);w=w/w.sum()
    assert objective(w,actual)[0]<=objective(PRIOR,actual)[0]+1e-7
    return w

def actual_index(g,c):
    target=np.sort(np.flatnonzero(g.finish.to_numpy()<=3))
    assert len(target)==3
    return int(np.flatnonzero(np.all(c==target,axis=1))[0])

def prepare(a):
    h,audit=lc.prepare(a);hist=pos.history_source(a.umade)
    hh=hist[['rid','regkey','surface','date','front','advance']].rename(columns={'rid':'id','regkey':'position_reg','surface':'position_surface','date':'position_date'})
    h=h.merge(hh,on='id',how='left',validate='one_to_one');matched=h.position_reg.notna()
    assert (h.loc[matched,'position_reg']==h.loc[matched,'reg']).all() and (h.loc[matched,'position_surface']==h.loc[matched,'surface']).all() and (h.loc[matched,'position_date']==h.loc[matched,'date']).all()
    h=prior.pair_features(lc.features(h));grade,ga=lc.graded_only(h,a.db)
    p,s1=prior.stage1(h,grade)
    d,da=db02.join(a.db,a.master,a.ability);raw,oa=asc.load(a.db,a.archive,a.master)
    d['axis']=d.race_id.map(raw.drop_duplicates('race_id').set_index('race_id').axis).fillna(0).astype(int)
    d['regkey']=d.horse_name.map(asc.norm)+'|'+(d.year-d.age).astype(int).astype(str);d['m3Rank']=d.m3_rank
    d=pos.features(d,hist)
    ext=p[['race_id','horse_no','A','B',*prior.FEATURES,'pair_supported']].rename(columns={'A':'lci_A','B':'lci_B'})
    d=d.merge(ext,on=['race_id','horse_no'],how='inner',validate='one_to_one')
    d=d[d.groupby('race_id').horse_no.transform('size')==d.field].copy()
    d['lci_x_adv']=d.lci_A*d.advance;d['delta_B']=d.lci_B-d.lci_A
    meta={'audit':audit,'grade':ga,'ability':da,'axis':oa,'races':int(d.race_id.nunique()),'horses':len(d),'ordinary_lci_mae':s1['final']['A']['mae'],'position_identity_rows':int(matched.sum())}
    return d,meta

def run(d):
    old,old_meta=fit(d,2023)
    inputs=[]
    for _,g in d[d.year==2024].groupby('race_id',sort=False):
        c,I,p,_=score(g,old);i=actual_index(g,c);inputs.append([p[k][i] for k in EXPERTS])
    a=np.array(inputs);w=train_pool(a)
    validation={'2023_training':old_meta,'2024_meta_training_races':len(a),'prior_weights':dict(zip(EXPERTS,PRIOR.tolist())),
        'fitted_weights':dict(zip(EXPERTS,w.tolist())),
        'meta_train_nll':{**{k:float(-np.log(a[:,i]).mean()) for i,k in enumerate(EXPERTS)},'B':float(-np.log(a@PRIOR).mean()),'W':float(-np.log(a@w).mean())}}
    print('2024 weights',validation,flush=True)
    mod,meta=fit(d,2024);allrows=[];fixed=[];shadow=[];match_error=0.;posterior_shift=[];qb_overlap=[]
    for _,g in d[d.year>=2025].groupby('race_id',sort=False):
        c,I,p,weights=score(g,mod)
        p['B']=pool(p,PRIOR);p['W']=pool(p,w)
        init=sum(wi*weights[k] for wi,k in zip(w,EXPERTS))
        p['M']=asc.match_marginal(p['W']@I,3,init)
        match_error=max(match_error,float(np.max(np.abs((p['W']-p['M'])@I))))
        check_dist(p)
        yy=g.finish.to_numpy()<=3;holes=yy&(g.popularity.to_numpy()>=6);i=actual_index(g,c)
        row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'n':len(g),'holes':int(holes.sum())}
        for k,v in p.items():
            m=v@I;ix=np.argsort(-m,kind='stable')
            row[k+'_brier']=float(np.mean((m-yy)**2));row[k+'_top3']=int(yy[ix[:3]].sum());row[k+'_hole']=int(holes[ix[:4]].sum());row[k+'_trio_nll']=-float(np.log(v[i]))
        allrows.append(row)
        ax=int(g.axis.iloc[0]);sh=int(np.argmax(p['Q']@I))
        if ax:
            j=int(np.flatnonzero(g.horse_no.to_numpy()==ax)[0]);fixed.append(pos.context(g,c,p,j,'fixed'))
            mask=(c==j).any(axis=1);z=np.array([p[k][mask].sum() for k in EXPERTS]);posterior=w*z/(w@z)
            posterior_shift.append(np.abs(posterior-w).sum()/2)
            x=pos.candidate_sets(c,p['Q'],j)[4];y=pos.candidate_sets(c,p['W'],j)[4]
            qb_overlap.append(len(set(x)&set(y)))
        shadow.append(pos.context(g,c,p,sh,'shadow'))
    f=pd.DataFrame(fixed);s=pd.DataFrame(shadow);r=pd.DataFrame(allrows)
    def fixed_sum(z):
        hit=z[z.axis_event==1];hole=hit[hit.hole_event==1]
        o={'races':len(z),'axis_events':len(hit),'hole_events':len(hole),'hole_n':int(hole.hole_n.sum())}
        for k in SUMMARY:
            o[k]={c:int(z[k+'_'+c].sum()) for c in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole','union_partner']}
            for c in ['cond_nll','axis_nll','cond_brier']:o[k][c]=pos.mean(z[k+'_'+c])
        for k in ['Q','B','I','M']:
            o['W_minus_'+k]={'cand_hole':pos.ratio_ci(hole,hole.W_cand_hole-hole[k+'_cand_hole'],'hole_n'),
                             'cond_nll':trio.interval(hit,hit.W_cond_nll-hit[k+'_cond_nll'],.975) if len(hit) else None,
                             'axis_nll':trio.interval(z,z.W_axis_nll-z[k+'_axis_nll'],.975) if len(z) else None}
        return o
    def full_sum(z):
        o={'races':len(z),'n':int(z.n.sum()),'holes':int(z.holes.sum())}
        for k in SUMMARY:o[k]={'brier':float(z[k+'_brier'].mean()),'top3':int(z[k+'_top3'].sum()),'hole':int(z[k+'_hole'].sum()),'trio_nll':float(z[k+'_trio_nll'].mean())}
        for k in ['Q','B','I','M']:
            o['W_minus_'+k]={'trio_nll':trio.interval(z,z.W_trio_nll-z[k+'_trio_nll'],.975),
                             'hole':pos.ratio_ci(z,z.W_hole-z[k+'_hole'],'holes'),
                             'brier':trio.interval(z,z.W_brier-z[k+'_brier'],.975)}
        return o
    o={'validation':validation,'final_training':meta,'fixed':fixed_sum(f),'shadow':fixed_sum(s),'all':full_sum(r),
      'match_error':match_error,'mean_axis_posterior_weight_total_variation':float(np.mean(posterior_shift)),'mean_same_top4_Q_W':float(np.mean(qb_overlap)),
      **{str(y):{'fixed':fixed_sum(f[f.year==y]),'shadow':fixed_sum(s[s.year==y]),'all':full_sum(r[r.year==y])} for y in [2025,2026]}}
    z=o['fixed'];t=o['all']
    o['gate']=bool(z['axis_events']>=50 and z['hole_events']>=30 and t['races']>=100 and t['n']>=1000
        and all(z['W_minus_'+b]['cand_hole']['CI'][0]>0 and all(o[str(y)]['fixed']['W']['cand_hole']>=o[str(y)]['fixed'][b]['cand_hole'] for y in [2025,2026]) for b in ['Q','B'])
        and all(z['W'][c]>=max(z[k][c] for k in ['Q','B','I']) for c in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole'])
        and all(z['W'][c]<=min(z[k][c] for k in ['Q','B','I']) for c in ['cond_nll','axis_nll','cond_brier'])
        and t['W']['brier']<=min(t[k]['brier'] for k in ['Q','B','I']) and t['W']['hole']>=max(t[k]['hole'] for k in ['Q','B','I']))
    return o

def main():
    ap=argparse.ArgumentParser()
    for k in ['db','master','ability','history','laps','umade','archive','output']:ap.add_argument('--'+k,required=True)
    ap.add_argument('--results',nargs=2,required=True);a=ap.parse_args()
    d,meta=prepare(a);print('prepared',meta['races'],meta['horses'],flush=True)
    o=run(d)
    old=json.loads((ROOT/'research_20261227_lci04/results.json').read_text())
    diff={}
    for k in ['P0','Q','I']:
        x=old['stage2']['fixed'][k];y=o['fixed'][k]
        assert all(x[c]==y[c] for c in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole','union_partner'])
        diff[k]=abs(x['cond_nll']-y['cond_nll'])
        assert diff[k]<1e-10
        assert abs(old['stage2']['all'][k]['brier']-o['all'][k]['brier'])<1e-10
    print('fixed',o['fixed'],flush=True);print('all',o['all'],flush=True)
    out={'source':meta,'prior_control_cond_nll_differences':diff,'results':o,'historical_gate':o['gate'],'production_gate':False}
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
if __name__=='__main__':main()
