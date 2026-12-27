"""Historical same-run advancement/LCI excess. Outputs aggregates only."""
import argparse,json,sys
from pathlib import Path
from collections import defaultdict
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import OneHotEncoder,StandardScaler
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from scipy.special import softmax
ROOT=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(ROOT/'research_20261227_lci03'),str(ROOT/'research_20261227_pos01')]
import lci03 as lc
import pos01 as pos
import trio01 as trio
import asc01 as asc
import db02
H=['pair_n','pair_y','pair_y_sd','pair_pos','pair_pos_sd','pair_g','pair_front']
PROD='pair_product'
EX='pair_excess'
FEATURES=H+[PROD,EX]
S1={'A':lc.NUM,'B':lc.NUM+H+[PROD],'J':lc.NUM+FEATURES}
S2={'P0':pos.C,'Q':pos.C+['lci_A'],'I':pos.C+['lci_A']+H+[PROD,'lci_x_adv','delta_B'],
    'J':pos.C+['lci_A']+H+[PROD,'lci_x_adv','delta_B',EX]}

def pair_summary(hist,distance):
    # Same rolling valid LCI history, subset with actual early->4C and closing from the same row.
    recent=[v for v in hist if abs(v[0]-distance)<=400][-12:]
    vals=np.asarray([v[1:] for v in recent if np.isfinite(v[2])],float)
    if not len(vals):return [0,0,0,0,0,0,.5,0,0]
    y,g,front=vals.T; a=np.maximum(g,0);n=len(y);w=n/(n+3) if n>=3 else 0.
    product=w*y.mean()*a.mean()
    excess=w*np.mean((y-y.mean())*(a-a.mean()))
    return [n,y.mean(),y.std(),a.mean(),a.std(),g.mean(),front.mean(),product,excess]

def pair_features(h):
    h=h.sort_values(['date','race_id','horse_no']).reset_index(drop=True).copy()
    hist=defaultdict(list);out=np.zeros((len(h),len(FEATURES)))
    for _,day in h.groupby('date',sort=True):
        for r in day.itertuples():out[r.Index]=pair_summary(hist[(r.reg,r.surface)],r.distance)
        for r in day.itertuples():hist[(r.reg,r.surface)].append([r.distance,r.y,r.advance,r.front])
    h[FEATURES]=out
    h['pair_supported']=h.pair_n>=3
    return h

def stage1(h,g):
    pred=[];trainmeta={}
    for lo,hi,end in [(2023,2023,2022),(2024,2024,2023),(2025,2026,2024)]:
        tr=h[h.year.between(2017,end)];te=g[g.year.between(lo,hi)].copy()
        trainmeta[str(lo)]={'races':int(tr.race_id.nunique()),'runs':len(tr)}
        for tag,cols in S1.items():
            m=make_pipeline(ColumnTransformer([('num',make_pipeline(SimpleImputer(strategy='median'),StandardScaler()),cols),('cat',OneHotEncoder(handle_unknown='ignore'),lc.CAT)]),Ridge(alpha=10,solver='lsqr'))
            m.fit(tr[cols+lc.CAT],tr.y)
            te[tag]=m.predict(te[cols+lc.CAT])
        pred.append(te)
    p=pd.concat(pred,ignore_index=True);rows=[]
    for _,g in p.groupby('race_id'):
        a=g.advance>=.15;holes=(g.finish<=3)&(g.popularity>=6)
        r={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'surface':g.surface.iloc[0],'n':len(g),'support':int(g.pair_supported.any()),'support_n':int(g.pair_supported.sum()),'advancing_n':int(a.sum()),'holes':int(holes.sum())}
        for k in S1:
            err=(g[k]-g.y).abs()
            r[k+'_mae']=float(err.mean());r[k+'_advance_mae']=float(err[a].mean()) if a.any() else np.nan
            r[k+'_holes']=int(holes.loc[g.sort_values([k,'horse_no'],ascending=[False,True]).head(5).index].sum())
        rows.append(r)
    rows=pd.DataFrame(rows)
    def summary(r):
        o={'races':len(r),**{k:int(r[k].sum()) for k in ['n','support','support_n','advancing_n','holes']}}
        if not len(r):return o
        for k in S1:o[k]={'mae':float(r[k+'_mae'].mean()),'advance_mae':float(r[k+'_advance_mae'].mean()) if r[k+'_advance_mae'].notna().any() else None,'holes':int(r[k+'_holes'].sum())}
        for k in ['A','B']:o['J_minus_'+k]=lc.ci(r,r.J_mae-r[k+'_mae'],.975)
        return o
    final=rows[rows.year>=2025]
    o={'training':trainmeta,**{str(y):summary(rows[rows.year==y]) for y in [2023,2024,2025,2026]},'final':summary(final),'supported_diagnostic':summary(final[final.support==1]),'turf':summary(final[final.surface=='芝']),'dirt':summary(final[final.surface=='ダ'])}
    z=o['final'];o['gate']=bool(z['races']>=100 and z['n']>=1000 and z['support']>=100 and all(z['J_minus_'+k][2]<0 and all(o[str(y)]['J_minus_'+k][0]<0 for y in [2025,2026]) for k in ['A','B']) and z['J']['holes']>=max(z[k]['holes'] for k in ['A','B']))
    return p,o

