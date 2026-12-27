"""Historical-only ASC: scenario mixture vs a single PL with identical marginals."""
import argparse,json,sqlite3,zipfile,unicodedata
from pathlib import Path
from collections import defaultdict,deque,Counter
from itertools import combinations,permutations
from functools import lru_cache
import numpy as np
import pandas as pd
from scipy.special import softmax
from scipy.optimize import minimize,root
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler,OneHotEncoder
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import make_pipeline

def norm(s):return ''.join(unicodedata.normalize('NFKC',str(s)).split())
def readzip(z,suffix,**kwargs):
    with zipfile.ZipFile(z) as f:
        ns=[n for n in f.namelist() if n.endswith(suffix)]
        if len(ns)!=1:raise ValueError(ns)
        return pd.read_csv(f.open(ns[0]),**kwargs)

def load(db,archive,master):
    a=readzip(archive,'c_rank/horse_level_results.csv',dtype={'race_id':str})
    axis=readzip(archive,'archived_c_rank_sum_axis_gate.csv',dtype={'rid':str})
    lap=readzip(master,'uniform_lap_metrics.csv',dtype={'race_id':str})[['race_id','grade_actual']]
    with sqlite3.connect(db) as c:
        ed=pd.read_sql_query('select race_id,date,year,venue,surface,distance,going,rpci,field_declared,complete_results,result_n,market_positive_n from editions',c).merge(lap,on='race_id',how='left')
        rr=pd.read_sql_query('select race_id,old,draw,horse,reg,date,record_status,market_active,market_odds,pop,finish,age from runners',c)
    ed=ed.sort_values(['date','race_id']).reset_index(drop=True)
    # Past-date course-demand proxy. Actual scenario never input at target prediction.
    v=ed.rpci.to_numpy(float);dates=ed.date.to_numpy();sur=ed.surface.to_numpy();di=ed.distance.to_numpy()
    prior=np.full(len(ed),np.nan)
    for i in range(len(ed)):
        m=(dates<dates[i])&(sur==sur[i])&np.isfinite(v)
        close=m&(np.abs(di-di[i])<=200)
        if close.sum()>=10:prior[i]=np.median(v[close])
        elif m.sum()>=10:prior[i]=np.median(v[m])
    ed['prior_rpci']=prior;ed['scenario']=(v<=prior).astype(int)
    rd={rid:g.sort_values('draw') for rid,g in rr.groupby('race_id')}
    ed=ed.set_index('race_id')
    # Old eight-digit ID plus date, never numeric rounding.
    ax={(r.rid,r.date):r for r in axis.itertuples()}
    seen=set();accepted=[];audit=Counter()
    for rid,g in a.groupby('race_id'):
        audit['archive_races']+=1
        if rid not in rd or rid not in ed.index: audit['missing']+=1;continue
        r=rd[rid]; e=ed.loc[rid];g=g.sort_values('horse_no').copy();f=int(e.field_declared)
        if not (12<=f<=18 and e.complete_results==1 and len(g)==len(r)==f==e.result_n==e.market_positive_n and (r.record_status=='result_record').all() and (r.market_active==1).all() and r.draw.is_unique and r.finish.nunique()==f and r.finish.between(1,f).all() and np.isfinite(e.prior_rpci) and e.grade_actual in ('G1','G2','G3')):
            audit['scope_integrity']+=1;continue
        if not (np.array_equal(g.horse_no,r.draw) and np.array_equal(g.horse_name.map(norm),r.horse.map(norm)) and np.array_equal(g.finish,r.finish) and np.array_equal(g.popularity,r['pop']) and np.allclose(g.odds,r.market_odds,atol=.05,rtol=0) and (g.date==e.date).all() and (r.date==e.date).all() and (g.grade==e.grade_actual).all() and (g.field==f).all() and g['rank'].between(1,f).all() and g.m3Rank.between(1,f).all() and np.isfinite(g[['gap','ability_hist_n']]).all().all() and np.array_equal(g.age,r.age)):
            audit['mismatch']+=1;continue
        g['regkey']=g.horse_name.map(norm)+'|'+(g.year-g.age).astype(int).astype(str)
        g['axis']=0
        old=r.old.str[:8].unique()
        key=(old[0],e.date) if len(old)==1 else None
        if key in ax:
            x=ax[key]
            arow=g[g.horse_no==x.axis]
            if len(arow)==1 and float(x.cal)>=.5 and int(arow.finish.iloc[0])==int(x.finish) and int(x.n)==f and x.grade==e.grade_actual and x.surface==e.surface and int(x.distance)==int(e.distance):
                g['axis']=int(x.axis);seen.add(key)
            else:audit['axis_mismatch']+=1
        for k in ['venue','surface','distance','going','prior_rpci','scenario']:g[k]=e[k]
        accepted.append(g);audit['accepted']+=1
    d=pd.concat(accepted,ignore_index=True).sort_values(['date','race_id','horse_no']).reset_index(drop=True)
    audit['axis_archive']=len(axis);audit['axis_accepted']=len(seen)
    return d,dict(audit)

