"""Separate L5 table schema integrity only; no prediction, no raw file export."""
import argparse, collections, pathlib, re
import pandas as pd
from audit_mahmoud import norm,header,horse,loc,outcome,secs,parse
FIVE=re.compile(r'\s+([+-]?\d+)\s+([+-]?\d+)\s+([+-]?\d+)\s+([+-]?\d+)\s+([+-]?\d+)\s*$')
L5HEADER=r'^\s*日付\s+.*レース名.*L5追.*L5指.*L5-3.*L3指'
def parse_l5(paths):
    counts=collections.Counter(); rows=[]
    for path in sorted(paths):
        confirmed='枠順確定' in norm(path.name)
        for page in norm(path.read_text()).split('\f'):
            if not re.search(L5HEADER,page,re.M): continue
            counts['l5_detail_pages']+=1
            m=header.match(page.strip())
            if not m: counts['unparsed_target']+=1; continue
            target='|'.join(m.groups()); current=None; active=False
            for line in page.splitlines():
                h=horse.match(line)
                if h:current=norm(h[2]).replace(' ',''); active=False
                if re.match(r'^\s*日付\s+.*レース名',line):active=bool(re.match(L5HEADER,line));continue
                if not active or not re.match(r'^\s*\d{4}-\d\d-\d\d\s',line):continue
                counts['dated_rows']+=1
                a=loc.search(line); b=outcome.search(line); c=FIVE.search(line)
                if a is None or b is None or c is None or current is None: counts['unparsed_rows']+=1;continue
                venue,r,surface,dist,no=a.groups(); fin,t,going,ground=b.groups()
                I,P5,L5,S,L3=map(int,c.groups())
                rows.append(dict(target=target,confirmed=confirmed,source=path.name,date=line.strip()[:10],
                venue=venue,r=int(r),surface=surface,distance=int(dist),no=int(no),horse=current,
                finish=int(fin),clock=secs(t),I5=I,P5=P5,L5=L5,S=S,L3=L3))
    x=pd.DataFrame(rows)
    counts['parsed_rows']=len(x)
    x=x[x.confirmed==x.groupby('target').confirmed.transform('max')].copy()
    counts['chosen_rows']=len(x)
    return x,counts
def main():
    p=argparse.ArgumentParser();p.add_argument('--texts',type=pathlib.Path,required=True);p.add_argument('--out',type=pathlib.Path,required=True)
    a=p.parse_args(); l3,_=parse(a.texts.glob('*.txt')); l5,c=parse_l5(a.texts.glob('*.txt'))
    k=['target','source','date','venue','r','surface','distance','no','horse','finish','clock']
    l3=l3.drop_duplicates(k+['I','P','L']);l5=l5.drop_duplicates(k+['I5','P5','L5','S','L3'])
    c['l5_ambiguous_rows']=int(l5.duplicated(k,keep=False).sum())
    l5=l5[~l5.duplicated(k,keep=False)]
    l3=l3[~l3.duplicated(k,keep=False)]
    q=l3.merge(l5,on=k,how='inner',validate='one_to_one')
    c['exact_L3_L5_pair_rows']=len(q); c['pair_same_I_and_L3']=int((q.I.eq(q.I5)&q.L.eq(q.L3)).sum())
    c['L5_equals_S_plus_L3_within_one_point']=int(q.L5.sub(q.S+q.L3).abs().le(1).sum())
    c['L3_P_equals_P5_plus_S_within_one_point']=int(q.P.sub(q.P5+q.S).abs().le(1).sum())
    c['L5_S_plus_L3_max_abs_diff']=int(q.L5.sub(q.S+q.L3).abs().max())
    c['pairs_after_target_cutoff']=int((q.date>'2026-10-04').sum())
    pd.Series(dict(c)).to_csv(a.out/'l5_integrity.csv',header=['value']);print(pd.Series(dict(c)).to_string())
if __name__=='__main__':main()
