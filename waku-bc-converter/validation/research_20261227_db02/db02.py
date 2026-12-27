"""Historical incremental demand test. Inputs are private; only aggregate output."""
import argparse, json, sqlite3, zipfile, unicodedata
from pathlib import Path
from collections import Counter
import numpy as np
import pandas as pd
from scipy.special import expit
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

MET=["speed","top_speed","sustain","accel","decel"]
GC=["g_"+m for m in MET]
EC=["e_"+m for m in MET]
def normalized(x):
    return "".join(unicodedata.normalize("NFKC",str(x)).split())

def profiles(t):
    t=t.sort_values(["date","race_id"]).reset_index(drop=True).copy()
    v=t[MET].to_numpy(float)
    date=t.date.to_numpy(); surface=t.surface.to_numpy(); dist=t.distance.to_numpy()
    venue=t.venue.to_numpy(); going=t.going.to_numpy(); event=t.event_id.to_numpy(); grade=t.grade_actual.to_numpy()
    gen=np.full(v.shape,np.nan); dev=np.zeros_like(v); count=np.zeros(len(t),int)
    hist=np.full(v.shape,np.nan)
    for i in range(len(t)):
        prior=date<date[i]
        other=prior&(event!=event[i])&(surface==surface[i])
        broad=other&(np.abs(dist-dist[i])<=400)
        if not broad.any(): broad=other
        if broad.any():
            base=v[broad].mean(axis=0)
            close=other&(venue==venue[i])&(dist==dist[i])&(going==going[i])
            gen[i]=(v[close].sum(axis=0)+8*base)/(close.sum()+8)
        same=prior&(event==event[i])&(venue==venue[i])&(surface==surface[i])&(dist==dist[i])&(grade==grade[i])
        a=hist[same]; n=np.isfinite(a).sum(axis=0)
        dev[i]=np.nansum(a,axis=0)/(n+4)
        count[i]=same.sum()
        hist[i]=v[i]-gen[i]
    t[GC]=gen;t[EC]=dev;t["prior_editions"]=count
    return t

def load_zip(p, suffix, **kw):
    with zipfile.ZipFile(p) as z:
        names=[n for n in z.namelist() if n.endswith(suffix)]
        if len(names)!=1: raise RuntimeError((suffix,names))
        return pd.read_csv(z.open(names[0]),**kw)

def join(db, master, ability):
    l=load_zip(master,"uniform_lap_metrics.csv",dtype={"race_id":str})
    p=profiles(l)
    a=load_zip(ability,"horse_level_results.csv",dtype={"race_id":str})
    a=a[a.year.between(2023,2026)&a.m3_rank.notna()].copy()
    with sqlite3.connect(db) as c:
        r=pd.read_sql_query("select race_id,draw,horse,date,record_status,market_active,market_odds,pop,finish from runners",c)
        ed=pd.read_sql_query("select race_id,date,field_declared,complete_results,market_positive_n,result_n from editions",c)
    rdict={k:g.set_index("draw").sort_index() for k,g in r.groupby("race_id")}
    pdict=p.set_index("race_id"); edict=ed.set_index("race_id")
    accepted=[];audit=Counter()
    for rid,g in a.groupby("race_id"):
        audit["archive_races"]+=1
        if rid not in rdict or rid not in pdict.index or rid not in edict.index:
            audit["missing_in_db"]+=1; continue
        rr=rdict[rid]; row=pdict.loc[rid]; e=edict.loc[rid]
        f=int(e.field_declared)
        if not 12<=f<=18 or row.grade_actual not in ("G1","G2","G3"):
            audit["scope"]+=1; continue
        if e.complete_results!=1 or e.result_n!=f or e.market_positive_n!=f or len(rr)!=f or len(g)!=f or not rr.index.is_unique or not (rr.record_status=="result_record").all() or not (rr.market_active==1).all():
            audit["incomplete"]+=1;continue
        g=g.set_index("horse_no").sort_index()
        if not g.index.equals(rr.index):
            # indexes numeric; compare values exactly even if labels differ
            if not np.array_equal(g.index.to_numpy(),rr.index.to_numpy()):
                audit["number"]+=1;continue
        if not ((g.horse_name.map(normalized).to_numpy()==rr.horse.map(normalized).to_numpy()).all() and (g.date==e.date).all() and (rr.date==e.date).all() and row.date==e.date and (g.grade==row.grade_actual).all() and (g.field==f).all()):
            audit["identity"]+=1;continue
        if not (np.array_equal(g.finish.to_numpy(),rr.finish.to_numpy()) and np.array_equal(g.popularity.to_numpy(),rr["pop"].to_numpy()) and np.allclose(g.odds,rr.market_odds,atol=.05,rtol=0) and (g.odds>0).all()):
            audit["outcome_market_mismatch"]+=1;continue
        if not (g["rank"].between(1,f).all() and g.m3_rank.between(1,f).all() and (g.finish<=3).sum()==3 and np.isfinite(row[GC].astype(float)).all() and np.isfinite(g[["gap","ability_hist_n"]]).all().all()):
            audit["invalid"]+=1;continue
        g=g.reset_index()
        for key in ["event_id","surface","distance","going","prior_editions",*GC,*EC,*MET]:
            g[key]=row[key]
        accepted.append(g);audit["accepted"]+=1
    if not accepted: raise ValueError(audit)
    return pd.concat(accepted,ignore_index=True).sort_values(["date","race_id","horse_no"]).reset_index(drop=True),dict(audit)

