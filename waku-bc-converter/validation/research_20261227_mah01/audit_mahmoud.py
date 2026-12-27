"""Private inputs only. Export aggregate diagnostics; never raw source rows."""
import argparse, collections, pathlib, re, sqlite3, unicodedata
import pandas as pd
import numpy as np

def norm(s): return unicodedata.normalize('NFKC',str(s)).strip()
V='札幌|函館|福島|新潟|東京|中山|中京|京都|阪神|小倉'
header=re.compile(r'^(\d{4}-\d\d-\d\d)\s+('+V+r')\s*(\d+)R')
horse=re.compile(r'^\s*(\d{1,2})\s+(.+?)\s+[牡牝セ騸]\s*\d')
loc=re.compile(r'\s('+V+r')\s+(\d{1,2})\s+([芝ダ])(\d+)\s+(\d{1,2})\s+')
outcome=re.compile(r'\s+(\d+)\s+(\d+:\d\d\.\d)\s+(良|稍|重|不)(?:重|良)?\s+([+-]?\d+)\s+')
indices=re.compile(r'\s+([+-]?\d+)\s+([+-]?\d+)\s+([+-]?\d+)\s*$')
def secs(t):
    a,b=t.split(':'); return int(a)*60+float(b)
def parse(paths):
    counts=collections.Counter(); rows=[]
    for path in sorted(paths):
        confirmed='枠順確定' in norm(path.name)
        for page in norm(path.read_text()).split('\f'):
            if re.search(r'(?m)^\s*日付\s+.*レース名.*L5追.*L5指',page):
                counts['excluded_L5_detail_pages']+=1; continue
            if not re.search(r'(?m)^\s*日付\s+.*レース名.*L3追走\s+L3指数',page): continue
            m=header.match(page.strip())
            if not m: counts['detail_page_without_target']+=1; continue
            target=m.groups(); counts['detail_pages']+=1
            current=None; active=False
            for line in page.splitlines():
                h=horse.match(line)
                if h: current=norm(h[2]).replace(' ',''); active=False
                if re.match(r'^\s*日付\s+.*レース名',line):
                    active=bool(re.search(r'L3追走\s+L3指数\s*$',line)); continue
                if not active or not re.match(r'^\s*\d{4}-\d\d-\d\d\s',line): continue
                counts['detail_dated_rows']+=1
                a=loc.search(line); b=outcome.search(line); c=indices.search(line)
                if a is None: counts['non_jra_or_unparsed_venue']+=1; continue
                if current is None or b is None or c is None: counts['unparsed_other']+=1; continue
                d=line.strip()[:10]; venue,r,surface,dist,no=a.groups()
                finish,t,going,ground=b.groups(); I,P,L=map(int,c.groups())
                rows.append(dict(target='|'.join(target),confirmed=confirmed,source=path.name,
                  date=d,venue=venue,r=int(r),surface=surface,distance=int(dist),no=int(no),
                  horse=current,finish=int(finish),clock=secs(t),going_pdf=going,ground=int(ground),
                  I=I,P=P,L=L))
    f=pd.DataFrame(rows); counts['parsed_rows']=len(f)
    if f.empty: raise ValueError('No valid detail rows')
    f=f[f.confirmed==f.groupby('target').confirmed.transform('max')].copy()
    counts['chosen_snapshot_rows']=len(f); counts['target_races']=f.target.nunique()
    counts['selected_horses']=f.horse.nunique()
    return f,counts

def target_history(path, keys):
    rawcols=['レースID(新)','レースID(新・馬番無16桁)','場所','R','馬番','芝・ダート','距離','馬名','確定着順','タイム','上り3F','上3F地点差',' PCI','年齢','馬場状態','斤量']
    rename=dict(zip(rawcols,['id','race_id','venue','r','no','surface','distance','horse','finish','rawtime','late','gap','pci','age','going','weight']))
    bits=[]
    for q in pd.read_csv(path,encoding='cp932',usecols=rawcols,dtype=str,chunksize=50000):
        q=q.rename(columns=rename)
        q['horse']=q.horse.fillna('').map(lambda x:norm(x).replace(' ',''))
        q=q[q.horse.isin(keys)].copy()
        q['date']=pd.to_datetime(q.id.str[:8],format='%Y%m%d',errors='coerce').dt.strftime('%Y-%m-%d')
        for c in ['r','no','distance','finish','rawtime','late','gap','pci','age','weight']:
            q[c]=pd.to_numeric(q[c],errors='coerce')
        q['clock']=q.rawtime//1000*60+(q.rawtime%1000)/10
        bits.append(q.drop(columns='rawtime'))
    t=pd.concat(bits,ignore_index=True).drop_duplicates()
    conflicts=t.id.duplicated(keep=False)
    conflict_n=t.loc[conflicts,'id'].nunique()
    t=t[~conflicts].copy()
    t=t[t.id.str.fullmatch(r'\d{18}',na=False)&t.clock.between(30,350)&t.late.between(25,65)&t.distance.gt(600)]
    return t,conflict_n

