"""Independent history-only pursuit-load response evaluation. Outputs aggregates only."""
import argparse,json,sqlite3,sys
from pathlib import Path
from collections import defaultdict,deque,Counter
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler,OneHotEncoder
from sklearn.pipeline import make_pipeline
from sklearn.linear_model import Ridge,LogisticRegression
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'research_20261227_db02'))
import db02

MAP={'レースID(新)':'id','血統登録番号':'reg','馬名':'horse','馬番':'horse_no','場所':'venue','芝・ダート':'surface','距離':'distance','馬場状態':'going','クラスコード':'cls','出走頭数':'field','確定着順':'finish','人気':'popularity','タイム':'clock','上り3F':'late','上3F地点差':'gap600','レースラップタイム':'lap','異常コード':'abnormal','年齢':'age'}
def early_lap(lap,d):
    try:
        vals=np.array([float(x) for x in lap.split('-')])
        if len(vals)==int(np.ceil(d/200)) and np.all((vals>4)&(vals<25)):
            return float(vals[:-3].sum())
    except (ValueError,AttributeError): pass
    return np.nan

def load(path,lap_path):
    umap={'レースID(新)':'id','馬名':'horse','馬番':'horse_no','場所':'venue','芝・ダ':'surface','距離.1':'distance','馬場状態':'going','クラス名':'cls','頭数':'field','着順':'finish','人気':'popularity','走破タイム':'clock','上り3F':'late','上3F地点差':'gap600','年齢':'age','開催':'meeting','レース名':'name'}
    t=pd.read_csv(path,encoding='cp932',usecols=list(umap),dtype=str).rename(columns=umap)
    raw=len(t);t=t.drop_duplicates();exact=len(t)
    conflicts=t.id.duplicated(keep=False);t=t.loc[~conflicts].copy()
    for k in ['horse','meeting','name','going','venue','finish','cls']:
        t[k]=t[k].map(db02.normalized)
    t.cls=t.cls.map({'3勝':1,'1600万':1,'オープン':2,'OP(L)':2,'G3':3,'G2':4,'G1':5})
    for col in ['horse_no','distance','field','finish','popularity','clock','late','gap600','age']:
        t[col]=pd.to_numeric(t[col],errors='coerce')
    t=t[t.id.str.fullmatch(r'20\d{16}',na=False)&t.id.str[:8].between('20160101','20261004')&(t.surface=='芝')&t.distance.between(1600,3600)].copy()
    t['race_id']=t.id.str[:16];t['date']=t.id.str[:8];t['year']=t.date.str[:4].astype(int)
    t['reg']=t.horse+'|'+(t.year-t.age).fillna(-1).astype(int).astype(str)
    t['clock_s']=t.clock//1000*60+t.clock%1000/10
    t['valid']=t.horse.ne('nan')&t.finish.between(1,t.field)&t.horse_no.between(1,18)&t.late.between(28,55)&t.gap600.between(0,15)&t.clock_s.between(75,260)&t.age.between(2,15)&t.popularity.between(1,t.field)&t.cls.notna()&t.venue.ne('nan')&t.going.ne('nan')
    g=t.groupby('race_id',sort=False)
    agg=g.agg(n=('id','size'),field=('field','first'),nf=('field','nunique'),nr=('finish','nunique'),nh=('horse_no','nunique'),nreg=('reg','nunique'),valid=('valid','all'),nd=('distance','nunique'),nv=('venue','nunique'),ng=('going','nunique'),nc=('cls','nunique'),distance=('distance','first'))
    ok=agg[(agg.n==agg.field)&(agg.n==agg.nr)&(agg.n==agg.nh)&(agg.n==agg.nreg)&(agg.nf==1)&(agg.nd==1)&(agg.nv==1)&(agg.ng==1)&(agg.nc==1)&agg.valid&(agg.n>=5)].copy()
    win=t[(t.finish==1)&t.race_id.isin(ok.index)][['race_id','date','meeting','name','horse','going','field','clock_s','distance']].copy()
    l=pd.read_csv(lap_path,encoding='cp932',dtype=str).rename(columns={'日付':'date','開催':'meeting','レース名':'name','1着入線馬名':'horse','馬場状態':'going','頭数':'field','1着ﾀｲﾑ':'winner_clock','ラップタイム':'lap'})
    l=l[['date','meeting','name','horse','going','field','winner_clock','lap']].drop_duplicates()
    l.date=pd.to_datetime(l.date.str.replace(' ','',regex=False),format='%Y.%m.%d',errors='coerce').dt.strftime('%Y%m%d')
    for k in ['meeting','name','horse','going']:l[k]=l[k].map(db02.normalized)
    l.field=pd.to_numeric(l.field,errors='coerce')
    def clock(v):
        try:
            m,s,tenth=v.split('.');return int(m)*60+int(s)+int(tenth)/10
        except (ValueError,AttributeError):return np.nan
    l['clock_s']=l.winner_clock.map(clock)
    keys=['date','meeting','name','horse','going','field','clock_s']
    l=l[~l.duplicated(keys,keep=False)]
    j=win.merge(l[keys+['lap']],on=keys,how='inner',validate='many_to_one')
    j=j[~j.race_id.duplicated(keep=False)].copy()
    j['early']=[early_lap(lap,d) for lap,d in zip(j.lap,j.distance)]
    j=j[j.early.notna()].set_index('race_id')
    t=t[t.race_id.isin(j.index)].copy()
    t['early']=t.race_id.map(j.early)
    valid=(t.clock_s-t.late-t.gap600-t.early).abs()<=.35
    keep=t.race_id[~valid].unique()
    t=t[~t.race_id.isin(keep)].sort_values(['date','race_id','horse_no']).reset_index(drop=True)
    t['y']=t.groupby('race_id').late.transform('median')-t.late
    t['leader600']=t.early*600/(t.distance-600)
    return t,{'raw':raw,'unique_exact_records':exact,'conflicting_id_rows':int(conflicts.sum()),'complete_before_lap':len(ok),'lap_join_races':len(j),'complete_races':int(t.race_id.nunique()),'complete_runs':len(t),'clock_incompatible_races':len(keep)}

