"""Matched within-horse relative-late response, no private row outputs."""
import argparse,json,sys,sqlite3
from pathlib import Path
from collections import defaultdict,Counter
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import OneHotEncoder,StandardScaler
from sklearn.linear_model import Ridge,LogisticRegression
from sklearn.pipeline import make_pipeline
ROOT=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(ROOT/'research_20261227_td01'),str(ROOT/'research_20261227_db02'),str(ROOT/'research_20261227_lci02')]
import td01,db02

H=['n','l3_mean','l3_last','l3_max','l3_sd','gap_mean','rpci_mean','perf_mean','track_n','track_mean','track_range']
NEW=['U_delta','M_delta','U_pairs','M_pairs','U_index','M_index']
NUM=['distance','age','cls','field','x','na']+H
CAT=['venue','surface','going']

def prepare(a):
    rr,_,ta=td01.track_all(a)
    h,ha=td01.historical(rr,a.db,a.master,a.umade)
    m={'レースID(新)':'id','上り3F':'late','上3F地点差':'gap600'}
    z=pd.read_csv(a.umade,encoding='cp932',dtype=str,usecols=list(m)).rename(columns=m).drop_duplicates()
    z=z[~z.id.duplicated(False)]
    for c in ['late','gap600']:z[c]=pd.to_numeric(z[c].map(db02.normalized),errors='coerce')
    r=rr[['rid','rpci','residual','cls','lap','na','all','dist']].rename(columns={'rid':'race_id','na':'n_track','all':'track','dist':'distance_r'})
    r['early']=r.lap.map(lambda v:sum(v[:-3])/10)
    h=h.merge(z,on='id',how='left',validate='one_to_one').merge(r.drop(columns='lap'),on='race_id',how='inner',validate='many_to_one')
    # Require exact N01/TD01 history match (not merely the alternate DB metrics match).
    h=h[h.na.notna() & h.residual.notna()].copy()
    valid=h.late.between(28,55)&h.gap600.between(0,15)&(h.clock_s-h.late-h.gap600-h.early).abs().le(.35)&h.distance.eq(h.distance_r)
    invalid=h.loc[~valid,'race_id'].unique()
    h=h[~h.race_id.isin(invalid)].copy()
    assert h.groupby('race_id').id.transform('size').eq(h.field).all()
    h=h.rename(columns={'pop':'popularity','num':'horse_no'})
    h['y']=h.groupby('race_id').late.transform('median')-h.late
    h['x']=h.track.clip(-1.5,1.5)
    h=h.sort_values(['date','race_id','horse_no']).reset_index(drop=True)
    audit={'track':ta,'history':ha,'invalid_late_clock_races':len(invalid),'eligible_races':h.race_id.nunique(),'eligible_runs':len(h),'track_observed_races':h.loc[h.na>0,'race_id'].nunique(),'track_slow_races':h.loc[(h.na>0)&(h.x>=.25),'race_id'].nunique(),'years':{str(k):{'races':g.race_id.nunique(),'runs':len(g),'track_races':g.loc[g.na>0,'race_id'].nunique()} for k,g in h.groupby('year')},'surfaces':{k:{'races':g.race_id.nunique(),'runs':len(g)} for k,g in h.groupby('surface')}}
    return h,audit

def graded_only(t,db):
    # Same full-runner identity checks as LCI02, but declared surface must match
    # either turf or dirt; the old LCI02 helper hard-coded turf-only.
    with sqlite3.connect(db) as c:
        rr=pd.read_sql_query('select id,race_id,horse,reg,finish,pop,last600_horse,record_status from runners',c)
        ed=pd.read_sql_query('select race_id,field_declared,complete_results,result_n,surface,distance from editions',c).set_index('race_id')
    lookup={k:g.sort_values('id') for k,g in rr.groupby('race_id')}
    keep=[];audit=Counter()
    for rid,g in t[t.race_id.isin(lookup)].groupby('race_id'):
        audit['candidate']+=1;e=ed.loc[rid];r=lookup[rid];g=g.sort_values('id')
        if (e.complete_results==1 and len(g)==len(r)==e.field_declared==e.result_n and e.surface in ('芝','ダ') and e.surface==g.surface.iloc[0] and e.distance==g.distance.iloc[0] and (r.record_status=='result_record').all() and np.array_equal(g.id,r.id) and np.array_equal(g.horse,r.horse.map(db02.normalized)) and np.array_equal(g.reg,r.horse.map(db02.normalized)+'|'+r.reg.str[:4]) and np.array_equal(g.finish,r.finish) and np.array_equal(g.popularity,r['pop']) and np.allclose(g.late,r.last600_horse,atol=.05,rtol=0)):
            keep.append(rid);audit['accepted']+=1;audit['accepted_'+e.surface]+=1
        else:audit['mismatch']+=1
    return t[t.race_id.isin(keep)].copy(),dict(audit)

