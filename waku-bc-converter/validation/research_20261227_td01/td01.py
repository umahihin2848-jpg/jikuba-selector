"""Historical horse-specific context affinity, exact frozen archive, aggregates only."""
import argparse,json,sqlite3,sys
from pathlib import Path
from collections import defaultdict,deque,Counter
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder,StandardScaler
from sklearn.linear_model import Ridge,LogisticRegression
from sklearn.pipeline import make_pipeline
base=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(base/'research_20261227'),str(base/'research_20261227_db02')]
import track_context as tc
import db02
MET=db02.MET;GC=db02.GC;EC=db02.EC
SCALE=np.array([1,1,1,.25,.25]);WH=1.5;WA=1.3006253954712808

def lap_metrics(lap):
    v=np.array(lap,float)/10;length=len(v);m=length*200
    top=[k*200*3.6/min(sum(v[i:i+k]) for i in range(1,length-k+1)) for k in [2,4]]
    acc=max([0]+[v[i-1]-v[i] for i in range(1,length) if i*200>=m/2])
    dec=v[-2:].mean()-v[-5:-2].mean()
    return [m*3.6/v.sum(),*top,acc,dec]

def track_all(args):
    rr,t,audit=tc._parse_sources(args)
    cats=['course','course_rail','class_surface','age_surface','going_surface','season_surface']
    nums=['n','rpci_c','rpci_sq','rpci_dirt','rpci_sq_dirt']
    rr=rr.copy();rr['residual']=np.nan
    for year in range(2017,2024):
        tr=rr.year<year;te=(rr.year==year) if year<2023 else (rr.year>=2023)
        model=make_pipeline(ColumnTransformer([('cat',OneHotEncoder(handle_unknown='ignore'),cats),('num',StandardScaler(),nums)]),Ridge(alpha=10,solver='lsqr'))
        model.fit(rr.loc[tr,cats+nums],rr.loc[tr,'y'])
        rr.loc[te,'residual']=rr.loc[te,'y']-model.predict(rr.loc[te,cats+nums])
    # Forward order only: calculate before recording current race.
    rr=rr.sort_values(['date','venue','surface','r']).reset_index(drop=True)
    xh=np.zeros(len(rr));xa=np.zeros(len(rr));nh=np.zeros(len(rr),int);na=np.zeros(len(rr),int)
    for _,g in rr.groupby(['date','venue','surface'],sort=False):
        hi=[];all_=[]
        for x in g.itertuples():
            i=x.Index;xh[i]=WH*tc.shrink(hi);xa[i]=WA*tc.shrink(all_);nh[i]=len(hi);na[i]=len(all_)
            if np.isfinite(x.residual):
                all_.append(x.residual)
                if x.cls>=67:hi.append(x.residual)
    rr['high']=xh;rr['all']=xa;rr['nh']=nh;rr['na']=na
    # Exact existing N01 target match only. No observed target residual used.
    p=rr[rr.rid.isin(t.rid)][['rid','high','all','nh','na']].rename(columns={'rid':'race_id'})
    print('track audit',audit,flush=True)
    return rr,p,audit