NUM=['hist_n','mean_y','last_y','max_y','std_y','mean_load','mean_gap','mean_dist','mean_finish','expected_load','load_diff','distance','age','cls','field']
NEW=['slope','adjust']
CAT=['venue','going']
def hist_features(h,d):
    if not h:
        return [0,0,0,0,0,0,0,d,.5,0,0,0,0]
    a=np.array(h,float);x,y,g,di,finish=a.T
    n=len(y);xm=x.mean(); ym=y.mean();gl=g.mean()
    pred=-gl*600/(d-600)
    slope=0.;adj=0.
    if n>=3:
        xc=x-xm
        slope=float(xc@(y-ym)/(xc@xc+4))
        adj=slope*(np.clip(pred,x.min(),x.max())-xm)
    return [n,ym,y[-1],y.max(),y.std(),xm,gl,di.mean(),finish.mean(),pred,pred-xm,slope,adj]

def features(t):
    # Group days: compute all features first; then update histories and race par.
    broad=defaultdict(lambda:[0.,0]); close=defaultdict(lambda:[0.,0]); horses=defaultdict(lambda:deque(maxlen=8))
    cols=NUM[:11]+NEW
    out=np.zeros((len(t),len(cols)))
    pars=np.full(len(t),np.nan)
    for date,day in t.groupby('date',sort=True):
        pending=[]
        for rid,g in day.groupby('race_id',sort=False):
            a=g.iloc[0];d=a.distance;key=(a.venue,d,a.going,a.cls)
            s,n=broad[d];cs,cn=close[key]
            par=(cs+8*s/n)/(cn+8) if n else np.nan
            for r in g.itertuples():
                out[r.Index]=hist_features(horses[r.reg],d)
                pars[r.Index]=par
                if np.isfinite(par):
                    load=par-(r.early+r.gap600)*600/(d-600)
                    pending.append((r.reg,(load,r.y,r.gap600,d,(r.finish-1)/(r.field-1))))
        for reg,h in pending:horses[reg].append(h)
        for _,g in day.groupby('race_id',sort=False):
            a=g.iloc[0];d=a.distance;key=(a.venue,d,a.going,a.cls)
            broad[d][0]+=a.leader600;broad[d][1]+=1
            close[key][0]+=a.leader600;close[key][1]+=1
    t=t.copy();t[cols]=out;t['par']=pars
    return t

