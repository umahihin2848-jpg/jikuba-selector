"""Historical individual clock normalization vs frozen Ability/M3. Aggregates only."""
import argparse,json,sys
from pathlib import Path
from collections import defaultdict
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import OneHotEncoder,StandardScaler
from sklearn.linear_model import Ridge,LogisticRegression
from sklearn.pipeline import make_pipeline
base=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(base/'research_20261227_td01'),str(base/'research_20261227_db02')]
import td01
import db02

HIST=['nclock','mean_finish','mean_resid','mean_class','mean_dist']
SC=['R','H','C']
COLS=HIST+[f'speed_{m}_{t}' for m in SC for t in ('mean','q75')]

def performance_score(par,clock,distance,track):
    # Slow-clock residual positive, so add a correction to par-minus-time performance.
    return par-clock*1000/distance+track

def clock_history(rr,h):
    # TD01 historical verified N01 race w/ earlier observed races; no grade-only unmatched fallback.
    r=rr[['rid','residual','win_sec','cls','high','all','nh','na','dist']].rename(columns={'rid':'race_id','all':'corr_all','na':'n_all','dist':'distance_r'})
    h=h[h.na.gt(0)].merge(r,on='race_id',how='inner',validate='many_to_one')
    h=h[h.residual.notna() & h.n_all.gt(0)&h.distance.eq(h.distance_r)&h.clock_s.gt(0)].copy()
    h['par']=h.win_sec*1000/h.distance-h.residual
    for m,track in [('R',0),('H',h.high),('C',h.corr_all)]:
        h['actual_'+m]=performance_score(h.par,h.clock_s,h.distance,track)
    if not np.isfinite(h[['actual_R','actual_H','actual_C']]).all().all():raise ValueError('invalid historical clock')
    # Complete races inherited from verified h; require field matches after join
    counts=h.groupby('race_id').id.transform('size')
    h=h[counts==h.field].sort_values(['date','race_id','num']).reset_index(drop=True)
    audit={'eligible_clock_races':int(h.race_id.nunique()),'eligible_clock_runs':len(h),'earliest':str(h.date.min()),'latest':str(h.date.max()),'high_earlier_races':int(h[h.nh.gt(0)].race_id.nunique()),'by_year':{str(k):{'races':int(g.race_id.nunique()),'horses':len(g)} for k,g in h.groupby('year')},'mean_abs_all_correction':float(h.drop_duplicates('race_id').corr_all.abs().mean()),'mean_abs_high_correction':float(h.drop_duplicates('race_id').high.abs().mean())}
    return h,audit

def summaries(prior,distance):
    a=[v for v in prior if abs(v[0]-distance)<=400][-8:]
    n=len(a);neutral=[0,.5,0,np.nan,np.nan]+[np.nan]*6
    if not n:return neutral
    v=np.array(a,float)
    out=[n,v[:,1].mean(),v[:,2].mean(),v[:,3].mean(),v[:,0].mean()]
    if n<2:return out+[np.nan]*6
    w=np.arange(1,n+1,dtype=float)
    for j in [4,5,6]:
        out.extend([float(w@v[:,j]/w.sum()),float(np.quantile(v[:,j],.75))])
    return out

def features(target,h):
    t=target.sort_values(['date','race_id','horse_no']).reset_index(drop=True).copy()
    byhist={k:g for k,g in h.groupby('date',sort=False)};bytarget={k:g for k,g in t.groupby('date',sort=False)}
    state=defaultdict(list);out=np.zeros((len(t),len(COLS)))
    for date in sorted(set(byhist)|set(bytarget)):
        if date in bytarget:
            for x in bytarget[date].itertuples():out[x.Index]=summaries(state[(x.reg,x.surface)],x.distance)
        if date in byhist:
            for x in byhist[date].itertuples():
                state[(x.reg,x.surface)].append([x.distance,x.performance,x.y,x.cls,x.actual_R,x.actual_H,x.actual_C])
    t[COLS]=out
    return t

def blockci(r,delta,level=.983333333333):
    a=r.assign(delta=delta).groupby('date').delta.agg(['sum','count']).to_numpy()
    rng=np.random.default_rng(2712);idx=rng.integers(len(a),size=(5000,len(a)))
    b=a[idx,0].sum(axis=1)/a[idx,1].sum(axis=1)
    return [float(delta.mean()),*np.quantile(b,[(1-level)/2,1-(1-level)/2]).tolist()]

def stage1(h):
    # Target teacher is a measured clock corrected by a proxy; not a direct biological ability measurement.
    t=features(h.rename(columns={'num':'horse_no'}),h)
    num=['distance','field','age','cls']+HIST; cat=['venue','surface','going']
    models={'P':num,**{m:num+[f'speed_{m}_mean',f'speed_{m}_q75'] for m in SC}}
    def run(end,start,last):
        tr=t[t.year.between(2017,end)];te=t[t.year.between(start,last)].copy()
        for m,cs in models.items():
            pipe=make_pipeline(ColumnTransformer([('num',make_pipeline(SimpleImputer(strategy='median'),StandardScaler()),cs),('cat',OneHotEncoder(handle_unknown='ignore'),cat)]),Ridge(alpha=20,solver='lsqr'))
            pipe.fit(tr[cs+cat],tr.actual_C);te['pred_'+m]=pipe.predict(te[cs+cat])
        rows=[]
        for rid,g in te.groupby('race_id'):
            row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'horses':len(g),'supported_race':int((g.nclock>=2).any()),'supported_horses':int((g.nclock>=2).sum())}
            for m in models:
                err=g['pred_'+m]-g.actual_C
                row[m+'_mae']=float(err.abs().mean());row[m+'_mse']=float((err**2).mean())
            rows.append(row)
        return pd.DataFrame(rows),{'train_races':int(tr.race_id.nunique()),'train_horses':len(tr)}
    va,va_meta=run(2022,2023,2024);te,te_meta=run(2024,2025,2026)
    def report(r):
        z={'races':len(r),'horses':int(r.horses.sum()),'supported_races':int(r.supported_race.sum()),'supported_horses':int(r.supported_horses.sum())}
        for m in models:z[m]={'mae':float(r[m+'_mae'].mean()),'rmse':float(np.sqrt(r[m+'_mse'].mean()))}
        for m in ['R','H','P']:z['C_minus_'+m]=blockci(r,r.C_mae-r[m+'_mae'])
        return z
    out={'validation_model':va_meta,'final_model':te_meta,'validation':report(va),'final':report(te),'2025':report(te[te.year==2025]),'2026':report(te[te.year==2026])}
    f=out['final'];out['gate']=bool(f['races']>=100 and f['horses']>=1000 and all(f['C_minus_'+m][2]<0 and all(out[str(y)]['C_minus_'+m][0]<0 for y in [2025,2026]) for m in ['R','H']))
    return out

