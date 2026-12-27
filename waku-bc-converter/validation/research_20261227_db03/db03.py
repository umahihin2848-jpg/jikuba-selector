import argparse, itertools, json, sqlite3, zipfile
from collections import Counter
from functools import lru_cache
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.optimize import minimize_scalar
# ordered category keys (mid count, deep count); remaining top3 are 1–4.
KEYS=[(m,d) for m in range(4) for d in range(4-m)]
@lru_cache(None)
def triples(n):
    a=np.array(list(itertools.permutations(range(n),3)),dtype=int)
    m=((a>=4)&(a<9)).sum(axis=1);d=(a>=9).sum(axis=1)
    codes=np.array([KEYS.index((int(x),int(y))) for x,y in zip(m,d)])
    return a,codes
def countprob(odds,beta):
    w=np.asarray(odds,float)**(-beta);w/=w.sum()
    a,c=triples(len(w))
    i,j,k=a.T
    p=w[i]*w[j]/(1-w[i])*w[k]/(1-w[i]-w[j])
    q=np.bincount(c,weights=p,minlength=len(KEYS))
    assert np.all(q>0) and np.isclose(q.sum(),1)
    return q/q.sum()
def tilt(q,o,e,prior=20):
    q=np.asarray(q,float)
    w=q*(o+prior*q)/(e+prior*q)
    return w/w.sum()
def load(db,master):
    with zipfile.ZipFile(master) as z:
        n=next(n for n in z.namelist() if n.endswith("uniform_lap_metrics.csv"))
        lap=pd.read_csv(z.open(n),dtype={"race_id":str}).set_index("race_id")
    with sqlite3.connect(db) as c:
        ed=pd.read_sql_query("select race_id,event_id,year,date,venue,surface,distance,field_declared,complete_results,result_n,market_positive_n from editions",c)
        rr=pd.read_sql_query("select race_id,draw,record_status,market_active,market_odds,pop,finish from runners",c)
    by={k:g for k,g in rr.groupby("race_id")}; rows=[];audit=Counter()
    for r in ed.itertuples(index=False):
        audit["editions"]+=1
        if r.race_id not in lap.index: audit["missing_grade"]+=1;continue
        grade=lap.loc[r.race_id,"grade_actual"]
        f=r.field_declared
        if grade not in ["G1","G2","G3"] or not 12<=f<=18:audit["scope"]+=1;continue
        g=by[r.race_id].sort_values("pop")
        if not (r.complete_results==1 and r.market_positive_n==f and r.result_n==f and len(g)==f and g.draw.is_unique and (g.record_status=="result_record").all() and (g.market_active==1).all() and np.isfinite(g.market_odds).all() and (g.market_odds>1).all() and np.array_equal(g["pop"],np.arange(1,f+1))):
            audit["incomplete_or_invalid"]+=1;continue
        top=g[g.finish<=3]
        if not np.array_equal(np.sort(top.finish),np.array([1,2,3])):audit["top3_ambiguous"]+=1;continue
        m=int(top["pop"].between(5,9).sum());d=int((top["pop"]>=10).sum())
        rows.append(dict(race_id=r.race_id,event=r.event_id,year=r.year,date=r.date,venue=r.venue,surface=r.surface,distance=r.distance,grade=grade,odds=g.market_odds.to_numpy(),outcome=KEYS.index((m,d)),field=f))
        audit["accepted"]+=1
    return pd.DataFrame(rows).sort_values(["date","race_id"]).reset_index(drop=True),dict(audit)
def forecasts(df,beta):
    a=np.stack([countprob(o,beta) for o in df.odds])
    b=a.copy();c=a.copy();h=np.eye(len(KEYS))[df.outcome.to_numpy()];ns=[]
    t=df.date.to_numpy();year=df.year.to_numpy();event=df.event.to_numpy();surface=df.surface.to_numpy();grade=df.grade.to_numpy();distance=df.distance.to_numpy();venue=df.venue.to_numpy()
    for i in range(len(df)):
        past=(t<t[i])&(year>=2020)
        base=past&(surface==surface[i])&(grade==grade[i])&(event!=event[i])&(np.abs(distance-distance[i])<=400)
        same=past&(event==event[i])&(venue==venue[i])&(surface==surface[i])&(distance==distance[i])&(grade==grade[i])
        b[i]=tilt(a[i],h[base].sum(0),a[base].sum(0))
        c[i]=tilt(b[i],h[same].sum(0),b[same].sum(0))
        ns.append(int(same.sum()))
    return a,b,c,np.array(ns)
def score(df,arr):
    y=np.eye(len(KEYS))[df.outcome.to_numpy()]
    mid=np.array([m for m,d in KEYS]);deep=np.array([d for m,d in KEYS])
    r=pd.DataFrame({"year":df.year.to_numpy(),"field":df.field.to_numpy()})
    for name,q in arr.items():
        r[name+"_ll"]=-np.log((q*y).sum(1).clip(1e-15))
        r[name+"_brier"]=((q-y)**2).sum(1)
        for label,mask in [("mid",mid>0),("deep",deep>0)]:
            r[name+"_"+label+"_brier"]=(q[:,mask].sum(1)-y[:,mask].sum(1))**2
        for label,counts in [("mid",mid),("deep",deep)]:
            r[name+"_"+label+"_prediction"]=q@counts
        r[name+"_actual_mid"]=y@mid;r[name+"_actual_deep"]=y@deep
    def report(x):
        out={"races":len(x),"horses":int(x.field.sum())}
        for n in arr:out[n]={k:float(x[n+"_"+k].mean()) for k in ["ll","brier","mid_brier","deep_brier","mid_prediction","deep_prediction","actual_mid","actual_deep"]}
        delta=(x.C_ll-x.B_ll).to_numpy()
        boot=np.random.default_rng(2712).choice(delta,(5000,len(delta)),replace=True).mean(axis=1)
        out["C_minus_B_ll"]=float(delta.mean());out["CI95"]=np.quantile(boot,[.025,.975]).tolist()
        return out
    res={"all":report(r[r.year>=2025]),"2023_24_diagnostic":report(r[r.year.between(2023,2024)])}
    for y in (2025,2026):res[str(y)]=report(r[r.year==y])
    a=res["all"];res["gate_pass"]=bool(a["races"]>=150 and a["CI95"][1]<0 and all(res[str(y)]["C_minus_B_ll"]<0 for y in (2025,2026)) and a["C"]["brier"]<=a["B"]["brier"] and a["C"]["deep_brier"]<=a["B"]["deep_brier"])
    return res
def run(db,master):
    df,audit=load(db,master)
    train=df[df.year<=2019]
    def loss(beta):return np.mean([-np.log(countprob(r.odds,beta)[r.outcome]) for r in train.itertuples()])
    opt=minimize_scalar(loss,bounds=(.5,2),method="bounded",options={"xatol":1e-6})
    assert opt.success
    a,b,c,n=forecasts(df,opt.x)
    return {"audit":audit,"beta":float(opt.x),"calibration_races":len(train),"test_event_history_counts":dict(Counter(map(int,n[df.year>=2025]))),**score(df,{"A":a,"B":b,"C":c})}
if __name__=="__main__":
    p=argparse.ArgumentParser()
    for a in ["db","master","output"]:p.add_argument("--"+a,required=True)
    a=p.parse_args();r=run(a.db,a.master);s=json.dumps(r,indent=2,ensure_ascii=False)+"\n";Path(a.output).write_text(s);print(s)