def models(d):
    tr=d[d.year.between(2023,2024)]
    groups=[g for _,g in tr.groupby('race_id',sort=False)]
    orders=[np.argsort(g.finish.to_numpy())[:3] for g in groups]
    m={}
    for k,cols in S2.items():
        s=StandardScaler().fit(tr[cols])
        b=trio.fit_pl_fast([s.transform(g[cols]) for g in groups],orders)
        m[k]=(s,b)
    return m,{'races':len(groups),'horses':len(tr)}

def stage2(p,d):
    extra=p[['race_id','horse_no','A','B',*FEATURES,'pair_supported']].rename(columns={'A':'lci_A','B':'lci_B'})
    d=d.merge(extra,on=['race_id','horse_no'],how='inner',validate='one_to_one')
    d=d[d.groupby('race_id').horse_no.transform('size')==d.field].copy()
    d['lci_x_adv']=d.lci_A*d.advance;d['delta_B']=d.lci_B-d.lci_A
    assert np.isfinite(d[S2['J']]).all().all()
    mods,meta=models(d);fixed=[];shadow=[];allr=[]
    for _,g in d[d.year>=2025].groupby('race_id',sort=False):
        c,I=trio.set_design(len(g));p={k:asc.probs(softmax(s.transform(g[S2[k]])@b),3)[0] for k,(s,b) in mods.items()}
        assert all(np.isclose(v.sum(),1) for v in p.values())
        true=g.finish.to_numpy()<=3;hole=true&(g.popularity.to_numpy()>=6)
        row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'surface':g.surface.iloc[0],'n':len(g),'support':int(g.pair_supported.any()),'support_n':int(g.pair_supported.sum()),'holes':int(hole.sum())}
        for k,v in p.items():
            mar=v@I;order=np.argsort(-mar,kind='stable')
            row[k+'_brier']=float(np.mean((mar-true)**2));row[k+'_top3']=int(true[order[:3]].sum());row[k+'_top4_hole']=int(hole[order[:4]].sum())
        allr.append(row)
        a=int(g.axis.iloc[0]);sh=int(np.argmax(p['P0']@I))
        if a:fixed.append(pos.context(g,c,p,int(np.flatnonzero(g.horse_no.to_numpy()==a)[0]),'fixed'))
        shadow.append(pos.context(g,c,p,sh,'shadow'))
    f=pd.DataFrame(fixed);s=pd.DataFrame(shadow);a=pd.DataFrame(allr)
    def summarize(r):
        hits=r[r.axis_event==1];holes=hits[hits.hole_event==1]
        out={'races':len(r),'axis_events':len(hits),'hole_events':len(holes),'hole_n':int(holes.hole_n.sum())}
        for k in S2:
            out[k]={c:int(r[k+'_'+c].sum()) for c in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole','union_partner']}
            for c in ['cond_nll','axis_nll','cond_brier']:out[k][c]=pos.mean(r[k+'_'+c])
        for k in ['I','Q','P0']:
            out['J_minus_'+k]={'cand_hole':pos.ratio_ci(holes,holes.J_cand_hole-holes[k+'_cand_hole'],'hole_n'),
                               'cond_nll':trio.interval(hits,hits.J_cond_nll-hits[k+'_cond_nll'],.975) if len(hits) else None,
                               'axis_nll':trio.interval(r,r.J_axis_nll-r[k+'_axis_nll'],.975) if len(r) else None}
        return out
    def full(r):
        o={'races':len(r),**{k:int(r[k].sum()) for k in ['n','support','support_n','holes']}}
        for k in S2:o[k]={'brier':float(r[k+'_brier'].mean()),'top3':int(r[k+'_top3'].sum()),'top4_hole':int(r[k+'_top4_hole'].sum())}
        for k in ['I','Q']:o['J_minus_'+k]=lc.ci(r,r.J_brier-r[k+'_brier'],.975)
        return o
    out={'training':meta,'fixed':summarize(f),'shadow':summarize(s),'all':full(a),
        **{str(y):{'fixed':summarize(f[f.year==y]),'shadow':summarize(s[s.year==y]),'all':full(a[a.year==y])} for y in [2025,2026]}}
    z=out['fixed'];a=out['all'];out['gate']=bool(z['axis_events']>=50 and z['hole_events']>=30 and a['races']>=100 and a['n']>=1000 and a['support']>=100
       and all(z['J_minus_'+b]['cand_hole']['CI'][0]>0 and all(out[str(y)]['fixed']['J']['cand_hole']>=out[str(y)]['fixed'][b]['cand_hole'] for y in [2025,2026]) for b in ['I','Q'])
       and all(z['J'][k]>=max(z[b][k] for b in ['P0','Q','I']) for k in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole'])
       and all(z['J'][k]<=min(z[b][k] for b in ['I','Q']) for k in ['cond_nll','axis_nll','cond_brier']) and a['J']['brier']<=min(a['I']['brier'],a['Q']['brier']) and a['J']['top4_hole']>=max(a['I']['top4_hole'],a['Q']['top4_hole']))
    return out

def main():
    ap=argparse.ArgumentParser()
    for k in ['db','master','ability','history','laps','umade','archive','output']:ap.add_argument('--'+k,required=True)
    ap.add_argument('--results',nargs=2,required=True);a=ap.parse_args()
    h,audit=lc.prepare(a);print('LCI03 source',h.race_id.nunique(),len(h),flush=True)
    hist=pos.history_source(a.umade)
    hh=hist[['rid','regkey','surface','date','front','advance']].rename(columns={'rid':'id','regkey':'position_reg','surface':'position_surface','date':'position_date'})
    h=h.merge(hh,on='id',how='left',validate='one_to_one')
    matched=h.position_reg.notna()
    assert (h.loc[matched,'position_reg']==h.loc[matched,'reg']).all()
    assert (h.loc[matched,'position_surface']==h.loc[matched,'surface']).all()
    assert (h.loc[matched,'position_date']==h.loc[matched,'date']).all()
    h=lc.features(h);h=pair_features(h)
    g,ga=lc.graded_only(h,a.db);print('paired source',int(h.advance.notna().sum()),'grade',ga,flush=True)
    p,s1=stage1(h,g);print('stage1 final',s1['final'],flush=True)
    # A and previous LCI03 A must match exactly within numerical tolerance.
    previous=json.loads((ROOT/'research_20261227_lci03/results.json').read_text())
    control_diff=abs(s1['final']['A']['mae']-previous['stage1']['final']['A']['mae'])
    assert control_diff<1e-8,control_diff
    d,da=db02.join(a.db,a.master,a.ability);raw,oa=asc.load(a.db,a.archive,a.master)
    d['axis']=d.race_id.map(raw.drop_duplicates('race_id').set_index('race_id').axis).fillna(0).astype(int)
    d['regkey']=d.horse_name.map(asc.norm)+'|'+(d.year-d.age).astype(int).astype(str);d['m3Rank']=d.m3_rank
    d=pos.features(d,hist)
    s2=stage2(p,d);print('stage2 fixed',s2['fixed'],flush=True);print('stage2 all',s2['all'],flush=True)
    z=p[(p.year>=2025)&p.pair_supported]
    out={'source_audit':audit,'grade_audit':ga,'ability_audit':da,'axis_archive_audit':oa,'history_position_rows':int(matched.sum()),'history_joint_rows':int(h.advance.notna().sum()),
         'prior_A_control_mae_difference':control_diff,'index_distribution':{'runs':len(z),'races':int(z.race_id.nunique()),'quantiles':np.quantile(z.pair_excess,[.1,.25,.5,.75,.9]).tolist(),'positive':int((z.pair_excess>0).sum())},
         'stage1':s1,'stage2':s2,'historical_gate':bool(s1['gate'] and s2['gate']),'production_gate':False}
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
if __name__=='__main__':main()
