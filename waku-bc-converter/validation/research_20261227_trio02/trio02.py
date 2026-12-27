"""Fixed-axis conditional tail calibration, exact pair probabilities, aggregates only."""
import argparse,json,sys
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.special import softmax,logsumexp
from scipy.optimize import minimize
from sklearn.preprocessing import StandardScaler
ROOT=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(ROOT/'research_20261227_trio01'),str(ROOT/'research_20261227_asc01'),str(ROOT/'research_20261227_db02')]
import trio01
import asc01 as asc
import db02
COLS=['aq','mq','gap','history']
MODS={'T':1,'H':3,'D':5}
def design(d,m3):
    d=d.sort_values(['date','race_id','horse_no']).reset_index(drop=True).copy()
    d['aq']=1-(d['rank']-1)/(d.field-1)
    d['mq']=1-(d[m3]-1)/(d.field-1)
    d['history']=np.log1p(d.ability_hist_n)
    assert np.isfinite(d[COLS]).all().all()
    return d

def fit_base(d,start,end):
    tr=d[d.year.between(start,end)]
    groups=[g for _,g in tr.groupby('race_id',sort=False)]
    s=StandardScaler().fit(tr[COLS])
    b=trio01.fit_pl_fast([s.transform(g[COLS]) for g in groups],[np.argsort(g.finish.to_numpy())[:3] for g in groups])
    return s,b,{'races':len(groups),'horses':len(tr),'coeff':b.tolist()}

def base_prediction(g,model):
    s,b=model[:2]
    logits=s.transform(g[COLS])@b
    p,m=asc.probs(softmax(logits),3)
    c,I=trio01.set_design(len(g))
    rank=np.empty(len(g),int);rank[np.argsort(-logits,kind='stable')]=np.arange(1,len(g)+1)
    if not np.isclose(p.sum(),1,atol=1e-9) or np.any(p<=0):raise ValueError('bad PL probability')
    return p,m,c,rank

def conditional(p,m,c,rank,a):
    mask=np.any(c==a,axis=1)
    ix=np.flatnonzero(mask)
    q=float(m[a]);r=p[ix]/q
    if q<=0 or q>=1 or not np.isclose(r.sum(),1,atol=1e-9):raise ValueError('bad conditional distribution')
    pairs=c[ix][c[ix]!=a].reshape(-1,2)
    h=(rank[pairs]>=6).sum(axis=1)
    logp=np.log(r);i1=(h==1).astype(float);i2=(h==2).astype(float)
    z=np.column_stack([logp,i1,i2,i1*(q-.5),i2*(q-.5)])
    return ix,pairs,r,h,z,q