def historical(rr,db,master,umade):
    m={'レースID(新)':'id','馬名':'horse','馬番':'num','場所':'venue','芝・ダ':'surface','距離.1':'distance','馬場状態':'going','頭数':'field','着順':'finish','人気':'pop','走破タイム':'clock','年齢':'age','レース名':'name'}
    u=pd.read_csv(umade,encoding='cp932',dtype=str,usecols=list(m)).rename(columns=m).drop_duplicates()
    u=u[~u.id.duplicated(False)&u.id.str.fullmatch(r'20\d{16}',na=False)&u.id.str[:8].between('20160101','20261004')].copy()
    for c in ['horse','venue','going','name']:u[c]=u[c].map(db02.normalized)
    for c in ['num','distance','field','finish','pop','clock','age']:u[c]=pd.to_numeric(u[c].map(db02.normalized),errors='coerce')
    u['race_id']=u.id.str[:16];u['date']=pd.to_datetime(u.id.str[:8],format='%Y%m%d').dt.strftime('%Y-%m-%d');u['year']=u.id.str[:4].astype(int)
    u['reg']=u.horse+'|'+(u.year-u.age).fillna(-1).astype(int).astype(str)
    u['clock_s']=u.clock//1000*60+u.clock%1000/10
    u['valid']=u.finish.between(1,u.field)&u['pop'].between(1,u.field)&u.num.between(1,18)&u.age.between(2,15)&u.clock_s.between(40,300)&u.surface.isin(['芝','ダ'])&u.horse.ne('nan')
    g=u.groupby('race_id')
    ag=g.agg(n=('id','size'),field=('field','first'),nf=('field','nunique'),nr=('finish','nunique'),nn=('num','nunique'),nh=('reg','nunique'),valid=('valid','all'),nd=('distance','nunique'),nv=('venue','nunique'),ng=('going','nunique'),ns=('surface','nunique'))
    ok=ag[(ag.n==ag.field)&ag.n.eq(ag.nr)&ag.n.eq(ag.nn)&ag.n.eq(ag.nh)&ag.nf.eq(1)&ag.nd.eq(1)&ag.nv.eq(1)&ag.ng.eq(1)&ag.ns.eq(1)&ag.valid&ag.n.ge(5)].index
    u=u[u.race_id.isin(ok)].copy()
    win=u[u.finish==1][['race_id','venue','surface','distance','going','field','clock_s','horse','name']].set_index('race_id')
    r=rr[['rid','venue','surface','dist','going','n','win_sec','name','lap','all','na']].rename(columns={'rid':'race_id','dist':'distance','n':'field','win_sec':'clock_s'}).copy()
    r[MET]=np.array([lap_metrics(v) for v in r.lap])
    r=r.set_index('race_id')
    l=db02.load_zip(master,'uniform_lap_metrics.csv',dtype={'race_id':str}).set_index('race_id')
    with sqlite3.connect(db) as c:
        ed=pd.read_sql_query('select race_id,field_declared,result_n,complete_results,winner from editions',c).set_index('race_id')
    l=l.join(ed);l['clock_s']=l.distance*3.6/l.speed;l['field']=l.field_declared;l['horse']=l.winner.map(db02.normalized)
    # Validate overlap metric definitions before merging sources.
    shared=r.index.intersection(l.index)
    z=r.loc[shared,MET].to_numpy()-l.loc[shared,MET].to_numpy()
    valid=np.isfinite(z).all(axis=1)
    if valid.any() and np.max(np.abs(z[valid]))>1e-6:raise ValueError('metric definition mismatch')
    good_r=[];good_l=[]
    def same(a,b):return all(a[k]==b[k] for k in ['venue','surface','distance','going','field']) and abs(a.clock_s-b.clock_s)<=.101
    for rid,w in win.iterrows():
        if rid in r.index and same(w,r.loc[rid]) and w['name']==r.loc[rid,'name']:good_r.append(rid)
        if rid in l.index:
            a=l.loc[rid]
            if a.complete_results==1 and a.result_n==a.field and same(w,a) and a.horse==w.horse and np.isfinite(a[MET].astype(float)).all():good_l.append(rid)
    hist=u[u.race_id.isin(set(good_r)|set(good_l))].copy()
    prof=r.loc[good_r,MET+['all','na']].copy()
    # prefer canonical grade metrics, use N01 exposures only on exact matched official lap history
    for rid in good_l:
        prof.loc[rid,MET]=l.loc[rid,MET].astype(float)
    hist=hist.merge(prof.reset_index(),on='race_id',how='left',validate='many_to_one')
    hist['y']=(hist['pop']-hist.finish)/(hist.field-1)
    hist['performance']=1-(hist.finish-1)/(hist.field-1)
    hist=hist.sort_values(['date','race_id','num'])
    audit={'complete_umade_races':len(ok),'matched_track_lap_races':len(good_r),'matched_graded_lap_races':len(good_l),'merged_history_races':int(hist.race_id.nunique()),'merged_history_runs':len(hist),'metric_overlap_races':len(shared),'metric_overlap_valid':int(valid.sum()),'metric_max_abs_diff':float(np.max(np.abs(z[valid]))) if valid.any() else None}
    return hist,audit

