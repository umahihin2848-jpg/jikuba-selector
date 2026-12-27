"""Position-modulated Ability/M3 disagreement, fixed candidate/combination capture."""
import argparse,json,sys
from pathlib import Path
from collections import defaultdict,deque
import numpy as np
import pandas as pd
from scipy.special import softmax
from sklearn.preprocessing import StandardScaler
ROOT=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(ROOT/'research_20261227_trio01'),str(ROOT/'research_20261227_asc01'),str(ROOT/'research_20261227_db02')]
import trio01,asc01 as asc,db02
B1=['aq','mq','gap','history']
B2=B1+trio01.FRONT
C=B2+['relative_front','advance','adv_hist']
D=C+['delta_x_relative','delta_x_advance']
MODELS={'B1':B1,'B2':B2,'C':C,'D':D}

def history_source(path):
    m={'レースID(新)':'rid','馬名':'horse','芝・ダ':'surface','年齢':'age','頭数':'field','着順':'finish','1角':'c1','2角.1':'c2','3角.1':'c3','4角.1':'c4'}
    u=pd.read_csv(path,encoding='cp932',usecols=list(m),dtype=str).rename(columns=m).drop_duplicates()
    u=u[~u.rid.duplicated(keep=False)&u.rid.str.fullmatch(r'20\d{16}',na=False)&u.rid.str[:8].between('20160101','20261004')].copy()
    u['date']=pd.to_datetime(u.rid.str[:8],format='%Y%m%d').dt.strftime('%Y-%m-%d')
    for k in ['age','field','c1','c2','c3','c4','finish']:u[k]=pd.to_numeric(u[k].map(asc.norm),errors='coerce')
    u['corner']=u[['c1','c2','c3','c4']].where(u[['c1','c2','c3','c4']].gt(0)).bfill(axis=1).iloc[:,0]
    u=u[(u.age.between(2,15))&u.field.between(2,18)&u.finish.between(1,u.field)&u.corner.between(1,u.field)&u.surface.isin(['芝','ダ'])].copy()
    u['regkey']=u.horse.map(asc.norm)+'|'+(u.date.str[:4].astype(int)-u.age).astype(int).astype(str)
    u['front']=1-(u.corner-1)/(u.field-1)
    # Earliest listed pre-4C, required distinct earlier corner; preserve strict B2 history.
    pre=u[['c1','c2','c3']].where(u[['c1','c2','c3']].gt(0)).bfill(axis=1).iloc[:,0]
    valid=pre.between(1,u.field)&u.c4.between(1,u.field)
    u['advance']=((pre-u.c4)/(u.field-1)).where(valid,np.nan)
    return u

def summarize_history(v):
    if not v:return .5,0,0.,0
    a=np.asarray(v,float);av=a[np.isfinite(a[:,1]),1];n=len(av)
    return a[:,0].mean(),len(a),av.mean()*n/(n+3) if n else 0.,n

def features(d,u):
    d=d.sort_values(['date','race_id','horse_no']).reset_index(drop=True).copy()
    state=defaultdict(lambda:deque(maxlen=5))
    ug={k:g for k,g in u.groupby('date')};dg={k:g for k,g in d.groupby('date')}
    out=np.zeros((len(d),4))
    for day in sorted(set(ug)|set(dg)):
        if day in dg:
            for x in dg[day].itertuples():out[x.Index]=summarize_history(state[(x.regkey,x.surface)])
        if day in ug:
            for x in ug[day].itertuples():state[(x.regkey,x.surface)].append((x.front,x.advance))
    d[['front','front_n','advance','advance_n']]=out
    d=asc.design(d)
    d['relative_front']=(d.front-d.front_avg)*d.front_n/(d.front_n+3)
    d['adv_hist']=np.log1p(d.advance_n)
    d['delta_x_relative']=(d.aq-d.mq)*d.relative_front
    d['delta_x_advance']=(d.aq-d.mq)*d.advance
    assert np.isfinite(d[D]).all().all()
    return d

def fit(d,start,end):
    tr=d[d.year.between(start,end)]
    groups=[g for _,g in tr.groupby('race_id',sort=False)]
    orders=[np.argsort(g.finish.to_numpy())[:3] for g in groups]
    mod={}
    for m,cols in MODELS.items():
        s=StandardScaler().fit(tr[cols])
        b=trio01.fit_pl_fast([s.transform(g[cols]) for g in groups],orders)
        mod[m]=(s,b)
    meta={'races':len(groups),'horses':len(tr),'models':{m:dict(zip(MODELS[m],b.tolist())) for m,(s,b) in mod.items()}}
    return mod,meta

