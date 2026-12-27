"""Audit quoted wide ranges against normal actual payout; no trade/horse selection."""
import argparse,collections,json,sqlite3,sys
from pathlib import Path
import numpy as np
import pandas as pd
ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'research_20261227_ticket01'))
import ticket01 as t
def audit(a):
    ed=t.f.asc.readzip(a.master,'uniform_lap_metrics.csv',dtype={'race_id':str})[['race_id','grade_actual']]
    with sqlite3.connect(a.db) as c:
        ed=pd.read_sql_query('select race_id,year,field_declared,complete_results,result_n,market_positive_n from editions',c).merge(ed,on='race_id',how='left')
        d=pd.read_sql_query('select race_id,old,draw,frame,finish,record_status,market_active,market_odds from runners',c)
    hr,conflict=t.load_hr(a.payouts);groups={k:g for k,g in d.groupby('race_id')};ex=collections.Counter();eligible={}
    for e in ed.itertuples():
        if e.grade_actual not in ['G1','G2','G3'] or not 12<=e.field_declared<=18:
            ex['scope']+=1;continue
        g=groups[e.race_id];n=e.field_declared
        if not(e.complete_results==1 and e.result_n==e.market_positive_n==n==len(g) and g.draw.is_unique and sorted(g.finish)==list(range(1,n+1)) and (g.record_status=='result_record').all() and (g.market_active==1).all() and g.frame.between(1,8).all() and g.market_odds.gt(0).all()):
            ex['result_integrity']+=1;continue
        old=g.old.str[:8].unique()
        if len(old)!=1 or old[0] in eligible or e.race_id in conflict:
            ex['identity_conflict']+=1;continue
        frames=dict(zip(g.draw,g.frame));order=g.sort_values('finish').draw.iloc[:3]
        try: p=t.payouts(hr.get(e.race_id),order,frames,n)['wide']
        except ValueError as v:ex['HR:'+str(v)]+=1;continue
        eligible[old[0]]=(e.year,dict(zip(g.draw,g.market_odds)),p)
    odds=collections.defaultdict(dict);bad=set()
    for path in a.odds:
        with open(path,encoding='cp932') as f:
            for line in f:
                key=line[:8]
                if key not in eligible:continue
                r=line.rstrip('\r\n').split(',')
                try:
                    horse=int(r[0][8:10]);win=float(r[7]);ranges=tuple((float(r[37+2*j]),float(r[38+2*j])) for j in range(18))
                    new=(win,ranges)
                except (ValueError,IndexError):bad.add(key);continue
                prev=odds[key].get(horse)
                if prev is not None and prev!=new:bad.add(key)
                odds[key][horse]=new
    records=[];pair_rows=0;years=collections.Counter()
    for key,(y,win,p) in eligible.items():
        rows=odds[key]
        if key in bad or any(h not in rows or abs(rows[h][0]-w)>.051 for h,w in win.items()):
            ex['odds_identity']+=1;continue
        pairs={};ok=True
        for i,j in t.itertools.combinations(sorted(win),2):
            lo,hi=rows[i][1][j-1];other=rows[j][1][i-1]
            if not(np.isfinite([lo,hi]).all() and 0<lo<=hi and (lo,hi)==other):
                ok=False;break
            pairs[(i,j)]=(lo,hi)
        if not ok:ex['range_missing/asymmetry']+=1;continue
        pair_rows+=len(pairs);years[str(y)]+=1
        for ij,val in p.items():
            lo,hi=pairs[ij]
            records.append((int(y),lo,hi,val))
    arr=np.array(records,float)
    def summarize(v):
        y,lo,hi,act=v.T;equal=np.isclose(lo,hi);inside=(act>=lo-1e-8)&(act<=hi+1e-8)
        lev=~equal;pos=(act[lev&inside]-lo[lev&inside])/(hi[lev&inside]-lo[lev&inside])
        return {'winning_pairs':len(v),'within':int(inside.sum()),'below':int((act<lo-1e-8).sum()),'above':int((act>hi+1e-8).sum()),'flat_range':int(equal.sum()),
                'actual_at_low':int(np.isclose(act,lo).sum()),'actual_at_high':int(np.isclose(act,hi).sum()),'both_endpoint_when_flat':int((equal&np.isclose(act,lo)).sum()),
                'median_width':float(np.median(hi-lo)),'median_relative_width':float(np.median((hi-lo)/lo)),'mean_normalized_position_nonflat_inside':float(pos.mean()) if len(pos) else None,
                'median_normalized_position_nonflat_inside':float(np.median(pos)) if len(pos) else None}
    out={'input_editions':len(ed),'eligible_before_odds':len(eligible),'accepted_races':sum(years.values()),'all_pair_quotes':pair_rows,'exclusions':dict(ex),
        'all':summarize(arr),'by_year':{y:{'races':n,**summarize(arr[arr[:,0]==int(y)])} for y,n in sorted(years.items())},'live_price_verified':False,'production_gate':False}
    return out
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--db',required=True);p.add_argument('--master',required=True);p.add_argument('--payouts',nargs=2,required=True);p.add_argument('--odds',nargs=2,required=True);p.add_argument('--output',required=True);a=p.parse_args()
    o=audit(a);Path(a.output).write_text(json.dumps(o,ensure_ascii=False,indent=2,allow_nan=False)+'\n');print(json.dumps(o['all'],ensure_ascii=False),o['accepted_races'],o['exclusions'],o['all_pair_quotes'])