def affinity(y,v,target,scale):
    y=np.asarray(y,float);v=np.asarray(v,float);target=np.asarray(target,float)
    if len(y)<3 or not np.isfinite(target).all():return 0.
    if v.ndim==1:v=v[:,None]
    q=np.exp(-.5*np.mean(((v-target)/scale)**2,axis=1))
    return float(q@(y-y.mean())/(q.sum()+3))

def hist_design(d,h,p):
    d=d.merge(p,on='race_id',how='left',validate='many_to_one')
    d[['high','all','nh','na']]=d[['high','all','nh','na']].fillna(0)
    d['reg']=d.horse_name.map(db02.normalized)+'|'+(d.year-d.age).astype(int).astype(str)
    d=d.sort_values(['date','race_id','horse_no']).reset_index(drop=True)
    byhist={k:g for k,g in h.groupby('date',sort=False)}
    bytarget={k:g for k,g in d.groupby('date',sort=False)}
    state=defaultdict(list)
    cols=['h_n','h_y','h_perf','t_n','d_n','compat_high','compat_all','compat_generic','compat_event']
    out=np.zeros((len(d),len(cols)))
    for date in sorted(set(byhist)|set(bytarget)):
        if date in bytarget:
            for x in bytarget[date].itertuples():
                data=state[(x.reg,x.surface)]
                hits=[v for v in data if abs(v[0]-x.distance)<=400][-8:]
                if not hits:continue
                a=np.asarray(hits,float);y=a[:,1];perf=a[:,2]
                tm=np.isfinite(a[:,3]);dm=np.isfinite(a[:,4:]).all(axis=1)
                target_g=np.array([getattr(x,c) for c in GC]);target_e=target_g+np.array([getattr(x,c) for c in EC])
                high=affinity(y[tm],a[tm,3],x.high,.7) if x.na>0 else 0
                all_=affinity(y[tm],a[tm,3],x.all,.7) if x.na>0 else 0
                gc=affinity(y[dm],a[dm,4:],target_g,SCALE)
                ec=affinity(y[dm],a[dm,4:],target_e,SCALE)
                out[x.Index]=[len(a),y.mean(),perf.mean(),int(tm.sum()),int(dm.sum()),high,all_,gc,ec]
        if date in byhist:
            for x in byhist[date].itertuples():
                exposure=x.all if x.na>0 else np.nan
                state[(x.reg,x.surface)].append([x.distance,x.y,x.performance,exposure,*[getattr(x,c) for c in MET]])
    d[cols]=out
    # missing neutral historical finish, not a zero-score loser
    d.loc[d.h_n==0,'h_perf']=.5
    d['track_supported']=((d.t_n>=3)&(d.na>0)).astype(int)
    d['demand_supported']=((d.d_n>=3)&(d.prior_editions>0)).astype(int)
    return d

def day_ci(r,delta,level):
    a=r.assign(delta=delta).groupby('date').delta.agg(['sum','count']).to_numpy()
    rng=np.random.default_rng(2712);idx=rng.integers(len(a),size=(5000,len(a)))
    boot=a[idx,0].sum(axis=1)/a[idx,1].sum(axis=1)
    return [float(delta.mean()),*np.quantile(boot,[(1-level)/2,1-(1-level)/2]).tolist()]