def score_prob(g,mod):
    result={}
    c,I=trio01.set_design(len(g))
    for m,(s,b) in mod.items():
        logits=s.transform(g[MODELS[m]])@b
        p,_=asc.probs(softmax(logits),3)
        assert np.isclose(p.sum(),1,atol=1e-8) and np.all(p>0)
        result[m]=p
    return c,I,result

def candidate_sets(c,p,a):
    mask=np.any(c==a,axis=1)
    ix=np.flatnonzero(mask)
    q=float(p[ix].sum());cond=p[ix]/q
    pairs=c[ix][c[ix]!=a].reshape(-1,2)
    marginal=np.bincount(pairs.ravel(),weights=np.repeat(cond,2),minlength=int(c.max())+1)
    assert np.isclose(marginal.sum(),2,atol=1e-8)
    roster=np.flatnonzero(np.arange(len(marginal))!=a)
    top4=roster[np.argsort(-marginal[roster],kind='stable')[:4]]
    order=np.argsort(-cond,kind='stable')[:6]
    union=np.unique(pairs[order].ravel())
    return ix,q,cond,marginal,top4,order,union

def context(g,c,p,a,kind):
    actual=np.sort(np.flatnonzero(g.finish.to_numpy()<=3));pop=g.popularity.to_numpy()
    actual_ix=int(np.flatnonzero(np.all(c==actual,axis=1))[0])
    hit=a in actual
    partners=actual[actual!=a] if hit else np.array([],int)
    holes=partners[pop[partners]>=6]
    out={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'kind':kind,'n':len(g),'axis_event':int(hit),'hole_event':int(len(holes)>0),'hole_n':len(holes)}
    for m,v in p.items():
        ix,q,cond,mar,top4,top6,union=candidate_sets(c,v,a)
        local=int(np.flatnonzero(ix==actual_ix)[0]) if hit else -1
        form_hit=bool(hit and np.isin(partners,top4).all())
        pair_hit=bool(hit and local in top6)
        out[m+'_cand_hole']=int(np.isin(holes,top4).sum())
        out[m+'_cand_partner']=int(np.isin(partners,top4).sum())
        out[m+'_form_hit']=int(form_hit);out[m+'_form_hole']=int(form_hit and len(holes)>0)
        out[m+'_pair_hit']=int(pair_hit);out[m+'_pair_hole']=int(pair_hit and len(holes)>0)
        out[m+'_union_hole']=int(np.isin(holes,union).sum());out[m+'_union_partner']=int(np.isin(partners,union).sum())
        out[m+'_union_size']=len(union)
        out[m+'_cond_nll']=-float(np.log(cond[local])) if hit else np.nan
        out[m+'_axis_nll']=-float(np.log(q*cond[local] if hit else 1-q))
        out[m+'_axis_q']=q
        out[m+'_cand_mass']=float(mar[top4].sum())
        out[m+'_cond_brier']=float(np.mean((np.delete(mar,a)-np.delete(np.isin(np.arange(len(mar)),partners).astype(float),a))**2)) if hit else np.nan
    return out

def collect(d,start,end,lo,hi):
    mod,meta=fit(d,start,end)
    rows=[];full=[]
    for _,g in d[d.year.between(lo,hi)].groupby('race_id',sort=False):
        c,I,p=score_prob(g,mod)
        actual=g.finish.to_numpy()<=3
        hole=actual&(g.popularity.to_numpy()>=6)
        r={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'n':len(g),'hole_n':int(hole.sum()),'pos_hist':int((g.front_n>0).sum()),'adv_hist':int((g.advance_n>0).sum())}
        for m,v in p.items():
            mar=v@I;top=np.argsort(-mar,kind='stable')
            r[m+'_brier']=float(np.mean((mar-actual)**2));r[m+'_top3']=int(actual[top[:3]].sum())
            r[m+'_top4_hole']=int(hole[top[:4]].sum())
        full.append(r)
        fixed=int(g.axis.iloc[0]);shadow=int(np.argmax(p['B1']@I))
        if fixed:
            axis=int(np.flatnonzero(g.horse_no.to_numpy()==fixed)[0]);rows.append(context(g,c,p,axis,'fixed'))
        rows.append(context(g,c,p,shadow,'shadow'))
        for a in np.flatnonzero(actual):rows.append(context(g,c,p,int(a),'hypothetical'))
    return pd.DataFrame(rows),pd.DataFrame(full),meta

def ratio_ci(r,delta,den,level=.975):
    if not len(r) or r[den].sum()==0:return None
    a=r.assign(delta=delta).groupby('date')[['delta',den]].sum().to_numpy()
    rng=np.random.default_rng(2712);i=rng.integers(len(a),size=(5000,len(a)))
    dd=a[i,1].sum(axis=1);nn=a[i,0].sum(axis=1)
    v=nn[dd>0]/dd[dd>0]
    return {'delta':float(delta.sum()/r[den].sum()),'CI':np.quantile(v,[(1-level)/2,1-(1-level)/2]).tolist()}