def oof(d,start,years):
    contexts=[];meta=[]
    for y in years:
        model=fit_base(d,start,y-1);rows=d[d.year==y]
        num=0
        for _,g in rows.groupby('race_id',sort=False):
            p,m,c,rank=base_prediction(g,model);actual=np.sort(np.flatnonzero(g.finish.to_numpy()<=3))
            true_index=int(np.flatnonzero(np.all(c==actual,axis=1))[0])
            for a in actual:
                ix,pairs,r,h,z,q=conditional(p,m,c,rank,int(a));i=int(np.flatnonzero(ix==true_index)[0])
                contexts.append((r,z,i));num+=1
        meta.append({'year':int(y),'train_end':int(y-1),'base_train':model[2],'calibration_contexts':num,'calibration_races':num//3})
    return contexts,meta

def fit_calibration(contexts):
    n=len(contexts);k=max(len(t[0]) for t in contexts)
    lp=np.full((n,k),-np.inf);X=np.zeros((n,k,5));obs=np.empty((n,5));obs_lp=np.empty(n)
    for j,(r,z,i) in enumerate(contexts):
        lp[j,:len(r)]=np.log(r);X[j,:len(r)]=z;obs[j]=z[i];obs_lp[j]=lp[j,i]
    out={}
    for tag,d in MODS.items():
        Z=X[:,:,:d]; O=obs[:,:d]
        def obj(b):
            logits=lp+Z@b
            logden=logsumexp(logits,axis=1)
            w=np.exp(logits-logden[:,None])
            loss=np.sum(logden-obs_lp-O@b)/3+b@b
            grad=(np.einsum('nk,nkd->d',w,Z)-O.sum(axis=0))/3+2*b
            return loss,grad
        sol=minimize(obj,np.zeros(d),jac=True,method='L-BFGS-B',bounds=[(-.75,1.5)]+[(None,None)]*(d-1),options={'maxiter':200,'ftol':1e-11})
        if not sol.success:raise ValueError(sol.message)
        out[tag]=sol.x
    return out

def calibrated(r,z,fit):
    out={'B':r}
    for m,b in fit.items():out[m]=softmax(np.log(r)+z[:,:len(b)]@b)
    for name,p in out.items():
        if not np.isclose(p.sum(),1) or not np.isfinite(p).all() or np.any(p<=0):raise ValueError((name,'normalization'))
    return out

def score_context(g,p,m,c,rank,a,fit,kind):
    ix,pairs,r,h,z,q=conditional(p,m,c,rank,a)
    actual=np.sort(np.flatnonzero(g.finish.to_numpy()<=3))
    ai=int(np.flatnonzero(np.all(c==actual,axis=1))[0])
    hit=a in actual
    hole=actual[(actual!=a)&(g.popularity.to_numpy()[actual]>=6)] if hit else np.array([],int)
    n_hole=len(hole);local=int(np.flatnonzero(ix==ai)[0]) if hit else -1
    row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'n':len(g),'grade':g.grade.iloc[0],'kind':kind,'axis_event':int(hit),'hole_event':int(n_hole>0),'hole_partners':n_hole,'axis_q':q}
    probs=calibrated(r,z,fit)
    for name,pp in probs.items():
        top=np.argsort(-pp,kind='stable')[:6]
        union=np.unique(pairs[top].ravel())
        row[name+'_hit']=int(hit and local in top)
        row[name+'_hole_hit']=int(n_hole>0 and local in top)
        row[name+'_hole_union']=int(np.isin(hole,union).sum())
        row[name+'_any_hole_event']=int(n_hole>0 and np.isin(hole,union).any())
        row[name+'_all_hole_event']=int(n_hole>0 and np.isin(hole,union).all())
        row[name+'_both_partner_event']=int(hit and np.isin(actual[actual!=a],union).all())
        row[name+'_both_partner_hole_event']=int(n_hole>0 and np.isin(actual[actual!=a],union).all())
        row[name+'_union_size']=len(union)
        row[name+'_conditional_mass']=float(pp[top].sum())
        row[name+'_axis_nll']=-float(np.log(max(q*pp[local] if hit else 1-q,1e-15)))
        row[name+'_cond_nll']=-float(np.log(max(pp[local],1e-15))) if hit else np.nan
        row[name+'_hole_prob']=float(pp[local]) if n_hole else np.nan
        mass=np.bincount(h,weights=pp,minlength=3)
        row[name+'_tail_mass']=float(mass[1]+mass[2])
        if hit:
            y=np.eye(3)[h[local]]
            row[name+'_tail_brier']=float(np.sum((mass-y)**2))
            row['actual_tail']=int(h[local]>0)
        else:
            row[name+'_tail_brier']=np.nan;row['actual_tail']=np.nan
    return row

def evaluate(d,base,fit,lo,hi):
    rows=[]
    for _,g in d[d.year.between(lo,hi)].groupby('race_id',sort=False):
        p,m,c,rank=base_prediction(g,base)
        a=int(g.axis.iloc[0])
        if a:
            fixed=int(np.flatnonzero(g.horse_no.to_numpy()==a)[0]);rows.append(score_context(g,p,m,c,rank,fixed,fit,'fixed'))
        shadow=int(np.argmin(rank));rows.append(score_context(g,p,m,c,rank,shadow,fit,'shadow'))
        for a in np.flatnonzero(g.finish.to_numpy()<=3):rows.append(score_context(g,p,m,c,rank,int(a),fit,'hypothetical'))
    return pd.DataFrame(rows)

def ci(d,delta,level=.975):
    if not len(d):return None
    return trio01.interval(d,delta,level)
def mean(s):return float(s.mean()) if s.notna().any() else None

def report(r):
    h=r[r.hole_event==1];a=r[r.axis_event==1]
    out={'contexts':len(r),'axis_events':len(a),'hole_events':len(h),'hole_partners':int(r.hole_partners.sum()),'days':r.date.nunique(),'avg_axis_q':mean(r.axis_q),'actual_axis_rate':mean(r.axis_event)}
    for m in ['B','T','H','D']:
        x={k:int(r[m+'_'+k].sum()) for k in ['hit','hole_hit','hole_union','any_hole_event','all_hole_event','both_partner_event','both_partner_hole_event']}
        x.update({'hole_exact_rate':x['hole_hit']/len(h) if len(h) else None,'hole_union_rate':x['hole_union']/out['hole_partners'] if out['hole_partners'] else None,'conditional_hit_rate':x['hit']/len(a) if len(a) else None})
        x.update({k:mean(r[m+'_'+k]) for k in ['axis_nll','cond_nll','hole_prob','union_size','tail_brier']})
        x['conditional_mass']=mean(a[m+'_conditional_mass'])
        x['conditional_ECE']=trio01.ece(a[m+'_conditional_mass'],a[m+'_hit']) if len(a) else None
        x['tail_mass']=mean(a[m+'_tail_mass']);x['actual_tail_rate']=mean(a.actual_tail)
        out[m]=x
    for m,b in [('T','B'),('H','T'),('D','T'),('D','H')]:
        out[m+'_minus_'+b]={'hole_rate':ci(h,h[m+'_hole_hit']-h[b+'_hole_hit']),'conditional_NLL':ci(a,a[m+'_cond_nll']-a[b+'_cond_nll']),'axis_NLL':ci(r,r[m+'_axis_nll']-r[b+'_axis_nll'])}
    return out

def gate(o,m):
    f=o['final']['fixed'];delta=f[m+'_minus_T']['hole_rate']
    if not (f['axis_events']>=50 and f['hole_events']>=30 and delta is not None and delta['CI'][0]>0):return False
    if not all(o[str(y)]['fixed'][m]['hole_hit']>=o[str(y)]['fixed']['T']['hole_hit'] for y in [2025,2026]):return False
    refs=['B','T']+(['H'] if m=='D' else [])
    return bool(all(f[m][k]>=max(f[b][k] for b in refs) for k in ['hit','hole_hit','hole_union']) and all(f[m][k]<=min(f[b][k] for b in refs) for k in ['cond_nll','axis_nll']) and f[m]['conditional_ECE']<=min(f[b]['conditional_ECE'] for b in refs)+.01)

def run(d,start,corrected):
    calibration,meta=oof(d,start,[2024] if corrected else list(range(2019,2025)))
    base=fit_base(d,start,2024);fit=fit_calibration(calibration)
    r=evaluate(d,base,fit,2025,2026)
    def panels(v):return {k:report(v[v.kind==k]) for k in ['fixed','shadow','hypothetical']}
    out={'base_final':base[2],'calibration_oof':meta,'final_coeffs':{k:v.tolist() for k,v in fit.items()},'final':panels(r),'2025':panels(r[r.year==2025]),'2026':panels(r[r.year==2026])}
    if not corrected:
        n=sum(x['calibration_contexts'] for x in meta if x['year']<=2021)
        va_fit=fit_calibration(calibration[:n]);va_base=fit_base(d,start,2021)
        va=evaluate(d,va_base,va_fit,2022,2024)
        out['validation']=panels(va);out['validation_model']={'base':va_base[2],'coeffs':{k:v.tolist() for k,v in va_fit.items()}}
    out['gates']={m:gate(out,m) for m in ['H','D']}
    return out

def main():
    a=argparse.ArgumentParser()
    for k in ['db','archive','master','ability','output']:a.add_argument('--'+k,required=True)
    a=a.parse_args()
    raw,old_audit=asc.load(a.db,a.archive,a.master)
    d=design(raw,'m3Rank')
    print('old audit',old_audit,flush=True)
    old=run(d,2017,False);print('old fixed final',old['final']['fixed'],flush=True)
    c,ca=db02.join(a.db,a.master,a.ability)
    ax=raw.drop_duplicates('race_id').set_index('race_id').axis
    c['axis']=c.race_id.map(ax).fillna(0).astype(int)
    # Both joins validate every runner against the same canonical DB. Verify axis number is in the resulting complete field.
    assert all((g.axis.iloc[0]==0 or g.axis.iloc[0] in g.horse_no.to_numpy()) for _,g in c.groupby('race_id'))
    c=design(c,'m3_rank')
    corrected=run(c,2023,True);print('corrected fixed final',corrected['final']['fixed'],flush=True)
    out={'old_audit':old_audit,'corrected_audit':ca,'old_archive':old,'corrected_archive':corrected,'production_gate':False,'historical_gate':{m:bool(old['gates'][m] and corrected['gates'][m]) for m in ['H','D']},'note':'current prospective parity and saved independent predictions absent; no deployment'}
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    print('done',flush=True)
if __name__=='__main__':main()