def graded_only(t,db):
    with sqlite3.connect(db) as c:
        rr=pd.read_sql_query("select id,race_id,horse,reg,finish,pop,last600_horse,record_status from runners",c)
        ed=pd.read_sql_query("select race_id,field_declared,complete_results,result_n,surface,distance from editions",c).set_index('race_id')
    lookup={k:g.sort_values('id') for k,g in rr.groupby('race_id')}
    keep=[];audit=Counter()
    for rid,g in t[t.race_id.isin(lookup)].groupby('race_id'):
        audit['candidate']+=1; e=ed.loc[rid];r=lookup[rid]
        g=g.sort_values('id')
        if (e.complete_results==1 and len(g)==len(r)==e.field_declared==e.result_n and e.surface=='芝' and e.distance==g.distance.iloc[0] and (r.record_status=='result_record').all() and np.array_equal(g.id,r.id) and np.array_equal(g.horse,r.horse.map(db02.normalized)) and np.array_equal(g.reg,r.horse.map(db02.normalized)+"|"+r.reg.str[:4]) and np.array_equal(g.finish,r.finish) and np.array_equal(g.popularity,r['pop']) and np.allclose(g.late,r.last600_horse,atol=.05,rtol=0)):
            keep.append(rid);audit['accepted']+=1
        else:audit['mismatch']+=1
    return t[t.race_id.isin(keep)].copy(),dict(audit)

def ci_by_day(r,delta):
    a=r.assign(delta=delta).groupby('date').delta.agg(['sum','count']).to_numpy()
    rng=np.random.default_rng(2712);idx=rng.integers(len(a),size=(5000,len(a)))
    boot=a[idx,0].sum(axis=1)/a[idx,1].sum(axis=1)
    return np.quantile(boot,[.025,.975]).tolist()
def stage1(t,grade):
    pred=[]
    for first,last,fitend in [(2023,2023,2022),(2024,2024,2023),(2025,2026,2024)]:
        tr=t[t.year.between(2017,fitend)];te=grade[grade.year.between(first,last)].copy()
        for m,cols in [('A',NUM),('B',NUM+NEW)]:
            model=make_pipeline(ColumnTransformer([('num',StandardScaler(),cols),('cat',OneHotEncoder(handle_unknown='ignore'),CAT)]),Ridge(alpha=10,solver='lsqr'))
            model.fit(tr[cols+CAT],tr.y);te[m]=model.predict(te[cols+CAT])
        print('stage1',first,len(tr),len(te),flush=True)
        pred.append(te)
    p=pd.concat(pred,ignore_index=True)
    rows=[]
    for rid,g in p.groupby('race_id'):
        row={'year':int(g.year.iloc[0]),'date':g.date.iloc[0],'horses':len(g),'holes':int(((g.finish<=3)&(g.popularity>=6)).sum()),'slope_supported':int((g.hist_n>=3).sum())}
        for m in ['A','B']:
            row[m+'_mae']=float((g[m]-g.y).abs().mean())
            q=g.sort_values([m,'horse_no'],ascending=[False,True]).head(5)
            row[m+'_holes']=int(((q.finish<=3)&(q.popularity>=6)).sum())
        rows.append(row)
    r=pd.DataFrame(rows)
    def report(r):
        d=r.B_mae-r.A_mae
        return {'races':len(r),'horses':int(r.horses.sum()),'A_MAE':float(r.A_mae.mean()),'B_MAE':float(r.B_mae.mean()),'delta':float(d.mean()),'CI95':ci_by_day(r,d),'actual_holes':int(r.holes.sum()),'A_holes':int(r.A_holes.sum()),'B_holes':int(r.B_holes.sum()),'slope_supported':int(r.slope_supported.sum())}
    res={str(y):report(r[r.year==y]) for y in [2023,2024,2025,2026]}
    res['test']=report(r[r.year>=2025])
    z=res['test'];res['gate']=bool(z['races']>=100 and z['CI95'][1]<0 and res['2025']['delta']<0 and res['2026']['delta']<0)
    return p,res

