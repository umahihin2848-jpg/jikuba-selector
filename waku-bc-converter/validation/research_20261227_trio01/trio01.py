"""Exact triple-set probability, nested PL, residual pair dependence; aggregates only."""
import argparse,json,sqlite3,sys
from pathlib import Path
from collections import Counter
from functools import lru_cache
import numpy as np
import pandas as pd
from scipy.special import softmax,logsumexp
from scipy.optimize import minimize,root
from sklearn.preprocessing import StandardScaler
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'research_20261227_asc01'))
import asc01 as asc

def full_panel(db,master,archive):
    grade=asc.readzip(master,'uniform_lap_metrics.csv',dtype={'race_id':str})[['race_id','grade_actual']]
    axes=asc.readzip(archive,'/market_axis_gate.csv',dtype={'rid':str})
    ax={(x.rid,x.date):x for x in axes.itertuples()}
    with sqlite3.connect(db) as c:
        ed=pd.read_sql_query('select race_id,date,year,venue,surface,distance,going,field_declared,complete_results,result_n,market_positive_n from editions',c).merge(grade,on='race_id',validate='one_to_one')
        rr=pd.read_sql_query('select race_id,id,old,draw,horse,reg,date,record_status,market_active,market_odds,pop,finish,age from runners',c)
    ed=ed.set_index('race_id');d=[];audit=Counter();accepted_axis=set()
    for rid,g in rr.groupby('race_id',sort=False):
        audit['db_races']+=1;e=ed.loc[rid];f=int(e.field_declared)
        if not (e.grade_actual in ['G1','G2','G3'] and 7<=f<=18 and e.surface in ['芝','ダ']):audit['scope']+=1;continue
        g=g.sort_values('draw').copy()
        if not (e.complete_results==1 and len(g)==f==e.result_n==e.market_positive_n and (g.record_status=='result_record').all() and (g.market_active==1).all() and g.id.is_unique and g.draw.is_unique and g.draw.between(1,18).all() and g.finish.nunique()==f and g.finish.between(1,f).all() and (g.date==e.date).all() and g.market_odds.gt(0).all() and g['pop'].between(1,f).all() and g.age.between(2,15).all() and (g.id.str[:16]==rid).all() and np.array_equal(g.id.str[-2:].astype(int),g.draw)):
            audit['integrity']+=1;continue
        g['regkey']=g.horse.map(asc.norm)+'|'+(int(e.year)-g.age).astype(int).astype(str)
        if not g.regkey.is_unique or (g.horse.map(asc.norm)=='nan').any():audit['identity']+=1;continue
        g=g.rename(columns={'draw':'horse_no','pop':'popularity','market_odds':'odds'})
        g['axis']=0
        old=g.old.str[:8].unique();key=(old[0],e.date) if len(old)==1 else None
        if key in ax:
            x=ax[key];a=g[g.horse_no==x.axis]
            if len(a)==1 and x.cal>=.5 and int(a.finish.iloc[0])==int(x.finish) and int(x.n)==f and x.grade==e.grade_actual and x.surface==e.surface and int(x.distance)==int(e.distance):
                g['axis']=int(x.axis);accepted_axis.add(key)
            else:audit['axis_mismatch']+=1
        for k in ['year','venue','surface','distance','going']:g[k]=e[k]
        g['field']=f;g['grade']=e.grade_actual;d.append(g);audit['accepted']+=1
    audit['axis_archive']=len(axes);audit['axis_accepted']=len(accepted_axis)
    return pd.concat(d,ignore_index=True).sort_values(['date','race_id','horse_no']).reset_index(drop=True),dict(audit)

FRONT=['front','front_hist','front_xavg','front_xturf','front_xdist']
def design(d,market):
    d=d.copy()
    if market:
        d['market_log']=-np.log(d.odds)
        d['strength']=1-(d.popularity-1)/(d.field-1)
        d['turf']=(d.surface=='芝').astype(float)
        d['front_hist']=np.log1p(d.front_n)
        d['front_avg']=d.groupby('race_id').front.transform('mean')
        d['front_xavg']=d.front*d.front_avg;d['front_xturf']=d.front*d.turf;d['front_xdist']=d.front*d.distance/2000
        cols={'A1':['market_log'],'A2':['market_log']+FRONT}
    else:
        d=asc.design(d);d['strength']=(d.aq+d.mq)/2
        cols={'B0':['strength'],'B1':['aq','mq','gap','history'],'B2':['aq','mq','gap','history']+FRONT}
    return d,cols