def positions(d,path):
    m={'レースID(新)':'rid','馬名':'horse','芝・ダ':'surface','年齢':'age','頭数':'field','着順':'finish','1角':'c1','2角.1':'c2','3角.1':'c3','4角.1':'c4'}
    u=pd.read_csv(path,encoding='cp932',usecols=list(m),dtype=str).rename(columns=m).drop_duplicates()
    u=u[~u.rid.duplicated(keep=False)&u.rid.str.fullmatch(r'20\d{16}',na=False)&u.rid.str[:8].between('20160101','20261004')].copy()
    u['date']=pd.to_datetime(u.rid.str[:8],format='%Y%m%d').dt.strftime('%Y-%m-%d')
    for k in ['age','field','c1','c2','c3','c4','finish']:u[k]=pd.to_numeric(u[k].map(norm),errors='coerce')
    u['corner']=u[['c1','c2','c3','c4']].where(u[['c1','c2','c3','c4']].gt(0)).bfill(axis=1).iloc[:,0]
    u=u[(u.age.between(2,15))&u.field.between(2,18)&u.finish.between(1,u.field)&u.corner.between(1,u.field)&u.surface.isin(['芝','ダ'])].copy()
    u['regkey']=u.horse.map(norm)+'|'+(u.date.str[:4].astype(int)-u.age).astype(int).astype(str)
    u['front']=1-(u.corner-1)/(u.field-1)
    h=defaultdict(lambda:deque(maxlen=5));ug={k:g for k,g in u.groupby('date')}
    dg={k:g for k,g in d.groupby('date')}
    front=np.full(len(d),.5);count=np.zeros(len(d))
    for date in sorted(set(ug)|set(dg)):
        if date in dg:
            for x in dg[date].itertuples():
                v=h[(x.regkey,x.surface)]
                if v:front[x.Index]=np.mean(v);count[x.Index]=len(v)
        if date in ug:
            for x in ug[date].itertuples():
                h[(x.regkey,x.surface)].append(x.front)
    d=d.copy();d['front']=front;d['front_n']=count
    return d

def design(d):
    d=d.copy();d['aq']=1-(d['rank']-1)/(d.field-1);d['mq']=1-(d.m3Rank-1)/(d.field-1)
    d['history']=np.log1p(d.ability_hist_n);d['front_hist']=np.log1p(d.front_n);d['turf']=(d.surface=='芝').astype(float)
    d['front_avg']=d.groupby('race_id').front.transform('mean')
    d['front_pressure']=d.groupby('race_id').front.transform(lambda x:(x>=2/3).mean())
    d['front_sd']=d.groupby('race_id').front.transform('std')
    d['front_xavg']=d.front*d.front_avg;d['front_xturf']=d.front*d.turf;d['front_xdist']=d.front*d.distance/2000
    return d
BASE=['aq','mq','gap','history','front','front_hist','front_xavg','front_xturf','front_xdist']
RNUM=['distance','field','prior_rpci','front_avg','front_pressure','front_sd']
RCAT=['venue','surface','grade','going']
def fit_pl(x,orders):
    # x is list of same-race design arrays; all outcomes top3 valid.
    p=x[0].shape[1]
    def objective(b):
        loss=np.sum(b*b);grad=2*b
        for z,order in zip(x,orders):
            available=np.ones(len(z),bool)
            for i in order:
                a=z[available];logits=a@b;w=softmax(logits)
                loss-=float(z[i]@b-np.logaddexp.reduce(logits))
                grad+=w@a-z[i]
                available[i]=False
        return loss,grad
    res=minimize(objective,np.zeros(p),jac=True,method='L-BFGS-B',options={'maxiter':200,'ftol':1e-10})
    if not res.success:raise RuntimeError(res.message)
    return res.x