def stage2(p,db,master,ability,market):
    d,audit=db02.join(db,master,ability)
    # DB02 validated all identities. Stage1 also validated complete exact DB field.
    p=p[['race_id','horse_no','A','B']].rename(columns={'A':'lci_A','B':'lci_B'})
    d=d.merge(p,on=['race_id','horse_no'],how='inner',validate='one_to_one')
    d=d[d.groupby('race_id').horse_no.transform('size')==d.field].copy()
    d['lci_delta']=d.lci_B-d.lci_A
    d,base=db02.design(d,market)
    train=d.year.between(2023,2024);test=d.year>=2025
    q=d[test].copy();y=(d.finish<=3).astype(int)
    for mode,cols in [('P',base['B']),('Q',base['B']+['lci_A']),('R',base['B']+['lci_A','lci_delta'])]:
        clf=make_pipeline(StandardScaler(),LogisticRegression(C=.1,max_iter=1000))
        clf.fit(d.loc[train,cols],y[train]);q[mode]=clf.decision_function(q[cols])
        q[mode]=q.groupby('race_id')[mode].transform(lambda x:db02.calibrate(x.to_numpy()))
    rows=[]
    for rid,g in q.groupby('race_id'):
        row={'year':int(g.year.iloc[0]),'date':g.date.iloc[0],'horses':len(g)}
        for mode in ['P','Q','R']:
            y=g.finish<=3; s=g[mode]
            ranked=g.sort_values([mode,'horse_no'],ascending=[False,True]);holes=ranked[ranked.popularity>=6]
            row[mode+'_brier']=float(((s-y)**2).mean())
            row[mode+'_capture']=int((ranked.head(3).finish<=3).sum())
            row[mode+'_axis']=int(ranked.finish.iloc[0]<=3)
            row[mode+'_hole']=int(holes.finish.iloc[0]<=3) if len(holes) else 0
        rows.append(row)
    r=pd.DataFrame(rows)
    def report(r):
        a={'races':len(r),'horses':int(r.horses.sum())}
        for m in ['P','Q','R']:
            a[m]={'brier':float(r[m+'_brier'].mean()),**{k:int(r[m+'_'+k].sum()) for k in ['capture','axis','hole']}}
        delta=r.R_brier-r.Q_brier
        a.update(delta=float(delta.mean()),CI95=ci_by_day(r,delta))
        return a
    res={'train_races':int(d[train].race_id.nunique()),'train_horses':int(train.sum()),'test':report(r),'2025':report(r[r.year==2025]),'2026':report(r[r.year==2026])}
    z=res['test'];res['gate']=bool(z['races']>=100 and z['horses']>=1000 and z['CI95'][1]<0 and res['2025']['delta']<0 and res['2026']['delta']<0 and all(z['R'][k]>=z['Q'][k] for k in ['capture','axis','hole']))
    return res

def main():
    a=argparse.ArgumentParser()
    for k in ['target','lap','db','master','ability','output']:a.add_argument('--'+k,required=True)
    a=a.parse_args()
    t,audit=load(a.target,a.lap);print('load',audit,flush=True)
    t=features(t);print('features',len(t),flush=True)
    grade,ga=graded_only(t,a.db);print('graded',ga,flush=True)
    p,s1=stage1(t,grade)
    out={'audit':audit,'grade_audit':ga,'history_by_year':{str(k):{'races':int(g.race_id.nunique()),'horses':len(g)} for k,g in t.groupby('year')},'stage1':s1}
    out['stage2_market_free']=stage2(p,a.db,a.master,a.ability,False)
    out['stage2_market_proxy']=stage2(p,a.db,a.master,a.ability,True)
    out['adoption_gate']=bool(s1['gate'] and out['stage2_market_free']['gate'])
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(out,ensure_ascii=False,indent=2),flush=True)
if __name__=='__main__':main()
