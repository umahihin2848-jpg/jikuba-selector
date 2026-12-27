"""MAH03: private data source union audit; exports aggregate counts only."""
import argparse,pathlib,sys,zipfile
import pandas as pd
import numpy as np
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent.parent/'research_20261227_mah01'))
from audit_mahmoud import parse,norm,target_history
from audit_l5 import parse_l5
KEY=['date','venue','r','surface','distance','no','horse']
KPDF=['target','source']+KEY+['finish','clock']
def clean(x):
    x=x.copy();x['horse']=x.horse.fillna('').map(lambda s:norm(s).replace(' ',''))
    for c in ['venue','surface']:x[c]=x[c].fillna('').map(norm)
    for c in ['r','no','distance','finish','clock','late','pci','gap','age']:
        if c in x:x[c]=pd.to_numeric(x[c].map(norm),errors='coerce')
    return x
def unique(x,k):
    x=x.drop_duplicates();return x[~x.duplicated(k,keep=False)].copy()
def umade(src):
    names=['レースID(新)','場所','馬番','芝・ダ','距離.1','馬名','着順','走破タイム','上り3F','PCI','上3F地点差','年齢']
    x=pd.read_csv(src,encoding='cp932',dtype=str,usecols=names).rename(columns=dict(zip(names,['id','venue','no','surface','distance','horse','finish','rawtime','late','pci','gap','age'])))
    x['date']=pd.to_datetime(x.id.str[:8],format='%Y%m%d',errors='coerce').dt.strftime('%Y-%m-%d');x['r']=x.id.str[14:16]
    y=pd.to_numeric(x.rawtime,errors='coerce');x['clock']=y//1000*60+(y%1000)/10
    return unique(clean(x.drop(columns='rawtime')),KEY)
def result(paths):
    names=['年','月','日','場所','レース番号','馬番','芝・ダ','距離','馬名','確定着順','走破タイム','上がり3Fタイム','PCI','年齢','異常コード']
    x=pd.concat([pd.read_csv(p,encoding='cp932',dtype=str,usecols=names) for p in paths],ignore_index=True)
    y=pd.to_numeric(x['年'],errors='coerce');y=y.where(y>=100,y+2000)
    x['date']=pd.to_datetime(pd.DataFrame({'year':y,'month':pd.to_numeric(x['月'],errors='coerce'),'day':pd.to_numeric(x['日'],errors='coerce')}),errors='coerce').dt.strftime('%Y-%m-%d')
    x=x.rename(columns=dict(zip(names[3:],['venue','r','no','surface','distance','horse','finish','clock','late','pci','age','abnormal'])))
    x=x[x.abnormal.fillna('').str.strip().isin(['0','00'])].drop(columns=['年','月','日','abnormal'])
    return unique(clean(x),KEY)
def pci(paths):
    names=['レースID(新)','場所','馬番','距離','馬名','着順','上り3F','PCI','上3F地点差','年齢']
    x=pd.concat([pd.read_csv(p,encoding='cp932',dtype=str,usecols=names) for p in paths],ignore_index=True).rename(columns=dict(zip(names,['id','venue','no','sd','horse','finish','late','pci','gap','age'])))
    x['date']=pd.to_datetime(x.id.str[:8],format='%Y%m%d',errors='coerce').dt.strftime('%Y-%m-%d');x['r']=x.id.str[14:16];x['surface']=x.sd.str.strip().str[0];x['distance']=x.sd.str.extract(r'(\d+)')[0]
    return unique(clean(x.drop(columns='sd')),KEY)
def close(a,b,t=.051):return a.notna()&b.notna()&(a-b).abs().lt(t)
def valid(x):
    return x[x.clock.between(30,350)&x.late.between(25,65)&x.pci.between(15,95)&x.gap.between(0,30)&x.age.between(2,20)&x.distance.gt(600)].copy()
def match(f,t):
    j=f.merge(t,on=KEY,how='inner',suffixes=('_pdf',''),validate='many_to_one')
    return j[j.finish.eq(j.finish_pdf)&close(j.clock,j.clock_pdf)].copy()
def count_e(j):
    j=j.sort_values(['target','horse','date','id'])
    e=[]
    for _,g in j.groupby(['target','horse']):
        for _,r in g.iterrows():
            if len(g[g.date<r.date])>=2:e.append(r)
    x=pd.DataFrame(e).drop_duplicates('id') if e else j.iloc[:0]
    return {'train_rows':int((x.date<'2025-01-01').sum()),'train_horses':x[x.date<'2025-01-01'].horse.nunique(),'test_rows':int((x.date>='2025-01-01').sum()),'test_horses':x[x.date>='2025-01-01'].horse.nunique()}