def evaluate(d,market):
    d,b=db02.design(d,market)
    base=b['B']+['h_n','h_y','h_perf','t_n','d_n','nh','na']
    cols={'P':base,'G':base+['compat_high','compat_generic'],'T':base+['compat_all','compat_generic'],'D':base+['compat_high','compat_event'],'TD':base+['compat_all','compat_event']}
    tr=d.year.between(2023,2024);q=d[d.year>=2025].copy();y=d.finish<=3
    for name,c in cols.items():
        model=make_pipeline(StandardScaler(),LogisticRegression(C=.1,max_iter=1000))
        model.fit(d.loc[tr,c],y[tr]);q[name]=model.decision_function(q[c])
        q[name]=q.groupby('race_id')[name].transform(lambda x:db02.calibrate(x.to_numpy()))
    rows=[]
    for rid,g in q.groupby('race_id'):
        yy=(g.finish<=3).astype(int).to_numpy()
        row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'horses':len(g),'track_supported':int(g.track_supported.max()),'demand_supported':int(g.demand_supported.max()),'both_supported':int(g.track_supported.max() and g.demand_supported.max()),'track_horses':int(g.track_supported.sum()),'demand_horses':int(g.demand_supported.sum()),'track_observed':int(g.na.iloc[0]>0)}
        for name in cols:
            p=g[name].to_numpy();row[name+'_brier']=float(np.mean((p-yy)**2))
            row[name+'_nll']=-float(np.mean(yy*np.log(np.clip(p,1e-12,1))+(1-yy)*np.log(np.clip(1-p,1e-12,1))))
            ranked=g.sort_values([name,'horse_no'],ascending=[False,True])
            row[name+'_capture']=int((ranked.head(3).finish<=3).sum());row[name+'_axis']=int(ranked.finish.iloc[0]<=3)
            holes=ranked[ranked.popularity.between(5,9)&(ranked.odds<40)]
            row[name+'_hole']=int(holes.finish.iloc[0]<=3) if len(holes) else 0
            # fixed 10 bins reliability on all horse predictions per race, collect sums/count
            bins=np.minimum((p*10).astype(int),9)
            for i in range(10):
                mask=bins==i
                row[f'{name}_e_{i}']=float((p[mask]-yy[mask]).sum())
                row[f'{name}_n_{i}']=int(mask.sum())
        rows.append(row)
    r=pd.DataFrame(rows)
    def report(r):
        out={k:int(r[k].sum()) for k in ['horses','track_supported','demand_supported','both_supported','track_horses','demand_horses','track_observed']}
        out['races']=len(r)
        for name in cols:
            out[name]={k:float(r[name+'_'+k].mean()) for k in ['brier','nll']}
            out[name].update({k:int(r[name+'_'+k].sum()) for k in ['capture','axis','hole']})
            out[name]['ECE']=float(sum(abs(r[f'{name}_e_{i}'].sum()) for i in range(10))/r.horses.sum())
        for new,old in [('T','G'),('D','G'),('TD','G'),('TD','P')]:
            out[new+'_minus_'+old]=day_ci(r,r[new+'_brier']-r[old+'_brier'],.983333333333 if old=='G' else .95)
        return out
    res={'train_races':int(d[tr].race_id.nunique()),'train_horses':int(tr.sum()),'final':report(r),'2025':report(r[r.year==2025]),'2026':report(r[r.year==2026])}
    f=res['final'];gates={}
    for m,support in [('T','track_supported'),('D','demand_supported'),('TD','both_supported')]:
        k=m+'_minus_G'
        gates[m]=bool(f['races']>=100 and f['horses']>=1000 and f[support]>=100 and f[k][2]<0 and all(res[str(y)][k][0]<0 for y in [2025,2026]) and f[m]['brier']<f['P']['brier'] and all(f[m][z]>=max(f['P'][z],f['G'][z]) for z in ['capture','axis','hole']))
    res['gates']=gates
    return res

def main():
    ap=argparse.ArgumentParser()
    for k in ['db','master','ability','history','laps','umade','output']:ap.add_argument('--'+k,required=True)
    ap.add_argument('--results',nargs=2,required=True);a=ap.parse_args()
    rr,p,ta=track_all(a)
    h,ha=historical(rr,a.db,a.master,a.umade);print('historical',ha,flush=True)
    d,da=db02.join(a.db,a.master,a.ability);d=hist_design(d,h,p)
    print('archive',da,'coverage',d[['track_supported','demand_supported']].mean().to_dict(),flush=True)
    out={'track_audit':ta,'history_audit':ha,'archive_audit':da,'market_free':evaluate(d,False),'market_proxy':evaluate(d,True)}
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
    print('finished',flush=True)
if __name__=='__main__':main()
