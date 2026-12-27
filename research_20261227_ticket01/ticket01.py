"""Fixed-forecast eight-ticket descriptive comparison. No odds/rule tuning or training."""
import argparse,collections,itertools,json,sqlite3,sys
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.special import softmax
ROOT=Path(__file__).resolve().parent.parent
sys.path[:0]=[str(ROOT/'research_20261227_fusion01'),str(ROOT/'research_20261227_role01')]
import fusion01 as f
import role01
TYPES=['win','place','frame','quinella','wide','exacta','trio','trifecta']
SEC={'win':(102,13,3,2),'place':(141,13,5,2),'frame':(206,13,3,2),'quinella':(245,16,3,4),'wide':(293,16,7,4),'exacta':(453,16,6,4),'trio':(549,18,3,6),'trifecta':(603,19,6,6)}
def pair(a,b):return tuple(sorted((int(a),int(b))))
def make_tickets(a,rest,frames):
    a=int(a);s=list(map(int,rest));assert len(s)==4 and len(set(s))==4 and a not in s
    return {'win':{(a,)},'place':{(a,)},'frame':{pair(frames[a],frames[b]) for b in s},'quinella':{pair(a,b) for b in s},'wide':{pair(a,b) for b in s},
            'exacta':{(a,b) for b in s},'trio':{tuple(sorted((a,b,c))) for b,c in itertools.combinations(s,2)},'trifecta':{(a,b,c) for b,c in itertools.combinations(s,2)}}
def actual_tickets(order,frames):
    a,b,c=map(int,order)
    return {'win':{(a,)},'place':{(a,),(b,),(c,)},'frame':{pair(frames[a],frames[b])},
            'quinella':{pair(a,b)},'wide':set(itertools.combinations(sorted((a,b,c)),2)),'exacta':{(a,b)},'trio':{tuple(sorted((a,b,c)))},'trifecta':{(a,b,c)}}
def load_hr(paths):
    data={};conflict=set()
    for p in paths:
        with open(p,encoding='cp932') as stream:
            for s in stream:
                s=s.rstrip('\r\n')
                if not s.startswith('HR') or not s[11:27].isdigit():continue
                key=s[11:27]
                if key in data and data[key]!=s:conflict.add(key)
                data[key]=s
    return data,conflict
def payouts(s,order,frames,n):
    # Official normal races only, no special payout or refund for any compared pool.
    if s is None or len(s)<102 or s[2] not in '12':raise ValueError('missing/status')
    if s[27:31]!=f'{n:02d}{n:02d}' or s[31:86]!='0'*55:raise ValueError('field/flag')
    expect=actual_tickets(order,frames);out={}
    s=s.ljust(717)
    for k,(st,width,count,keysize) in SEC.items():
        v={}
        for j in range(count):
            chunk=s[st+width*j:st+width*(j+1)]
            if not chunk.strip():continue
            if len(chunk)!=width or not chunk.isdigit():raise ValueError(k+'_format')
            if k=='frame':
                key=(int(chunk[0]),int(chunk[1]))
            else:key=tuple(int(chunk[i:i+2]) for i in range(0,keysize,2))
            if not any(key):continue
            val=int(chunk[keysize:keysize+9])
            if val<100 or key in v:raise ValueError(k+'_price')
            v[key]=val/100
        if set(v)!=expect[k]:raise ValueError(k+'_outcome_mismatch')
        out[k]=v
    return out
def probabilities(nums,weights,tickets,frames):
    n=len(nums);w=np.asarray(weights);i,j,k=np.indices((n,n,n));ok=(i!=j)&(i!=k)&(j!=k);i,j,k=i[ok],j[ok],k[ok]
    prob=w[i]*w[j]/(1-w[i])*w[k]/(1-w[i]-w[j])
    assert np.isclose(prob.sum(),1,atol=1e-10)
    out={m:0. for m in TYPES}
    for x,y,z,p in zip(nums[i],nums[j],nums[k],prob):
        actual=actual_tickets([x,y,z],frames)
        for m in TYPES:
            if tickets[m]&actual[m]:out[m]+=float(p)
    assert all(-1e-10<=v<=1+1e-10 for v in out.values())
    return {m:min(max(v,0.),1.) for m,v in out.items()}
def get_frames(db):
    with sqlite3.connect(db) as c:
        r=pd.read_sql_query('select race_id,draw,frame from runners',c)
    return {k:{int(x.draw):int(x.frame) for x in g.itertuples() if pd.notna(x.frame) and 1<=x.frame<=8} for k,g in r.groupby('race_id')}
