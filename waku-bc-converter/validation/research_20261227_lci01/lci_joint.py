import argparse,zipfile,json
from pathlib import Path
import numpy as np,pandas as pd
def load(p):
    with zipfile.ZipFile(p) as z:
        d=pd.read_csv(z.open("arima_v24/検証個票.csv"),dtype={"rid":str})
    d["gcenter"]=d.gap-d.groupby("rid").gap.transform("median")
    d["point"]=d.A-d.gpred; d["truth"]=d.close-d.gcenter
    d["ec"]=d.close-d.A; d["eg"]=d.gcenter-d.gpred
    d["year"]=pd.to_datetime(d.date).dt.year
    races={}
    for rid,g in d.groupby("rid"):
        if not 12<=len(g)<=18 or g.horse.duplicated().any() or not np.isfinite(g[["A","gpred","close","gap","着順","人気"]]).all().all() or (g["着順"]<=3).sum()!=3:continue
        races[rid]=g.sort_values(["point","horse"],ascending=[False,True]).reset_index(drop=True)
    return races
def interp(v,n):
    if len(v)==n:return v.copy()
    return np.interp((np.arange(n)+.5)/n,(np.arange(len(v))+.5)/len(v),v)
def simulations(g,donors,rng,S=4096):
    n=len(g)
    dist=np.array([abs(len(d)-n) for d in donors])
    assert len(dist)>=5
    threshold=np.sort(dist)[4]
    pool=[d for d,v in zip(donors,dist) if v<=threshold]
    e=np.array([interp(d.ec.to_numpy(),n) for d in pool])
    f=np.array([interp(d.eg.to_numpy(),n) for d in pool])
    idx=rng.integers(0,len(pool),S)
    E=e[idx]; F=f[idx];fp=F[rng.permutation(S)]
    def score(ce,ge):
        c=g.A.to_numpy()+ce; h=g.gpred.to_numpy()+ge
        c-=np.median(c,axis=1,keepdims=True);h-=np.median(h,axis=1,keepdims=True)
        return c-h
    return score(E,fp),score(E,F),len(pool)
def crps(s,y):
    S=len(s);sort=np.sort(s,axis=0); w=2*np.arange(1,S+1)-S-1
    return np.mean(np.abs(s-y),axis=0)-(w[:,None]*sort).sum(axis=0)/S**2
def metrics(s,g):
    y=g.truth.to_numpy();top=(g["着順"].to_numpy()<=3)
    win=np.argsort(-s,axis=1,kind="stable")[:,:3]
    prob=np.bincount(win.ravel(),minlength=len(g))/len(s)
    low,high=np.quantile(s,[.1,.9],axis=0);order=np.argsort(-prob,kind="stable")
    return dict(crps=float(crps(s,y).mean()),brier=float(np.mean((prob-top)**2)),coverage=float(((y>=low)&(y<=high)).mean()),width=float((high-low).mean()),logloss=float(-np.mean(top*np.log(np.clip(prob,1e-6,1))+(1-top)*np.log(np.clip(1-prob,1e-6,1)))),capture=int(top[order[:3]].sum()),hole=int((top[order[:5]]&(g["人気"].to_numpy()[order[:5]]>=6)).sum()))
def evaluate(races):
    donor=[g for g in races.values() if g.year.iloc[0]==2024]; rows=[]
    rng=np.random.default_rng(2712)
    for rid,g in sorted(races.items()):
        year=int(g.year.iloc[0])
        if year<2025:continue
        I,J,n=simulations(g,donor,rng)
        row={"year":year,"n":len(g),"donors":n,"point_mae":float(np.abs(g.point-g.truth).mean()),"point_capture":int((g.iloc[:3]["着順"]<=3).sum())}
        for tag,s in [("I",I),("J",J)]:
            assert np.isfinite(s).all()
            for k,v in metrics(s,g).items():row[tag+"_"+k]=v
        rows.append(row)
    df=pd.DataFrame(rows)
    def report(r):
        out={"races":len(r),"horses":int(r.n.sum()),"point_mae":float(r.point_mae.mean()),"point_capture":int(r.point_capture.sum()),"min_donor_pool":int(r.donors.min())}
        for k in ["I","J"]:
            out[k]={m:float(r[k+"_"+m].mean()) if m not in ("capture","hole") else int(r[k+"_"+m].sum()) for m in ("crps","brier","coverage","width","logloss","capture","hole")}
        for m in ("crps","brier"):
            delta=(r["J_"+m]-r["I_"+m]).to_numpy()
            boot=np.random.default_rng(2712).choice(delta,size=(5000,len(delta)),replace=True).mean(axis=1)
            out[m+"_delta"]=float(delta.mean());out[m+"_CI95"]=np.quantile(boot,[.025,.975]).tolist()
        return out
    res={"donor_races":len(donor),"all":report(df)}
    for y in (2025,2026):res[str(y)]=report(df[df.year==y])
    a=res["all"];res["gate_pass"]=bool(a["races"]>=100 and a["horses"]>=1000 and all(a[m+"_CI95"][1]<0 and a[m+"_delta"]<0 and all(res[str(y)][m+"_delta"]<0 for y in (2025,2026)) for m in ("crps","brier")) and a["J"]["capture"]>=a["I"]["capture"])
    return res
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--zip",required=True);p.add_argument("--output",required=True);a=p.parse_args()
    res=evaluate(load(a.zip));s=json.dumps(res,indent=2,ensure_ascii=False)+"\n";Path(a.output).write_text(s);print(s)