def main():
    a=argparse.ArgumentParser();a.add_argument('--texts',type=pathlib.Path,required=True);a.add_argument('--sources',type=pathlib.Path,required=True);a.add_argument('--v10',type=pathlib.Path,required=True);a.add_argument('--out',type=pathlib.Path,required=True);a=a.parse_args()
    f,_=parse(a.texts.glob('*.txt'));l5,_=parse_l5(a.texts.glob('*.txt'))
    f=unique(f.drop_duplicates(KPDF+['I','P','L','ground']),KPDF);l5=unique(l5.drop_duplicates(KPDF+['I5','P5','L5','S','L3']),KPDF)
    q=f.merge(l5,on=KPDF,how='inner',validate='one_to_one')
    q=q[q.I.eq(q.I5)&q.L.eq(q.L3)&q.L5.sub(q.S+q.L3).abs().le(1)&q.P.sub(q.P5+q.S).abs().le(1)].copy()
    # v10 identity and all 5 numbers, independently of TARGET coverage.
    with zipfile.ZipFile(a.v10) as z:v=pd.read_csv(z.open('v10_学習対象.csv'),dtype={'date':str})
    v.horse=v.horse.map(lambda x:norm(x).replace(' ',''));l=l5[l5.target.str.startswith('2026-12-27')&l5.surface.eq('芝')&l5.distance.between(1800,3600)]
    k=['horse','date','venue','distance'];j=v.merge(l,on=k,how='outer',indicator=True,validate='one_to_one',suffixes=('_v10','_pdf'))
    b=j[j._merge.eq('both')];eq=b.I.eq(b.I5)&b.P.eq(b.P5)&b.B.eq(b.S)&b.C.eq(b.L3)&b.L5_v10.eq(b.L5_pdf)
    c={'v10_rows':len(v),'v10_same_key_rows':len(b),'v10_same5_index_values':int(eq.sum()),'v10_before_2025_same5':int((eq&(b.date<'2025-01-01')).sum()),'v10_only':int(j._merge.eq('left_only').sum()),'pdf_only':int(j._merge.eq('right_only').sum())}
    f=f[f.date<='2026-10-04'];q=q[q.date<='2026-10-04'];l5=l5[(l5.date<='2026-10-04')&l5.L5.sub(l5.S+l5.L3).abs().le(1)&l5.distance.gt(1000)].copy()
    old,_=target_history(a.sources/'16-umadete.csv',set(f.horse));old=unique(valid(old),KEY)
    u=valid(umade(a.sources/'13-umade.csv'))
    r=result([a.sources/'12-2026_2025_seiseki.csv',a.sources/'06-2026seiseki.csv'])
    p=pci([a.sources/'08-pci-1-.csv',a.sources/'05-pci2026-1-.csv'])
    z=u.merge(r,on=KEY,how='inner',suffixes=('','_r'),validate='one_to_one')
    z=z[z.finish.eq(z.finish_r)&close(z.clock,z.clock_r)&close(z.late,z.late_r)&close(z.pci,z.pci_r)&z.age.eq(z.age_r)]
    z=z.merge(p,on=KEY,how='inner',suffixes=('','_p'),validate='one_to_one')
    z=z[z.id.eq(z.id_p)&z.finish.eq(z.finish_p)&close(z.late,z.late_p)&close(z.pci,z.pci_p)&close(z.gap,z.gap_p)&z.age.eq(z.age_p)]
    new=z[KEY+['id','finish','clock','late','pci','gap','age']].copy()
    fields=KEY+['id','finish','clock','late','pci','gap','age'];old=old[fields].copy()
    overlap=old.merge(new,on=KEY,how='inner',suffixes=('_old','_new'),validate='one_to_one')
    bad=overlap[~(overlap.id_old.eq(overlap.id_new)&overlap.finish_old.eq(overlap.finish_new)&close(overlap.clock_old,overlap.clock_new)&close(overlap.late_old,overlap.late_new)&close(overlap.pci_old,overlap.pci_new)&close(overlap.gap_old,overlap.gap_new)&overlap.age_old.eq(overlap.age_new))][KEY]
    combined=pd.concat([old,new],ignore_index=True).drop_duplicates(KEY,keep='first')
    if len(bad):combined=combined.merge(bad.assign(conflict=True),on=KEY,how='left');combined=combined[combined.conflict.isna()].drop(columns='conflict')
    c.update({'triple_verified_records':len(new),'within_history_overlap':len(overlap),'overlap_conflicts':len(bad)})
    for label,t in [('old',old),('other',new),('union',combined)]:
        for mode,src in [('B',f),('C',q),('L5_only_descriptive',l5)]:
            j=match(src,t).drop_duplicates(['target','id'])
            c.update({f'{label}_{mode}_matched':len(j),f'{label}_{mode}_matched_before_2025':int((j.date<'2025-01-01').sum()),**{f'{label}_{mode}_{k}':v for k,v in count_e(j).items()}})
    pd.Series(c).to_csv(a.out,header=['value']);print(pd.Series(c).to_string())
if __name__=='__main__':main()