# same L2=2 penalty as ASC01 objective, packed race variable lengths
def fit_pl_fast(x,orders):
    n=len(x);f=max(len(z) for z in x);p=x[0].shape[1]
    X=np.zeros((n,f,p));avail=np.zeros((n,3,f),bool);obs=np.zeros((n,3,p))
    for r,(z,o) in enumerate(zip(x,orders)):
        X[r,:len(z)]=z
        live=np.arange(len(z))
        for step,j in enumerate(o):
            avail[r,step,live]=True;obs[r,step]=z[j];live=live[live!=j]
    osum=obs.sum(axis=(0,1))
    def fun(b):
        logits=X@b; z=np.where(avail,logits[:,None,:],-np.inf)
        lse=logsumexp(z,axis=2)
        w=np.exp(z-lse[:,:,None]).sum(axis=1)
        loss=lse.sum()-osum@b+b@b
        grad=np.einsum('rf,rfp->p',w,X)-osum+2*b
        return loss,grad
    r=minimize(fun,np.zeros(p),jac=True,method='L-BFGS-B',options={'maxiter':200,'ftol':1e-10})
    if not r.success:raise RuntimeError(r.message)
    return r.x

@lru_cache(None)
def set_design(n):
    c,_=asc.comb_indices(n,3)
    mat=np.zeros((len(c),n));mat[np.arange(len(c))[:,None],c]=1
    return c,mat
def residual_features(p,g):
    c,I=set_design(len(g));f=g.front.to_numpy()*2-1;s=g.strength.to_numpy()*2-1
    F=np.zeros((len(c),3))
    for i,j in [(0,1),(0,2),(1,2)]:
        a,b=c[:,i],c[:,j]
        F[:,0]+=f[a]*f[b];F[:,1]+=s[a]*s[b];F[:,2]+=(f[a]*s[b]+f[b]*s[a])/2
    X=I[:,:-1]
    mean=p@X;xc=X-mean;fc=F-p@F
    cov=xc.T@(p[:,None]*xc)
    beta=np.linalg.solve(cov,xc.T@(p[:,None]*fc))
    return fc-xc@beta