def correlations(x,y):
    z=pd.DataFrame({'x':x,'y':y}).dropna()
    if len(z)<3 or z.x.nunique()<2 or z.y.nunique()<2: return (len(z),np.nan,np.nan)
    return (len(z),z.x.corr(z.y),z.x.corr(z.y,method='spearman'))

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--texts',type=pathlib.Path,required=True); p.add_argument('--target',type=pathlib.Path,required=True)
    p.add_argument('--db',type=pathlib.Path,required=True); p.add_argument('--out',type=pathlib.Path,required=True)
    a=p.parse_args(); a.out.mkdir(parents=True,exist_ok=True)
    f,co=parse(a.texts.glob('*.txt'))
    t,n=target_history(a.target,set(f.horse)); co['target_conflicting_ids_excluded']=n
    co['selected_post_2026_10_04']=int((f.date>'2026-10-04').sum())
    f=f[f.date<='2026-10-04'].copy()
    co['selected_in_coverage']=len(f)
    keys=['date','venue','r','surface','distance','no','horse']
    j=f.merge(t,on=keys,how='left',suffixes=('_pdf',''),indicator=True)
    co['identity_matches']=int(j._merge.eq('both').sum())
    j=j[j._merge.eq('both')&j.finish.eq(j.finish_pdf)&j.clock.sub(j.clock_pdf).abs().lt(.051)].copy()
    co['exact_match_rows']=len(j)
    # Within a target snapshot repeated identical detail rows are deduplicated;
    # ambiguous same id values are excluded from that target.
    j=j.drop_duplicates(['target','id','I','P','L','ground'])
    amb=j.duplicated(['target','id'],keep=False); co['within_snapshot_ambiguous_rows']=int(amb.sum())
    j=j[~amb].copy()
    co['snapshot_match_rows']=len(j)
    co['conflicting_cross_target_past_records']=int(j.groupby('id')[['I','P','L']].nunique().max(axis=1).gt(1).sum())
    u=j.sort_values(['target','source']).drop_duplicates('id').copy()
    co['unique_matched_runs']=len(u); co['unique_matched_horses']=u.horse.nunique()
    co['matched_2026']=int(u.date.str.startswith('2026').sum())
    co['matched_2025']=int(u.date.str.startswith('2025').sum())
    co['matched_through_2024']=int((u.date<'2025-01-01').sum())
    u['pre600']=(u.clock-u.late)*600/(u.distance-600)
    u['P600']=u.P*600/(u.distance-600)
    j['pre600']=(j.clock-j.late)*600/(j.distance-600)
    j['P600']=j.P*600/(j.distance-600)
    m=[]
    def add(group,label,x,y):
        n,r,s=correlations(x,y)
        m.append(dict(group=group,comparison=label,n=n,pearson=r,spearman=s))
    for surf,z in [('all',u),*list(u.groupby('surface'))]:
        add(surf,'P600_vs_negative_pre600',z.P600,-z.pre600)
        add(surf,'L_vs_negative_L3',z.L,-z.late)
        add(surf,'P600_vs_L',z.P600,z.L)
        add(surf,'PCI_vs_L',z.pci,z.L)
        add(surf,'L_vs_ground_correction',z.L,z.ground)
    # Only complete official graded fields with a valid closing time for all declared starters.
    con=sqlite3.connect(a.db)
    rr=pd.read_sql_query('SELECT r.id,r.race_id,r.last600_horse,e.field_declared,e.result_n,e.complete_results FROM runners r JOIN editions e ON r.race_id=e.race_id WHERE e.complete_results=1',con)
    rr=rr[rr.last600_horse.between(25,65)].copy()
    full=rr.groupby('race_id').agg(n=('id','nunique'),declared=('field_declared','first'),results=('result_n','first'),median=('last600_horse','median'))
    full=full[(full.n==full.declared)&(full.n==full.results)]
    q=u.merge(full[['median']],left_on='race_id',right_index=True,how='inner')
    co['complete_graded_LCI_runs']=len(q);co['complete_graded_LCI_races']=q.race_id.nunique()
    add('complete_graded','L_vs_measured_LCI',q.L,q['median']-q.late)
    add('complete_graded','PCI_vs_measured_LCI',q.pci,q['median']-q.late)
    # Eligibility counts before any fitting. No partial training if pre-registered gate fails.
    j=j.sort_values(['target','horse','date','id']).copy()
    elig=j[['target','horse','date','id']].drop_duplicates()
    # count only strictly previous runs (not same-day); require numeric A/B data and >=2 historical rows
    eligible=[]
    for _,g in j.groupby(['target','horse']):
        for _,row in g.iterrows():
            prior=g[(g.date<row.date)&g[['late','pre600','pci','gap','distance','age','I','P600','L']].notna().all(axis=1)]
            if len(prior)>=2 and pd.notna(row.going): eligible.append(row)
    e=pd.DataFrame(eligible).sort_values(['target','id']).drop_duplicates('id') if eligible else j.iloc[:0]
    for label,part in [('train',e[e.date<'2025-01-01']),('test',e[e.date>='2025-01-01'])]:
        co[f'{label}_eligible_rows']=len(part);co[f'{label}_eligible_horses']=part.horse.nunique()
    gate=all(co[f'{x}_eligible_rows']>=100 and co[f'{x}_eligible_horses']>=30 for x in ['train','test'])
    co['exploratory_gate_pass']=int(gate)
    pd.Series(dict(co)).to_csv(a.out/'audit_counts.csv',header=['value'])
    pd.DataFrame(m).to_csv(a.out/'diagnostics.csv',index=False,float_format='%.4f')
    print(pd.Series(dict(co)).to_string()); print(pd.DataFrame(m).round(3).to_string(index=False))
    if gate: print('Eligibility gate passed; a separate locked experiment is needed, no model fit by this audit.')
    else: print('Eligibility gate failed; no predictive model fitted.')
if __name__=='__main__': main()