def sx(g,s):
    f=g.front.to_numpy()-.5
    return np.column_stack([f*(s-.5),f*f*(s-.5)])

@lru_cache(None)
def comb_indices(n,k):
    c=np.array(list(combinations(range(n),k)),dtype=int)
    ps=list(permutations(range(k)))
    return c,ps
def probs(weights,k):
    w=np.asarray(weights,float);n=len(w);c,ps=comb_indices(n,k)
    p=np.zeros(len(c))
    for order in ps:
        a=w[c[:,order[0]]];b=w[c[:,order[1]]]
        part=a*b/(1-a)
        if k==3:part=part*w[c[:,order[2]]]/(1-a-b)
        p+=part
    m=np.bincount(c.ravel(),weights=np.repeat(p,k),minlength=n)
    return p,m

def match_marginal(target,k,init):
    def f(b):
        w=softmax(np.r_[b,0.])
        return probs(w,k)[1][:-1]-target[:-1]
    x=np.log(init[:-1]/init[-1])
    sol=root(f,x,method='hybr',options={'xtol':1e-9})
    w=softmax(np.r_[sol.x,0.]);p,m=probs(w,k)
    if np.max(np.abs(m-target))>1e-6:raise ValueError('marginal matching failed')
    return p

def score(g,k,weights_d,w0,w1,sc):
    axis=int(g.axis.iloc[0]);ai=np.flatnonzero(g.horse_no.to_numpy()==axis)[0]
    c,_=comb_indices(len(g),k);mask=(c==ai).any(axis=1)
    pd0,md=probs(weights_d,k);p0,m0=probs(w0,k);p1,m1=probs(w1,k)
    mix=(1-sc)*p0+sc*p1;m=(1-sc)*m0+sc*m1
    matched=match_marginal(m,k,(1-sc)*w0+sc*w1)
    # all combinations containing the axis, and one complementary no-axis event
    truth=np.sort(np.flatnonzero(g.finish.to_numpy()<=k))
    idx=np.flatnonzero(np.all(c==truth,axis=1))[0]
    inaxis=bool(mask[idx]);cand=np.flatnonzero(mask);cap=2 if k==2 else 6
    rank=g['rank'].to_numpy()+g.m3Rank.to_numpy()
    b=cand[np.argsort(rank[c[cand]].sum(axis=1),kind='stable')[:cap]]
    actual_hole=bool(inaxis and (g.popularity.to_numpy()[truth[truth!=ai]]>=6).any())
    out={'event':int(inaxis),'hole_event':int(actual_hole),'rank_hit':int(idx in b),'rank_hole':int(actual_hole and idx in b)}
    for name,p in [('D',pd0),('E',mix),('matched',matched)]:
        q=p[mask].sum(); likelihood=p[idx] if inaxis else 1-q
        b=cand[np.argsort(-p[cand],kind='stable')[:cap]]
        out[name+'_nll']=-float(np.log(max(likelihood,1e-14)))
        out[name+'_hit']=int(idx in b);out[name+'_hole']=int(actual_hole and idx in b)
        out[name+'_axis_p']=float(q)
        if inaxis:out[name+'_cond_nll']=-float(np.log(max(p[idx]/q,1e-14)))
        else:out[name+'_cond_nll']=np.nan
    out['scenario_axis_shift']=float(sc*(m1[ai]-m[ai])/m[ai])
    return out