def pair_fit(a,matched):
    # Data columns: distance, y, gap600, RPCI, performance, track x (NaN if unobserved).
    p=[]
    for i in range(len(a)):
        for j in range(i+1,len(a)):
            if not np.isfinite(a[[i,j],5]).all():continue
            dx=a[j,5]-a[i,5]
            if abs(dx)<.25:continue
            dd, dg, dr=abs(a[j,0]-a[i,0]),abs(a[j,2]-a[i,2]),abs(a[j,3]-a[i,3])
            if matched and (dd>400 or dg>.6 or dr>5):continue
            cost=dd/400+dg/.6+dr/5 if matched else 0
            p.append((cost,-abs(dx),i,j,dx,a[j,1]-a[i,1]))
    used=set();pairs=[]
    for _,__,i,j,dx,dy in sorted(p):
        if i in used or j in used:continue
        used.update((i,j));pairs.append((dx,dy))
    if len(pairs)<2:return 0.,len(pairs)
    v=np.asarray(pairs)
    return float(v[:,0]@v[:,1]/(v[:,0]@v[:,0]+1)),len(pairs)

def summaries(history,d,x,observed):
    a=np.asarray([v for v in history if abs(v[0]-d)<=400][-12:],float)
    if not len(a):return [0,0,0,0,0,0,50,.5,0,0,0]+[0]*6
    track=a[np.isfinite(a[:,5]),5];n=len(track)
    xm=track.mean() if n else 0
    rng=track.max()-track.min() if n else 0
    u,nu=pair_fit(a,False);m,nm=pair_fit(a,True)
    dev=(np.clip(x,track.min(),track.max())-xm) if n and observed else 0
    return [len(a),a[:,1].mean(),a[-1,1],a[:,1].max(),a[:,1].std(),a[:,2].mean(),a[:,3].mean(),a[:,4].mean(),n,xm,rng,u*dev,m*dev,nu,nm,.5*u,.5*m]

def features(h):
    h=h.sort_values(['date','race_id','horse_no']).reset_index(drop=True).copy()
    state=defaultdict(list);out=np.zeros((len(h),len(H+NEW)))
    for _,day in h.groupby('date',sort=True):
        for r in day.itertuples():out[r.Index]=summaries(state[(r.reg,r.surface)],r.distance,r.x,r.na>0)
        for r in day.itertuples():
            state[(r.reg,r.surface)].append([r.distance,r.y,r.gap600,r.rpci,r.performance,r.x if r.na>0 else np.nan])
    h[H+NEW]=out
    h['supported']=((h.M_pairs>=2)&(h.na>0)).astype(int)
    return h

def ci(r,delta,level=.975):
    a=r.assign(delta=delta).groupby('date').delta.agg(['sum','count']).to_numpy()
    rng=np.random.default_rng(2712);idx=rng.integers(len(a),size=(5000,len(a)))
    boot=a[idx,0].sum(axis=1)/a[idx,1].sum(axis=1)
    return [float(delta.mean()),*np.quantile(boot,[(1-level)/2,1-(1-level)/2]).tolist()]