def design(d, market=True):
    d=d.copy()
    d["aq"]=1-(d["rank"]-1)/(d.field-1);d["mq"]=1-(d.m3_rank-1)/(d.field-1)
    delta=d.aq-d.mq
    d["hist"]=np.log1p(d.ability_hist_n);d["logodds"]=np.log(d.odds)
    d["turf"]=(d.surface=="芝").astype(int)
    for k in ["G1","G2"]:d[k]=(d.grade==k).astype(int)
    for k in ["稍","重","不"]:d["going_"+k]=d.going.str.startswith(k).astype(int)
    gcols=["gx_"+m for m in MET]; ecols=["ex_"+m for m in MET]
    for m,g,e in zip(MET,gcols,ecols):
        d[g]=d["g_"+m]*delta;d[e]=d["e_"+m]*delta
    # Center generic demand on training means before interacting, and scale all features only at fit time.
    train=d.year.between(2023,2024)
    for m,g in zip(MET,gcols):d[g]=(d["g_"+m]-d.loc[train,"g_"+m].mean())*delta
    base=["gap","aq","mq","hist","field","distance","turf","G1","G2","going_稍","going_重","going_不",*GC]+(["logodds"] if market else [])
    return d,{"A":base,"B":base+gcols,"C":base+gcols+ecols}

def calibrate(logits):
    lo,hi=-60.,60.
    for _ in range(60):
        mid=(lo+hi)/2
        if expit(logits+mid).sum()>3:hi=mid
        else:lo=mid
    return expit(logits+(lo+hi)/2)

def evaluate(d,cols):
    train=d.year.between(2023,2024);test=d.year>=2025
    y=(d.finish<=3).astype(int)
    q=d.loc[test].copy()
    for model,features in cols.items():
        clf=make_pipeline(StandardScaler(),LogisticRegression(C=.1,max_iter=1000))
        clf.fit(d.loc[train,features],y[train])
        q[model]=clf.decision_function(q[features])
        q[model]=q.groupby("race_id")[model].transform(lambda x:calibrate(x.to_numpy()))
    rows=[]
    for rid,g in q.groupby("race_id"):
        y=(g.finish<=3).astype(int).to_numpy()
        row={"year":int(g.year.iloc[0]),"horses":len(g)}
        for m in cols:
            p=g[m].to_numpy()
            row[m+"_brier"]=np.mean((p-y)**2)
            row[m+"_logloss"]=-np.mean(y*np.log(np.clip(p,1e-10,1))+(1-y)*np.log(np.clip(1-p,1e-10,1)))
            row[m+"_capture"]=int((g.sort_values([m,"horse_no"],ascending=[False,True]).head(3).finish<=3).sum())
            holes=g[g.popularity.between(5,9)&(g.odds<40)].sort_values([m,"horse_no"],ascending=[False,True])
            row[m+"_hole"]=int(holes.iloc[0].finish<=3) if len(holes) else 0
        rows.append(row)
    result=pd.DataFrame(rows)
    def report(r):
        out={"races":len(r),"horses":int(r.horses.sum())}
        for m in cols:out[m]={k:float(r[m+"_"+k].mean()) if k in ("brier","logloss") else int(r[m+"_"+k].sum()) for k in ("brier","logloss","capture","hole")}
        delta=(r.C_brier-r.B_brier).to_numpy()
        rng=np.random.default_rng(2712)
        boot=rng.choice(delta,(5000,len(delta)),replace=True).mean(axis=1)
        out["C_minus_B"]=float(delta.mean());out["CI95"]=np.quantile(boot,[.025,.975]).tolist()
        return out
    out={"train_races":int(d.loc[train,"race_id"].nunique()),"train_horses":int(train.sum()),"all":report(result)}
    for year in [2025,2026]:out[str(year)]=report(result[result.year==year])
    a=out["all"];out["gate_pass"]=bool(a["races"]>=100 and a["horses"]>=1000 and a["CI95"][1]<0 and out["2025"]["C_minus_B"]<0 and out["2026"]["C_minus_B"]<0 and a["C"]["capture"]>=a["B"]["capture"])
    return out

def main():
    ap=argparse.ArgumentParser()
    for arg in ["db","master","ability","output"]:ap.add_argument("--"+arg,required=True)
    a=ap.parse_args(); d,audit=join(a.db,a.master,a.ability)
    res={"audit":audit}
    for market,tag in [(True,"primary_market_proxy"),(False,"secondary_market_free")]:
        x,cols=design(d,market);res[tag]=evaluate(x,cols)
    p=d[d.year>=2025].drop_duplicates("race_id")
    res["demand_diagnostic"]={m:{"generic_MAE":float((p[m]-p["g_"+m]).abs().mean()),"event_MAE":float((p[m]-p["g_"+m]-p["e_"+m]).abs().mean())} for m in MET}
    res["prior_editions_test"]={str(k):int(v) for k,v in p.prior_editions.value_counts().sort_index().items()}
    Path(a.output).write_text(json.dumps(res,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps(res,ensure_ascii=False,indent=2))
if __name__=="__main__":main()