def one(g,a,rest,frames,hr,conflict,w=None):
    rid=g.race_id.iloc[0];n=len(g)
    if rid in conflict:raise ValueError('HR conflict')
    if set(frames)!=set(g.horse_no):raise ValueError('frames')
    order=g.sort_values('finish').horse_no.iloc[:3].to_numpy()
    if sorted(g.finish)!=list(range(1,n+1)):raise ValueError('finish')
    pay=payouts(hr.get(rid),order,frames,n)
    tk=make_tickets(a,rest,frames);assert all(12%len(s)==0 for s in tk.values())
    af=int(g.loc[g.horse_no==a,'finish'].iloc[0])
    row={'date':g.date.iloc[0],'year':int(g.year.iloc[0]),'grade':g.grade.iloc[0],'af':af,'companion_n':len(set(rest)&set(order)) if af<=3 else 0}
    pr=probabilities(g.horse_no.to_numpy(),w,tk,frames) if w is not None else None
    for m in TYPES:
        matched=tk[m]&set(pay[m])
        row[m+'_hit']=int(bool(matched));row[m+'_ret']=sum(pay[m][x] for x in matched)/len(tk[m]);row[m+'_points']=len(tk[m])
        if pr is not None:row[m+'_pred']=pr[m]
    assert row['win_hit']==(af==1) and row['place_hit']==(af<=3)
    assert row['wide_hit']==(af<=3 and row['companion_n']>=1) and row['trio_hit']==(af<=3 and row['companion_n']==2)
    assert row['trio_hit']<=row['wide_hit'] and row['quinella_hit']<=row['wide_hit']
    return row
def capture_summary(d):
    n=len(d);o={'races':n}; 
    if n==0:return o
    o['axis']={str(k):int((d.af==k).sum()) for k in [1,2,3]}
    z=d[d.af<=3];o['show_events']=len(z);o['companion_n']={str(i):int((z.companion_n==i).sum()) for i in range(3)}
    o['by_axis_finish']={str(i):{'races':int((d.af==i).sum()),**{m:int(d.loc[d.af==i,m+'_hit'].sum()) for m in TYPES}} for i in [1,2,3]}
    o['tickets']={}
    for k in TYPES:
        x=d[k+'_ret'].to_numpy();hit=d[k+'_hit'].to_numpy();loss=cur=0
        for h in hit:
            cur=0 if h else cur+1;loss=max(loss,cur)
        v={'hit':int(hit.sum()),'hit_rate':float(hit.mean()),'roi':float(x.mean()),'trim3_roi':float(np.sort(x)[:-3].mean()) if n>3 else None,
            'max_losing_run':loss,'mean_points':float(d[k+'_points'].mean())}
        if k+'_pred' in d:
            p=d[k+'_pred'].to_numpy();v.update(mean_pred=float(p.mean()),brier=float(np.mean((p-hit)**2)))
        o['tickets'][k]=v
    return o
def panel_summary(rows,ex,source_n):
    d=pd.DataFrame(rows).sort_values('date',kind='stable').reset_index(drop=True);o={'source_axis_races':source_n,'excluded':dict(ex),'all':capture_summary(d),
      'periods':{k:capture_summary(d[d.year.between(lo,hi)]) for k,lo,hi in [('2016_21',2016,2021),('2022_24',2022,2024),('2025_26',2025,2026)]},
      'years':{str(y):capture_summary(g) for y,g in d.groupby('year')},'grades':{k:capture_summary(g) for k,g in d.groupby('grade')}}
    # Descriptive same-day block estimates, not independent or selection-adjusted.
    for a,b in [('wide','quinella'),('trio','wide'),('place','wide'),('trio','quinella')]:
        o.setdefault('paired',{})[a+'-'+b]={m:f.trio.interval(d,d[a+'_'+m]-d[b+'_'+m],.95) for m in ['ret','hit']}
    return o
def main():
    p=argparse.ArgumentParser()
    for k in ['db','master','ability','history','laps','umade','archive','model','output']:p.add_argument('--'+k,required=True)
    p.add_argument('--results',nargs=2,required=True);p.add_argument('--payouts',nargs=2,required=True);a=p.parse_args()
    hr,conflict=load_hr(a.payouts);frames=get_frames(a.db)
    d,au=f.asc.load(a.db,a.archive,a.master);d=d[d.axis>0];rows=[];ex=collections.Counter()
    for rid,g in d.groupby('race_id',sort=False):
        ax=int(g.axis.iloc[0]);s=g[g.horse_no!=ax].assign(score=lambda x:x['rank']+x.m3Rank).sort_values(['score','horse_no']).horse_no.iloc[:4].tolist()
        try:rows.append(one(g,ax,s,frames[rid],hr,conflict))
        except ValueError as e:ex[str(e)]+=1
    old=panel_summary(rows,ex,int(d.race_id.nunique()));print('LONG',json.dumps(old['all'],ensure_ascii=False),flush=True)
    z,meta=f.prepare(a);z=z[(z.year>=2025)&(z.axis>0)];m=role01.fw.read(a.model);role01.check_model(m);rows=[];ex=collections.Counter()
    for rid,g in z.groupby('race_id',sort=False):
        ax=int(g.axis.iloc[0]);ai=int(np.flatnonzero(g.horse_no.to_numpy()==ax)[0])
        x=m['q'];w=softmax(role01.fw.z(g,x)@x['coef'])
        c,I=f.trio.set_design(len(g));p=f.asc.probs(w,3)[0];_,q,cond,mar,top4,_,_=f.pos.candidate_sets(c,p,ai)
        try: rows.append(one(g,ax,g.horse_no.to_numpy()[top4].tolist(),frames[rid],hr,conflict,w))
        except ValueError as e:ex[str(e)]+=1
    recent=panel_summary(rows,ex,int(z.race_id.nunique()));print('RECENT',json.dumps(recent['all'],ensure_ascii=False),flush=True)
    out={'audit':au,'q_model_sha256':m['model_sha256'],'long':old,'recent':recent,'production_gate':False,'certified_prospective_races':0}
    Path(a.output).write_text(json.dumps(out,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
if __name__=='__main__':main()