def stages1(h,g):
    pred=[];trainmeta={}
    mods={'A':NUM,'U':NUM+['U_delta'],'M':NUM+['M_delta']}
    for y,end,fit in [(2023,2023,2022),(2024,2024,2023),(2025,2026,2024)]:
        tr=h[h.year.between(2017,fit)];te=g[g.year.between(y,end)].copy()
        trainmeta[str(y)]={'races':tr.race_id.nunique(),'runs':len(tr)}
        for tag,cols in mods.items():
            model=make_pipeline(ColumnTransformer([('num',make_pipeline(SimpleImputer(strategy='median'),StandardScaler()),cols),('cat',OneHotEncoder(handle_unknown='ignore'),CAT)]),Ridge(alpha=10,solver='lsqr'))
            model.fit(tr[cols+CAT],tr.y);te[tag]=model.predict(te[cols+CAT])
        pred.append(te)
    p=pd.concat(pred,ignore_index=True)
    rows=[]
    for rid,g in p.groupby('race_id'):
        row={'year':int(g.year.iloc[0]),'date':g.date.iloc[0],'surface':g.surface.iloc[0],'horses':len(g),'observed':int(g.na.iloc[0]>0),'slow':int(g.na.iloc[0]>0 and g.x.iloc[0]>=.25),'support_r':int(g.supported.any()),'support_h':int(g.supported.sum()),'unmatched_h':int(((g.U_pairs>=2)&(g.na>0)).sum()),'holes':int(((g.finish<=3)&(g.popularity>=6)).sum())}
        for m in mods:
            row[m+'_mae']=float((g[m]-g.y).abs().mean())
            q=g.sort_values([m,'horse_no'],ascending=[False,True]).head(5)
            row[m+'_holes']=int(((q.finish<=3)&(q.popularity>=6)).sum())
        rows.append(row)
    r=pd.DataFrame(rows)
    def report(v):
        if not len(v):return {'races':0}
        out={'races':len(v),**{k:int(v[k].sum()) for k in ['horses','observed','slow','support_r','support_h','unmatched_h','holes']}}
        for m in mods:out[m]={'mae':float(v[m+'_mae'].mean()),'holes':int(v[m+'_holes'].sum())}
        for m in ['A','U']:out['M_minus_'+m]=ci(v,v.M_mae-v[m+'_mae'])
        return out
    t=r[r.year>=2025]
    o={'training':trainmeta,'2023':report(r[r.year==2023]),'2024':report(r[r.year==2024]),'2025':report(r[r.year==2025]),'2026':report(r[r.year==2026]),'final':report(t),'slow_diagnostic':report(t[t.slow==1]),'supported_diagnostic':report(t[t.support_r==1]),'turf_diagnostic':report(t[t.surface=='芝']),'dirt_diagnostic':report(t[t.surface=='ダ'])}
    z=o['final'];o['gate']=bool(z['races']>=100 and z['horses']>=1000 and z['support_r']>=100 and all(z['M_minus_'+m][2]<0 and all(o[str(y)]['M_minus_'+m][0]<0 for y in [2025,2026]) for m in ['A','U']) and z['M']['holes']>=max(z[n]['holes'] for n in ['A','U']))
    return p,o

