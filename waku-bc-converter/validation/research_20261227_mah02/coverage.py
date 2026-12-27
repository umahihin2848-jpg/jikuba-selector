"""Only exports counts; imports MAH01 parsers. No estimation."""
import argparse, pathlib, re, sys
import pandas as pd
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent.parent/'research_20261227_mah01'))
from audit_mahmoud import parse, target_history, norm, header, horse
from audit_l5 import parse_l5
K=['target','source','date','venue','r','surface','distance','no','horse','finish','clock']
K_RESULT=['date','venue','r','surface','distance','no','horse']
def headings(paths):
    rows=[]
    for p in sorted(paths):
        for page in norm(p.read_text()).split('\f'):
            if not re.search(r'(?m)^\s*日付\s+.*レース名.*L3追走\s+L3指数',page):continue
            h=header.match(page.strip())
            if not h:continue
            for line in page.splitlines():
                m=horse.match(line)
                if m:rows.append({'target':'|'.join(h.groups()),'source':p.name,'confirmed':'枠順確定' in norm(p.name),'horse':norm(m[2]).replace(' ','')})
    x=pd.DataFrame(rows)
    return x[x.confirmed==x.groupby('target').confirmed.transform('max')].drop_duplicates(['target','horse'])
def unique(x,cols):
    x=x.drop_duplicates(K+cols)
    return x[~x.duplicated(K,keep=False)].copy()
def ready(a):
    a=a[(a.surface=='芝')&(a.distance>1000)&(a.date<a.target.str[:10])].copy()
    return a.groupby(['target','horse']).size().ge(2)
def main():
    p=argparse.ArgumentParser();p.add_argument('--texts',type=pathlib.Path,required=True);p.add_argument('--target',type=pathlib.Path,required=True);p.add_argument('--out',type=pathlib.Path,required=True);a=p.parse_args()
    paths=list(a.texts.glob('*.txt')); roster=headings(paths)
    l3,_=parse(paths);l5,_=parse_l5(paths)
    l3=unique(l3,['I','P','L']);l5=unique(l5,['I5','P5','L5','S','L3'])
    q=l3.merge(l5,on=K,how='inner',validate='one_to_one')
    q=q[q.I.eq(q.I5)&q.L.eq(q.L3)&q.L5.sub(q.S+q.L3).abs().le(1)&q.P.sub(q.P5+q.S).abs().le(1)].copy()
    t,n=target_history(a.target,set(roster.horse))
    def verify(f):
        j=f.merge(t,on=K_RESULT,how='inner',suffixes=('_pdf',''),validate='many_to_one')
        return j[j.finish.eq(j.finish_pdf)&j.clock.sub(j.clock_pdf).abs().lt(.051)].rename(columns={'clock':'clock_official'})
    def label(f): return ready(f)
    for name,series in [('B_pdf',label(l3)),('C_pdf',label(q)),('B_target',label(verify(l3))),('C_target',label(verify(q)))]:
        roster=roster.merge(series.rename(name).reset_index(),on=['target','horse'],how='left')
        roster[name]=roster[name].eq(True)
    # anonymized aggregation only
    out=roster.groupby(['target','confirmed']).agg(headings=('horse','size'),B_pdf=('B_pdf','sum'),C_pdf=('C_pdf','sum'),B_target=('B_target','sum'),C_target=('C_target','sum')).reset_index()
    a.out.parent.mkdir(parents=True,exist_ok=True);out.to_csv(a.out,index=False);print(out.to_string(index=False));print(out[['headings','B_pdf','C_pdf','B_target','C_target']].sum().to_string()); print('conflicting TARGET ids excluded:',n)
if __name__=='__main__':main()