def mean(a):return float(a.mean()) if a.notna().any() else None

def summar(r):
    a=r[r.axis_event==1];h=a[a.hole_n>0]
    o={'contexts':len(r),'axis_events':len(a),'hole_events':len(h),'hole_n':int(h.hole_n.sum())}
    for m in MODELS:
        s={k:int(r[m+'_'+k].sum()) for k in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole','union_partner']}
        s['cand_hole_rate']=s['cand_hole']/o['hole_n'] if o['hole_n'] else None
        s['union_hole_rate']=s['union_hole']/o['hole_n'] if o['hole_n'] else None
        for k in ['cond_brier','cond_nll','axis_nll','axis_q','union_size']:s[k]=mean(r[m+'_'+k])
        s['cand_mass']=mean(a[m+'_cand_mass'])
        o[m]=s
    for b in ['B1','B2','C']:
        m='D';o[m+'_minus_'+b]={
            'cand_hole_rate':ratio_ci(h,h[m+'_cand_hole']-h[b+'_cand_hole'],'hole_n'),
            'cond_nll':trio01.interval(a,a[m+'_cond_nll']-a[b+'_cond_nll'],.975) if len(a) else None,
            'axis_nll':trio01.interval(r,r[m+'_axis_nll']-r[b+'_axis_nll'],.975) if len(r) else None}
    return o

def full_summary(r):
    o={'races':len(r),'horses':int(r.n.sum()),'holes':int(r.hole_n.sum()),'position_hist':int(r.pos_hist.sum()),'advance_hist':int(r.adv_hist.sum())}
    for m in MODELS:o[m]={'brier':mean(r[m+'_brier']),'top3':int(r[m+'_top3'].sum()),'top4_hole':int(r[m+'_top4_hole'].sum())}
    return o
def report(r,f):
    return {**{k:summar(r[r.kind==k]) for k in ['fixed','shadow','hypothetical']},'all_races':full_summary(f)}
def gate(o):
    f=o['final']['fixed']
    if f['axis_events']<50 or f['hole_events']<30:return False
    if not all(f['D_minus_'+b]['cand_hole_rate']['CI'][0]>0 and all(o[str(y)]['fixed']['D']['cand_hole']>=o[str(y)]['fixed'][b]['cand_hole'] for y in [2025,2026]) for b in ['C','B2']):return False
    return bool(all(f['D'][k]>=max(f[b][k] for b in ['B1','B2','C']) for k in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole']) and all(f['D'][k]<=min(f[b][k] for b in ['C','B2']) for k in ['cond_nll','axis_nll','cond_brier']))

def run(d,start,corrected):
    r,f,meta=collect(d,start,2024,2025,2026)
    o={'final_model':meta,'final':report(r,f),'2025':report(r[r.year==2025],f[f.year==2025]),'2026':report(r[r.year==2026],f[f.year==2026])}
    if not corrected:
        rv,fv,mv=collect(d,start,2021,2022,2024)
        o['validation']=report(rv,fv);o['validation_model']=mv
    o['gate']=gate(o)
    return o

def main():
    ap=argparse.ArgumentParser()
    for k in ['db','archive','master','ability','umade','output']:ap.add_argument('--'+k,required=True)
    a=ap.parse_args()
    raw,oa=asc.load(a.db,a.archive,a.master);print('old archive audit',oa,flush=True)
    u=history_source(a.umade);print('history source',len(u),int(u.advance.notna().sum()),flush=True)
    old=features(raw,u)
    # Exact comparison of existing B2's two history fields against previously used producer.
    chk=asc.positions(raw,a.umade)
    assert np.allclose(old.front,chk.front,atol=1e-12) and np.array_equal(old.front_n,chk.front_n)
    o=run(old,2017,False);print('old fixed final',o['final']['fixed'],flush=True)
    v,ca=db02.join(a.db,a.master,a.ability)
    v['axis']=v.race_id.map(raw.drop_duplicates('race_id').set_index('race_id').axis).fillna(0).astype(int)
    v['regkey']=v.horse_name.map(asc.norm)+'|'+(v.year-v.age).astype(int).astype(str)
    v['m3Rank']=v.m3_rank
    vv=features(v,u)
    c=run(vv,2023,True);print('corrected fixed final',c['final']['fixed'],flush=True)
    out={'old_audit':oa,'corrected_audit':ca,'history_audit':{'valid_runs':len(u),'valid_transition_runs':int(u.advance.notna().sum()),'B2_control_match':True},'old_archive':o,'corrected_archive':c,'historical_gate':bool(o['gate'] and c['gate']),'production_gate':False}
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    print('finished',flush=True)
if __name__=='__main__':main()