def stage2(p,d,market):
    s=p[['race_id','horse_no','A','U','M','supported','na','x']].rename(columns={'A':'lci_A','U':'lci_U','M':'lci_M'})
    d=d.merge(s,on=['race_id','horse_no'],how='inner',validate='one_to_one')
    d=d[d.groupby('race_id').horse_no.transform('size')==d.field].copy()
    d['delta_U']=d.lci_U-d.lci_A;d['delta_M']=d.lci_M-d.lci_A
    d,base=db02.design(d,market)
    mods={'P':base['B'],'Q':base['B']+['lci_A'],'U':base['B']+['lci_A','delta_U'],'M':base['B']+['lci_A','delta_M']}
    tr=d.year.between(2023,2024);q=d[d.year>=2025].copy();y=d.finish<=3
    for m,cols in mods.items():
        model=make_pipeline(StandardScaler(),LogisticRegression(C=.1,max_iter=1000))
        model.fit(d.loc[tr,cols],y[tr]);q[m]=model.decision_function(q[cols])
        q[m]=q.groupby('race_id')[m].transform(lambda v:db02.calibrate(v.to_numpy()))
    rows=[]
    for rid,g in q.groupby('race_id'):
        yy=(g.finish<=3).astype(int).to_numpy()
        row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'horses':len(g),'support_r':int(g.supported.any()),'support_h':int(g.supported.sum()),'observed':int(g.na.iloc[0]>0),'slow':int(g.na.iloc[0]>0 and g.x.iloc[0]>=.25)}
        for m in mods:
            pr=g[m].to_numpy()
            row[m+'_brier']=float(np.mean((pr-yy)**2))
            row[m+'_nll']=-float(np.mean(yy*np.log(np.clip(pr,1e-12,1))+(1-yy)*np.log(np.clip(1-pr,1e-12,1))))
            ranked=g.sort_values([m,'horse_no'],ascending=[False,True]);hole=ranked[ranked.popularity.between(5,9)&(ranked.odds<40)]
            row[m+'_capture']=int((ranked.head(3).finish<=3).sum());row[m+'_axis']=int(ranked.finish.iloc[0]<=3);row[m+'_hole']=int(hole.finish.iloc[0]<=3) if len(hole) else 0
            bins=np.minimum((pr*10).astype(int),9)
            for i in range(10):row[f'{m}_ece_{i}']=float((pr[bins==i]-yy[bins==i]).sum())
        rows.append(row)
    v=pd.DataFrame(rows)
    def report(r):
        if not len(r):return {'races':0}
        out={'races':len(r),**{k:int(r[k].sum()) for k in ['horses','support_r','support_h','observed','slow']}}
        for m in mods:
            out[m]={k:float(r[m+'_'+k].mean()) for k in ['brier','nll']}
            out[m].update({k:int(r[m+'_'+k].sum()) for k in ['capture','axis','hole']})
            out[m]['ECE']=float(sum(abs(r[f'{m}_ece_{i}'].sum()) for i in range(10))/r.horses.sum())
        for m in ['P','Q','U']:out['M_minus_'+m]=ci(r,r.M_brier-r[m+'_brier'])
        return out
    o={'train_races':d.loc[tr,'race_id'].nunique(),'train_runs':int(tr.sum()),'final':report(v),'2025':report(v[v.year==2025]),'2026':report(v[v.year==2026]),'slow_diagnostic':report(v[v.slow==1]),'supported_diagnostic':report(v[v.support_r==1])}
    z=o['final']
    o['gate']=bool(z['races']>=100 and z['horses']>=1000 and z['support_r']>=100 and all(z['M_minus_'+m][2]<0 and all(o[str(y)]['M_minus_'+m][0]<0 for y in [2025,2026]) for m in ['Q','U']) and z['M']['brier']<z['P']['brier'] and all(z['M'][k]>=max(z[n][k] for n in ['P','Q','U']) for k in ['capture','axis','hole']) and z['M']['ECE']<=z['Q']['ECE']+.01)
    return o

def main():
    a=argparse.ArgumentParser()
    for k in ['db','master','ability','history','laps','umade','output']:a.add_argument('--'+k,required=True)
    a.add_argument('--results',nargs=2,required=True);a=a.parse_args()
    h,audit=prepare(a);print('history audit',json.dumps(audit,ensure_ascii=False),flush=True)
    h=features(h)
    g,ga=graded_only(h,a.db);print('grade audit',ga,flush=True)
    p,s1=stages1(h,g);print('stage1 final',s1['final'],flush=True)
    d,da=db02.join(a.db,a.master,a.ability)
    f=stage2(p,d,False);m=stage2(p,d,True)
    # Descriptive index distribution is on held-out historical grade runners with sufficient matched history, before outcome use.
    z=p[(p.year>=2025)&(p.M_pairs>=2)]
    dist={'n':len(z),'races':z.race_id.nunique(),'quantiles_10_25_50_75_90':np.quantile(z.M_index,[.1,.25,.5,.75,.9]).tolist() if len(z) else []}
    o={'audit':audit,'grade_audit':ga,'archive_audit':da,'stage1':s1,'stage2_market_free':f,'stage2_market_proxy':m,'matched_index_distribution':dist,'adoption_gate':bool(s1['gate'] and f['gate'])}
    Path(a.output).write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n')
    print('stage2 final',f['final'],'adoption',o['adoption_gate'],flush=True)

if __name__=='__main__':main()