def run_period(d,train_end,lo,hi):
    tr=d[d.year.between(2017,train_end)];te=d[d.year.between(lo,hi)]
    r=tr.drop_duplicates('race_id');s=te.drop_duplicates('race_id')
    cl=make_pipeline(ColumnTransformer([('num',StandardScaler(),RNUM),('cat',OneHotEncoder(handle_unknown='ignore'),RCAT)]),LogisticRegression(C=.1,max_iter=1000))
    cl.fit(r[RNUM+RCAT],r.scenario);s=s.copy();s['pred']=cl.predict_proba(s[RNUM+RCAT])[:,1]
    ss=s.set_index('race_id').pred
    scaler=StandardScaler().fit(tr[BASE])
    x=[];xs=[];o=[]
    for _,g in tr.groupby('race_id',sort=False):
        z=scaler.transform(g[BASE]);x.append(z)
        xs.append(np.column_stack([z,sx(g,g.scenario.iloc[0])]))
        o.append(np.argsort(g.finish.to_numpy())[:3])
    b=fit_pl(x,o);be=fit_pl(xs,o)
    out=[];print('trained',train_end,len(r),len(tr),'scenario_coeff',be[-2:].tolist(),flush=True)
    for rid,g in te[te.axis>0].groupby('race_id',sort=False):
        z=scaler.transform(g[BASE]);w=softmax(z@b)
        w0=softmax(np.column_stack([z,sx(g,0)])@be)
        w1=softmax(np.column_stack([z,sx(g,1)])@be)
        q=float(ss.loc[rid]);row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'n':len(g),'scenario':int(g.scenario.iloc[0]),'pred':q}
        for k in (2,3):
            for key,val in score(g,k,w,w0,w1,q).items():row[str(k)+'_'+key]=val
        out.append(row)
    return pd.DataFrame(out),{'train_races':len(r),'train_horses':len(tr),'test_all_races':len(s),'test_scenario_brier':float(((s.pred-s.scenario)**2).mean()),'train_scenario_rate':float(r.scenario.mean()),'test_constant_brier':float(((r.scenario.mean()-s.scenario)**2).mean()),'scenario_interaction':be[-2:].tolist()}

def summarize(r,k):
    q=str(k)+'_';out={'races':len(r),'horses':int(r.n.sum()),'axis_events':int(r[q+'event'].sum()),'actual_hole_events':int(r[q+'hole_event'].sum())}
    if not len(r):return out
    out['rank']={'hit':int(r[q+'rank_hit'].sum()),'hole':int(r[q+'rank_hole'].sum())}
    for m in ['D','E','matched']:
        out[m]={'nll':float(r[q+m+'_nll'].mean()),'conditional_nll':float(r[q+m+'_cond_nll'].mean()),'hit':int(r[q+m+'_hit'].sum()),'hole':int(r[q+m+'_hole'].sum()),'mean_axis_probability':float(r[q+m+'_axis_p'].mean())}
    for m in ['D','matched']:
        delta=r[q+'E_nll']-r[q+m+'_nll']
        a=r.assign(delta=delta).groupby('date').delta.agg(['sum','count']).to_numpy()
        rng=np.random.default_rng(2712);idx=rng.integers(len(a),size=(5000,len(a)))
        boot=a[idx,0].sum(axis=1)/a[idx,1].sum(axis=1)
        out['E_minus_'+m]={'delta':float(delta.mean()),'CI95':np.quantile(boot,[.025,.975]).tolist()}
    out['mean_abs_scenario_axis_shift']=float(r[q+'scenario_axis_shift'].abs().mean())
    return out

def main():
    a=argparse.ArgumentParser()
    for arg in ['db','archive','master','umade','output']:a.add_argument('--'+arg,required=True)
    a=a.parse_args();d,audit=load(a.db,a.archive,a.master);d=design(positions(d,a.umade))
    print('audit',audit,flush=True)
    v,va=run_period(d,2021,2022,2024);t,ta=run_period(d,2024,2025,2026)
    out={'audit':audit,'history_coverage':float((d.front_n>0).mean()),'validation_model':va,'final_model':ta,'results':{}}
    for k in [2,3]:
        s={name:summarize(r,k) for name,r in [('validation',v),('final',t),('2025',t[t.year==2025]),('2026',t[t.year==2026])]}
        f=s['final'];s['gate']=bool(f['races']>=100 and f['axis_events']>=50 and f['E_minus_matched']['CI95'][1]<0 and all(s[y]['E_minus_matched']['delta']<0 for y in ['2025','2026']) and f['E']['hit']>=max(f['D']['hit'],f['matched']['hit']))
        out['results'][str(k)]=s
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(out,ensure_ascii=False,indent=2),flush=True)
if __name__=='__main__':main()