def match_joint(p,z):
    # infer exact roster size from triple count, no assumptions about padding
    n=next(n for n in range(3,19) if n*(n-1)*(n-2)//6==len(p))
    c,I=set_design(n);X=I[:,:-1];target=p@X
    base=np.log(p)+z
    def eval_lambda(a):
        q=softmax(base+X@a);m=q@X;v=X-m
        return q,m,v.T@(q[:,None]*v)
    def fun(a):
        q,m,cov=eval_lambda(a)
        return m-target,cov
    r=root(fun,np.zeros(n-1),jac=True,method='hybr',options={'xtol':1e-10})
    q,m,_=eval_lambda(r.x)
    err=float(np.max(np.abs(q@I-p@I)))
    if err>1e-6:raise ValueError(('match residual',err,r.message))
    return q,err

def fit_joint(rows):
    # residual exponential tilt, in-sample base as announced
    def obj(b):
        loss=b@b;grad=2*b
        for p,F,i in rows:
            z=np.log(p)+F@b;l=logsumexp(z);w=np.exp(z-l)
            loss+=l-z[i];grad+=w@F-F[i]
        return loss,grad
    r=minimize(obj,np.zeros(3),jac=True,method='L-BFGS-B',options={'maxiter':200,'ftol':1e-10})
    if not r.success:raise RuntimeError(r.message)
    return r.x

def train_and_score(d,cols,market,end,lo,hi):
    tr=d[d.year.between(2017,end)];te=d[d.year.between(lo,hi)]
    train=[g for _,g in tr.groupby('race_id',sort=False)]
    orders=[np.argsort(g.finish.to_numpy())[:3] for g in train]
    scalers={};fits={}
    for m,cs in cols.items():
        sc=StandardScaler().fit(tr[cs]);scalers[m]=sc
        fits[m]=fit_pl_fast([sc.transform(g[cs]) for g in train],orders)
    base='A2' if market else 'B2'
    def pr(g,m):
        if m=='A0':w=softmax(g.market_log.to_numpy())
        else:w=softmax(scalers[m].transform(g[cols[m]])@fits[m])
        return asc.probs(w,3)[0]
    rows=[]
    for g in train:
        p=pr(g,base);c,_=set_design(len(g))
        idx=int(np.flatnonzero(np.all(c==np.sort(np.flatnonzero(g.finish.to_numpy()<=3)),axis=1))[0])
        rows.append((p,residual_features(p,g),idx))
    beta=fit_joint(rows)
    print('trained',market,end,len(train),len(tr),'coeffs',beta.tolist(),flush=True)
    out=[]
    for rid,g in te.groupby('race_id',sort=False):
        n=len(g);c,I=set_design(n)
        actual=np.sort(np.flatnonzero(g.finish.to_numpy()<=3))
        idx=int(np.flatnonzero(np.all(c==actual,axis=1))[0])
        a=int(g.axis.iloc[0]);ai=int(np.flatnonzero(g.horse_no.to_numpy()==a)[0]) if a else -1
        axis_event=bool(a and ai in actual);mask=(c==ai).any(axis=1) if a else np.zeros(len(c),bool)
        hole=bool(axis_event and (g.popularity.to_numpy()[actual[actual!=ai]]>=6).any())
        row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'n':n,'axis':int(bool(a)),'axis_event':int(axis_event),'hole_event':int(hole),'grade':g.grade.iloc[0]}
        rank=g.popularity.to_numpy() if market else g['rank'].to_numpy()+g.m3Rank.to_numpy()
        rankorder=np.argsort(rank[c].sum(axis=1),kind='stable');row['rank_full_hit']=int(idx in rankorder[:6])
        axis_rank=rankorder[mask[rankorder]][:6]
        row['rank_axis_hit']=int(idx in axis_rank);row['rank_axis_hole']=int(hole and idx in axis_rank)
        pp={m:pr(g,m) for m in cols}
        if market:pp['A0']=pr(g,'A0')
        pp['J'],err=match_joint(pp[base],residual_features(pp[base],g)@beta);row['match_error']=err
        for m,p in pp.items():
            ind=I[idx];marg=p@I
            order=np.argsort(-p,kind='stable')
            full=order[:6];row[m+'_full_hit']=int(idx in full);row[m+'_full_mass']=float(p[full].sum())
            row[m+'_nll']=-float(np.log(max(p[idx],1e-15)))
            row[m+'_brier']=float((p@p)-2*p[idx]+1)
            row[m+'_ind_brier']=float(np.mean((marg-ind)**2))
            if a:
                axis_q=p[mask].sum();order_a=order[mask[order]][:6]
                row[m+'_axis_q']=float(axis_q);row[m+'_axis_mass']=float(p[order_a].sum())
                row[m+'_axis_hit']=int(idx in order_a);row[m+'_axis_hole']=int(hole and idx in order_a)
                row[m+'_axis_nll']=-float(np.log(max(p[idx] if axis_event else 1-axis_q,1e-15)))
                row[m+'_cond_nll']=-float(np.log(max(p[idx]/axis_q,1e-15))) if axis_event else np.nan
            else:
                for k in ['axis_q','axis_mass','axis_hit','axis_hole','axis_nll','cond_nll']:row[m+'_'+k]=np.nan
        out.append(row)
    return pd.DataFrame(out),{'train_races':len(train),'train_horses':len(tr),'models':{k:v.tolist() for k,v in fits.items()},'pair_coeff':beta.tolist()}

def ece(prob,hit):
    prob=np.asarray(prob);hit=np.asarray(hit);bins=np.minimum((prob*5).astype(int),4)
    return float(sum(abs(prob[bins==i].mean()-hit[bins==i].mean())*(bins==i).mean() for i in range(5) if (bins==i).any()))
