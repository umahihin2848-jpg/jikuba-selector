"""N-20261227-01: race-level historical context only. Never modifies app ratings."""
import argparse, hashlib, json, re, unicodedata
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import Ridge
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.pipeline import make_pipeline

VENUES={'01':'札幌','02':'函館','03':'福島','04':'新潟','05':'東京','06':'中山','07':'中京','08':'京都','09':'阪神','10':'小倉'}
GRADES={163,179,195}
def norm(s): return unicodedata.normalize("NFKC",str(s)).replace(" ","").strip()
def readcols(path, cols):
    return pd.read_csv(path, encoding='cp932', dtype=str, usecols=cols, keep_default_na=False).rename(columns=cols)
def lap_key(raw):
    try:
        vals=[float(x) for x in str(raw).strip().split('-')]
        if not vals or not all(9 < x < 17 for x in vals):return None
        return tuple(round(10*x) for x in vals)
    except ValueError:return None
def date_parts(s):
    p=re.fullmatch(r'(\d{4})\.(\d{1,2})\.(\d{1,2})',norm(s))
    if p:return f'{int(p[1]):04}{int(p[2]):02}{int(p[3]):02}'
    return ''
def shrink(vals):
    return sum(vals)/(len(vals)+2)
def _parse_sources(args):
    ucols={'日付':'date_raw','開催':'meeting','場所':'venue','R':'r','レース名':'name','クラスコード':'cls',
           '年齢限定':'age','頭数':'n','芝・ダート':'surface','距離':'dist','コース区分':'rail',
           'トラックコード(JV)':'route','馬場状態':'going','レースPCI':'rpci',
           'レースラップタイム':'lap_raw','レースID(新・馬番無16桁)':'rid'}
    u=readcols(args.history,ucols)
    audit={'history_rows':len(u),'unique_history_rids':int(u.rid.nunique())}
    for col in ['meeting','venue','name','age','surface','rail','route','going']:
        u[col]=u[col].map(norm)
    u['date']=u.date_raw.map(date_parts)
    for c in ['r','cls','n','dist','rpci']:u[c]=pd.to_numeric(u[c],errors='coerce')
    # Convert each distinct lap representation once.
    laps={x:lap_key(x) for x in u.lap_raw.unique()}
    u['lap']=u.lap_raw.map(laps)
    u['venue_ok']=u.rid.str[8:10].map(VENUES).eq(u.venue)
    u['r_ok']=pd.to_numeric(u.rid.str[14:16],errors='coerce').eq(u.r)
    u=u[u.rid.str.fullmatch(r'\d{16}') & u.rid.str[:8].eq(u.date) & u.venue_ok & u.r_ok]
    audit['id_valid_rows']=len(u)
    keys=['rid','date','r','venue','meeting','name','cls','age','n','surface','dist','rail','route','going','rpci','lap']
    rr=u[keys].drop_duplicates()
    conflicts=rr.rid.duplicated(False)
    audit['metadata_conflict_rids']=int(rr.loc[conflicts,'rid'].nunique())
    rr=rr[~conflicts].copy()
    rr=rr[rr.surface.isin(['芝','ダ']) & rr.dist.between(1200,2500) & rr.n.ge(5)
          & rr.going.isin(['良','稍','重','不']) & rr.rpci.between(25,75) & rr.lap.notna()
          & rr.date.between('20160101','20261004')]
    rr=rr[rr.lap.map(len).mul(200).eq(rr.dist)].copy()
    audit['eligible_history_races_before_lap_join']=len(rr)
    lcols={'日付':'date_raw','開催':'meeting','レース名':'name','馬場状態':'going','頭数':'n','ラップタイム':'lap_raw'}
    lp=readcols(args.laps,lcols)
    lp['date']=lp.date_raw.map(date_parts)
    for col in ['meeting','name','going']:lp[col]=lp[col].map(norm)
    lp['n']=pd.to_numeric(lp.n,errors='coerce')
    lp['lap']=lp.lap_raw.map({x:lap_key(x) for x in lp.lap_raw.unique()})
    jkeys=['date','meeting','name','going','n','lap']
    lp=lp.dropna(subset=['lap'])
    # Only one exact external row may identify a race.
    lp=lp.loc[~lp.duplicated(jkeys,False),jkeys]
    rr=rr.merge(lp,on=jkeys,how='inner',validate='one_to_one')
    rr['win_sec']=rr.lap.map(sum)/10
    rr['y']=rr.win_sec*1000/rr.dist
    rr['year']=rr.date.str[:4].astype(int)
    rr['season']=((rr.date.str[4:6].astype(int)-1)//3+1).astype(str)
    rr['course']=rr.venue+'|'+rr.surface+'|'+rr.dist.astype(int).astype(str)+'|'+rr.route
    rr['course_rail']=rr.course+'|'+rr.rail
    rr['class_surface']=rr.cls.astype(int).astype(str)+'|'+rr.surface
    rr['age_surface']=rr.age+'|'+rr.surface
    rr['going_surface']=rr.going+'|'+rr.surface
    rr['season_surface']=rr.season+'|'+rr.surface
    rr['rpci_c']=(rr.rpci-50)/5
    rr['rpci_sq']=rr.rpci_c**2
    rr['rpci_dirt']=rr.rpci_c*(rr.surface=='ダ')
    rr['rpci_sq_dirt']=rr.rpci_sq*(rr.surface=='ダ')
    audit['eligible_matched_observation_races']=len(rr)
    scols={'年':'yy','月':'mm','日':'dd','場所':'venue','レース番号':'r','レース名':'name',
           'クラスコード':'cls','芝・ダ':'surface','距離':'dist','馬場状態':'going','頭数':'n',
           '馬番':'num','確定着順':'fin','異常コード':'abnormal','走破タイム':'win_sec'}
    s=pd.concat([readcols(p,scols) for p in args.results],ignore_index=True)
    for c in ['venue','name','surface','going']:s[c]=s[c].map(norm)
    for c in ['yy','mm','dd','r','cls','dist','n','num','fin','abnormal','win_sec']:
        s[c]=pd.to_numeric(s[c],errors='coerce')
    s['date']=pd.to_datetime(dict(year=s.yy+2000,month=s.mm,day=s.dd),errors='coerce').dt.strftime('%Y%m%d')
    s=s[s.cls.isin(GRADES)&s.surface.isin(['芝','ダ'])&s.dist.between(1200,2500)&s.n.between(12,18)].copy()
    k=['date','venue','r'];audit['raw_grade_race_count']=s.groupby(k).ngroups
    # Whole declared race must be present, with normal classified runners, unique numbers, one winner.
    g=s.groupby(k)
    valid=(g.num.transform('size').eq(s.n)&g.num.transform('nunique').eq(s.n)
           &g.fin.transform(lambda x:x.eq(1).sum()).eq(1)
           &g.abnormal.transform(lambda x:x.eq(0).all())
           &g.fin.transform(lambda x:x.gt(0).all()))
    s=s[valid & s.fin.eq(1)].copy()
    audit['valid_grade_targets_before_join']=len(s)
    join=['date','venue','r','name','cls','surface','dist','going','n']
    targets=rr.merge(s[join+['win_sec']].rename(columns={'win_sec':'result_win_sec'}),on=join,how='inner',validate='one_to_one')
    targets=targets[np.isclose(targets.win_sec,targets.result_win_sec,atol=.101,rtol=0)].copy()
    audit['grade_targets_matched']=len(targets)
    audit['target_by_year']={str(k):int(v) for k,v in targets.year.value_counts().sort_index().items()}
    return rr,targets,audit

def add_prior(rr, targets):
    daykeys=['date','venue','surface']
    # Build all observed unique races in actual order; target itself and later races excluded.
    idx={k:g.sort_values('r') for k,g in rr.groupby(daykeys)}
    records=[]
    for t in targets.itertuples():
        g=idx[(t.date,t.venue,t.surface)]
        g=g[g.r<t.r]
        assert (g.date==t.date).all() and (g.r<t.r).all()
        hi=g[g.cls>=67]
        records.append((t.rid,len(hi),len(g),shrink(hi.residual.tolist()),shrink(g.residual.tolist())))
    v=pd.DataFrame(records,columns=['rid','n_high','n_all','x_high','x_all'])
    return targets.merge(v,on='rid',how='left',validate='one_to_one')

def fit_weight(x,y):
    den=float(x@x)
    return float(np.clip((x@y)/den,0,1.5)) if den>0 else 0.

def summary(g):
    res={'n':int(len(g)),'n_hi':int(g.n_high.gt(0).sum()),'n_any':int(g.n_all.gt(0).sum()),
         'n_3plus':int(g.n_all.ge(3).sum()),'avg_high_n':float(g.n_high.mean()),'avg_all_n':float(g.n_all.mean())}
    for label in ['A','B','C']:
        err=g.residual-g[label]
        corr=np.corrcoef(g.residual,g[label])[0,1] if g[label].std()>0 and len(g)>1 else None
        res[label]={'mae':float(np.abs(err).mean()),'rmse':float(np.sqrt(np.mean(err**2))),
                    'corr':float(corr) if corr is not None and np.isfinite(corr) else None}
    return res

def ci(g,a,b):
    dif=np.abs(g.residual-g[a])-np.abs(g.residual-g[b])
    blocks=g.assign(dif=dif).groupby(['date','venue']).dif.agg(['sum','count']).values
    rng=np.random.default_rng(20261227)
    ind=rng.integers(len(blocks),size=(5000,len(blocks)))
    vals=blocks[ind].sum(axis=1);x=vals[:,0]/vals[:,1]
    return [float(dif.mean()),*map(float,np.quantile(x,[.025,.975]))]
def main(args):
    rr,targets,audit=_parse_sources(args)
    print(json.dumps(audit,ensure_ascii=False,indent=2),flush=True)
    cats=['course','course_rail','class_surface','age_surface','going_surface','season_surface']
    nums=['n','rpci_c','rpci_sq','rpci_dirt','rpci_sq_dirt']
    tr=rr.year.le(2022)
    model=make_pipeline(ColumnTransformer([('cat',OneHotEncoder(handle_unknown='ignore'),cats),
                  ('num',StandardScaler(),nums)]),Ridge(alpha=10,solver='lsqr'))
    model.fit(rr.loc[tr,cats+nums],rr.loc[tr,'y'])
    rr['residual']=rr.y-model.predict(rr[cats+nums])
    targets=targets.merge(rr[['rid','residual']],on='rid',validate='one_to_one')
    x=add_prior(rr,targets)
    dev=x.year.between(2023,2024)
    w={k:fit_weight(x.loc[dev,k].to_numpy(),x.loc[dev,'residual'].to_numpy()) for k in ['x_high','x_all']}
    x['A']=0.;x['B']=x.x_high*w['x_high'];x['C']=x.x_all*w['x_all']
    out={'study_id':'N-20261227-01','audit':audit,'stage1_training_races':int(tr.sum()),
         'stage2_dev_targets':int(dev.sum()),'coefficients':w,'periods':{}}
    for label,g in [('2023-24',x[dev]),('2025',x[x.year.eq(2025)]),('2026',x[x.year.eq(2026)]),
                    ('2025-26',x[x.year.ge(2025)]),('2025-26 n_all>=3',x[x.year.ge(2025)&x.n_all.ge(3)]),
                    ('2025-26 芝',x[x.year.ge(2025)&x.surface.eq('芝')]),('2025-26 ダ',x[x.year.ge(2025)&x.surface.eq('ダ')])]:
        if len(g)==0:continue
        out['periods'][label]=summary(g)
        out['periods'][label]['mae_delta_C_B_ci95']=ci(g,'C','B')
        out['periods'][label]['mae_delta_C_A_ci95']=ci(g,'C','A')
    p=out['periods']; gate=(p['2025-26']['n']>=200 and p['2025']['C']['mae']<p['2025']['B']['mae']
       and p['2026']['C']['mae']<p['2026']['B']['mae'] and p['2025-26']['mae_delta_C_B_ci95'][2]<0)
    out['retrospective_gate_pass']=bool(gate)
    out['production_decision']='HOLD: no independent future data or horse-model increment test'
    out['input_sha256']={Path(f).name:hashlib.file_digest(open(f,'rb'),'sha256').hexdigest() for f in [args.history,args.laps,*args.results]}
    Path(args.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(out,ensure_ascii=False,indent=2),flush=True)
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--history',required=True);ap.add_argument('--laps',required=True)
    ap.add_argument('--results',nargs=2,required=True);ap.add_argument('--output',required=True)
    main(ap.parse_args())
