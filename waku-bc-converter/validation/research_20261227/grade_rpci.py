"""N-20261227-02. No runtime change. Event-specific past RPCI residual test."""
import argparse,hashlib,json,re,unicodedata
from pathlib import Path
from collections import defaultdict
import numpy as np,pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import make_pipeline
from sklearn.linear_model import Ridge
from sklearn.preprocessing import OneHotEncoder,StandardScaler
from track_context import norm,readcols,VENUES,GRADES,fit_weight

def event_key(t):
    return (norm(t.name),t.course,str(t.cls))
def prior_values(x):
    past=defaultdict(list); records=[]
    # Calculate every prediction on a date before updating any history from that date.
    for _,day in x.sort_values(['date','venue','r']).groupby('date',sort=True):
        for t in day.itertuples():
            v=past[event_key(t)]
            records.append((t.rid,len(v),sum(v)/(len(v)+3)))
        for t in day.itertuples():past[event_key(t)].append(float(t.residual))
    return pd.DataFrame(records,columns=['rid','n_prior','x_event'])

def parse(args):
    s_cols={'年':'yy','月':'mm','日':'dd','場所':'venue','レース番号':'r','レース名':'name',
     'クラスコード':'cls','芝・ダ':'surface','コースコード':'route','距離':'dist','馬場状態':'going','馬名':'horse',
     '頭数':'n','馬番':'num','確定着順':'fin','異常コード':'abnormal'}
    s=pd.concat([readcols(p,s_cols) for p in args.results],ignore_index=True)
    for c in ['name','venue','surface','route','going','horse']:s[c]=s[c].map(norm)
    for c in ['yy','mm','dd','r','cls','dist','n','num','fin','abnormal']:s[c]=pd.to_numeric(s[c],errors='coerce')
    s['date']=pd.to_datetime(dict(year=s.yy+2000,month=s.mm,day=s.dd),errors='coerce').dt.strftime('%Y%m%d')
    s=s[s.cls.isin(GRADES)&s.surface.isin(['芝','ダ'])&s.n.between(12,18)&s.date.between('20160101','20261004')].copy()
    keys=['date','venue','r']
    raw=s.groupby(keys).ngroups
    g=s.groupby(keys);ok=(g.num.transform('size').eq(s.n)&g.num.transform('nunique').eq(s.n)&g.fin.transform(lambda z:z.eq(1).sum()).eq(1)&g.abnormal.transform(lambda z:z.eq(0).all())&g.fin.transform(lambda z:z.gt(0).all()))
    s=s[ok].copy();valid=s.groupby(keys).ngroups
    cols={'日付':'day','場所':'venue','レース名':'name','距離':'dist_raw','着順':'fin','馬番':'num','馬名':'horse','レースID(新)':'runner_id','RPCI':'rpci','クラス名':'cls_name'}
    p=pd.concat([readcols(f,cols) for f in args.pci],ignore_index=True)
    for c in ['name','venue','dist_raw','horse','cls_name']:p[c]=p[c].map(norm)
    p['cls']=p.cls_name.map({'G1':195,'G2':179,'G3':163})
    p=p[p.cls.notna()&p.runner_id.str.fullmatch(r'\d{18}')].copy()
    p['date']=p.runner_id.str[:8];p['rid']=p.runner_id.str[:16]
    p['r']=pd.to_numeric(p.runner_id.str[14:16],errors='coerce')
    p['surface']=p.dist_raw.str[0].replace({'ダ':'ダ','芝':'芝'})
    p['dist']=pd.to_numeric(p.dist_raw.str[1:],errors='coerce')
    for c in ['num','fin','rpci']:p[c]=pd.to_numeric(p[c].map(norm),errors='coerce')
    p=p[p.runner_id.str[8:10].map(VENUES).eq(p.venue)&p.runner_id.str[16:18].astype(int).eq(p.num)
        &p.date.str[2:].eq(p.day.str.strip().str.zfill(6))&p.rpci.between(25,75)]
    mergekeys=keys+['name','cls','surface','dist','horse','num','fin']
    p=p[mergekeys+['rid','rpci']].drop_duplicates()
    p=p[~p.duplicated(mergekeys,False)].copy()
    x=s.merge(p,on=mergekeys,how='inner',validate='one_to_one')
    g=x.groupby(keys)
    ok=g.num.transform('size').eq(x.n)&g.rpci.transform('nunique').eq(1)&g.rid.transform('nunique').eq(1)
    x=x[ok].drop_duplicates(keys).copy()
    assert x.rid.is_unique
    x['year']=x.date.str[:4].astype(int)
    x['course']=x.venue+'|'+x.surface+'|'+x.dist.astype(int).astype(str)+'|'+x.route
    x['course_grade']=x.course+'|'+x.cls.astype(int).astype(str)
    x['grade']=x.cls.astype(int).astype(str)
    x['going_surface']=x.going+'|'+x.surface
    x['season_surface']=((x.date.str[4:6].astype(int)-1)//3+1).astype(str)+'|'+x.surface
    x['surface_dist']=x.surface+'|'+x.dist.astype(int).astype(str)
    return x,{'raw_grade_races':raw,'valid_complete_races':valid,'fully_matched_races':len(x),'by_year':{str(k):int(v) for k,v in x.year.value_counts().sort_index().items()}}

def report(g):
    d={'n':len(g),'n_history':int(g.n_prior.gt(0).sum()),'mean_prior_count':float(g.n_prior.mean())}
    for k in ['A','B']:
        e=g.rpci-g[k];d[k]={'mae':float(np.abs(e).mean()),'rmse':float(np.sqrt(np.mean(e**2))),
          'band_accuracy':float((np.digitize(g.rpci,[45,50,55])==np.digitize(g[k],[45,50,55])).mean())}
    dif=np.abs(g.rpci-g.B)-np.abs(g.rpci-g.A)
    rng=np.random.default_rng(20261227);a=dif.to_numpy()
    d['mae_delta_B_A_ci95']=[float(a.mean()),*map(float,np.quantile(a[rng.integers(len(a),size=(5000,len(a)))].mean(axis=1),[.025,.975]))]
    return d

def main(args):
    x,audit=parse(args);print(audit,flush=True)
    cats=['course','course_grade','grade','going_surface','season_surface','surface_dist'];nums=['n']
    model=make_pipeline(ColumnTransformer([('cat',OneHotEncoder(handle_unknown='ignore'),cats),('num',StandardScaler(),nums)]),Ridge(alpha=10,solver='lsqr'))
    tr=x.year.le(2022)
    model.fit(x.loc[tr,cats+nums],x.loc[tr,'rpci'])
    x['A']=model.predict(x[cats+nums]);x['residual']=x.rpci-x.A
    x=x.merge(prior_values(x),on='rid',how='left',validate='one_to_one')
    dev=x.year.between(2023,2024)
    w=fit_weight(x.loc[dev,'x_event'].to_numpy(),x.loc[dev,'residual'].to_numpy())
    x['B']=x.A+w*x.x_event
    periods={}
    for label,g in [('2023-24',x[dev]),('2025',x[x.year.eq(2025)]),('2026',x[x.year.eq(2026)]),('2025-26',x[x.year.ge(2025)]),
                    ('2025-26 has prior',x[x.year.ge(2025)&x.n_prior.gt(0)])]:
        if len(g):periods[label]=report(g)
    gate=periods['2025-26']['n']>=150 and periods['2025']['mae_delta_B_A_ci95'][0]<0 and periods['2026']['mae_delta_B_A_ci95'][0]<0 and periods['2025-26']['mae_delta_B_A_ci95'][2]<0
    out={'study_id':'N-20261227-02','audit':audit,'training':int(tr.sum()),'dev':int(dev.sum()),'coefficient':w,'periods':periods,
         'retrospective_gate_pass':bool(gate),'production_decision':'HOLD: no actual v1 ensemble comparison or independent future data',
         'input_sha256':{Path(f).name:hashlib.file_digest(open(f,'rb'),'sha256').hexdigest() for f in [*args.results,*args.pci]}}
    Path(args.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps(out,ensure_ascii=False,indent=2),flush=True)

if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--results',nargs=2,required=True);a.add_argument('--pci',nargs=2,required=True);a.add_argument('--output',required=True);main(a.parse_args())