def interval(r,delta,level=.95):
    z=r.assign(delta=delta).groupby('date').delta.agg(['sum','count']).to_numpy()
    rng=np.random.default_rng(2712);idx=rng.integers(len(z),size=(5000,len(z)))
    boot=z[idx,0].sum(axis=1)/z[idx,1].sum(axis=1)
    return {'delta':float(delta.mean()),'CI':np.quantile(boot,[(1-level)/2,1-(1-level)/2]).tolist()}
def summary(r,models,comparisons):
    ax=r[r.axis==1];out={'races':len(r),'horses':int(r.n.sum()),'12plus':int((r.n>=12).sum()),'axis_races':len(ax),'axis_events':int(ax.axis_event.sum()),'hole_events':int(ax.hole_event.sum()),'max_match_error':float(r.match_error.max()),'rank_full_hit':int(r.rank_full_hit.sum()),'rank_axis_hit':int(ax.rank_axis_hit.sum()),'rank_axis_hole':int(ax.rank_axis_hole.sum())}
    for m in models:
        x={k:float(r[m+'_'+k].mean()) for k in ['nll','brier','ind_brier','full_mass']}
        x['full_hit']=int(r[m+'_full_hit'].sum());x['full_ECE']=ece(r[m+'_full_mass'],r[m+'_full_hit'])
        x.update({k:float(ax[m+'_'+k].mean()) for k in ['axis_q','axis_mass','axis_nll','cond_nll']})
        x['axis_hit']=int(ax[m+'_axis_hit'].sum());x['axis_hole']=int(ax[m+'_axis_hole'].sum());x['axis_ECE']=ece(ax[m+'_axis_mass'],ax[m+'_axis_hit'])
        out[m]=x
    for m,b in comparisons:
        level=.95 if m=='J' else .983333333333
        out[m+'_minus_'+b]=interval(r,r[m+'_nll']-r[b+'_nll'],level)
        out[m+'_minus_'+b]['axis_NLL_delta']=float((ax[m+'_axis_nll']-ax[b+'_axis_nll']).mean())
    return out
def evaluate(d,market):
    d,cols=design(d,market)
    comparisons=[('A1','A0'),('A2','A1'),('J','A2')] if market else [('B1','B0'),('B2','B1'),('J','B2')]
    models=(['A0'] if market else [])+list(cols)+['J']
    val,va=train_and_score(d,cols,market,2021,2022,2024)
    test,ta=train_and_score(d,cols,market,2024,2025,2026)
    periods={'validation':summary(val,models,comparisons),'final':summary(test,models,comparisons),'2025':summary(test[test.year==2025],models,comparisons),'2026':summary(test[test.year==2026],models,comparisons)}
    f=periods['final'];gates={}
    for m,b in comparisons:
        k=m+'_minus_'+b
        gates[k]=bool(f['races']>=100 and f['horses']>=1000 and f['axis_events']>=50 and f[k]['CI'][1]<0 and all(periods[y][k]['delta']<0 for y in ['2025','2026']) and f[m]['full_hit']>=f[b]['full_hit'] and f[m]['axis_hit']>=f[b]['axis_hit'] and f[k]['axis_NLL_delta']<=0)
    return {'history_coverage':float((d.front_n>0).mean()),'validation_model':va,'final_model':ta,'periods':periods,'gates':gates}
def main():
    ap=argparse.ArgumentParser()
    for k in ['db','archive','master','umade','output']:ap.add_argument('--'+k,required=True)
    a=ap.parse_args()
    p,pa=full_panel(a.db,a.master,a.archive);print('full_audit',pa,flush=True)
    q,qa=asc.load(a.db,a.archive,a.master);print('archive_audit',qa,flush=True)
    p=asc.positions(p,a.umade);q=asc.positions(q,a.umade)
    out={'full_audit':pa,'archive_audit':qa,'full_market_proxy':evaluate(p,True),'archive_market_free':evaluate(q,False)}
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
    print('finished',flush=True)
if __name__=='__main__':main()