def stage2(d,h,market):
    u=d.copy()
    u['reg']=u.horse_name.map(db02.normalized)+'|'+(u.year-u.age).astype(int).astype(str)
    u=features(u,h)
    u,base=db02.design(u,market)
    cols=base['B']+HIST
    models={'P':cols,**{m:cols+[f'speed_{m}_mean',f'speed_{m}_q75'] for m in SC}}
    tr=u.year.between(2023,2024);q=u[u.year>=2025].copy();y=(u.finish<=3).astype(int)
    for m,cs in models.items():
        clf=make_pipeline(SimpleImputer(strategy='median'),StandardScaler(),LogisticRegression(C=.1,max_iter=1000))
        clf.fit(u.loc[tr,cs],y[tr]);q[m]=clf.decision_function(q[cs])
        q[m]=q.groupby('race_id')[m].transform(lambda x:db02.calibrate(x.to_numpy()))
    rows=[]
    for rid,g in q.groupby('race_id'):
        yy=(g.finish<=3).astype(int).to_numpy()
        row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'horses':len(g),'supported_race':int((g.nclock>=2).any()),'supported_horses':int((g.nclock>=2).sum())}
        for m in models:
            p=g[m].to_numpy();row[m+'_brier']=float(np.mean((p-yy)**2))
            row[m+'_nll']=-float(np.mean(yy*np.log(np.clip(p,1e-12,1))+(1-yy)*np.log(np.clip(1-p,1e-12,1))))
            r=g.sort_values([m,'horse_no'],ascending=[False,True]);holes=r[r.popularity.between(5,9)&(r.odds<40)]
            row[m+'_capture']=int((r.head(3).finish<=3).sum());row[m+'_axis']=int(r.finish.iloc[0]<=3)
            row[m+'_hole']=int(holes.finish.iloc[0]<=3) if len(holes) else 0
            bins=np.minimum((p*10).astype(int),9)
            for i in range(10):row[f'{m}_ece_{i}']=float((p[bins==i]-yy[bins==i]).sum())
        rows.append(row)
    r=pd.DataFrame(rows)
    def report(r):
        out={'races':len(r),'horses':int(r.horses.sum()),'supported_races':int(r.supported_race.sum()),'supported_horses':int(r.supported_horses.sum())}
        for m in models:
            out[m]={k:float(r[m+'_'+k].mean()) for k in ['brier','nll']}
            out[m].update({k:int(r[m+'_'+k].sum()) for k in ['capture','axis','hole']})
            out[m]['ECE']=float(sum(abs(r[f'{m}_ece_{i}'].sum()) for i in range(10))/r.horses.sum())
        for m,b in [('C','R'),('C','H'),('C','P'),('R','P')]:out[f'{m}_minus_{b}']=blockci(r,r[m+'_brier']-r[b+'_brier'])
        return out
    out={'train_races':int(u[tr].race_id.nunique()),'train_horses':int(tr.sum()),'final':report(r),'2025':report(r[r.year==2025]),'2026':report(r[r.year==2026])}
    f=out['final']
    out['gate']=bool(f['races']>=100 and f['horses']>=1000 and f['supported_races']>=100 and all(f['C_minus_'+m][2]<0 and all(out[str(y)]['C_minus_'+m][0]<0 for y in [2025,2026]) for m in ['R','H']) and f['C']['brier']<f['P']['brier'] and all(f['C'][k]>=max(f[m][k] for m in ['R','H','P']) for k in ['capture','axis','hole']))
    return out

def main():
    p=argparse.ArgumentParser()
    for k in ['db','master','ability','history','laps','umade','output']:p.add_argument('--'+k,required=True)
    p.add_argument('--results',nargs=2,required=True);a=p.parse_args()
    rr,_,ta=td01.track_all(a);h,ha=td01.historical(rr,a.db,a.master,a.umade)
    h,ca=clock_history(rr,h);print('clock history',ca,flush=True)
    s1=stage1(h);print('stage1 completed',s1['final']['races'],flush=True)
    d,da=db02.join(a.db,a.master,a.ability)
    out={'track_audit':ta,'history_audit':ha,'clock_audit':ca,'archive_audit':da,'stage1_clock':s1,'stage2_market_free':stage2(d,h,False),'stage2_market_proxy':stage2(d,h,True)}
    out['adoption_gate']=bool(out['stage1_clock']['gate'] and out['stage2_market_free']['gate'])
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print('finished',flush=True)
if __name__=='__main__':main()
