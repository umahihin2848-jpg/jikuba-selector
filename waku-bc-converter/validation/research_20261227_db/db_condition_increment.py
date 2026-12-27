"""Race-DB differentiated conditional effect; historical shadow validation only."""
import argparse,hashlib,json,sqlite3
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile
from io import BytesIO
import numpy as np,pandas as pd
from sklearn.pipeline import make_pipeline
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler,OneHotEncoder
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression

def conditional_scores(x):
    hist=defaultdict(lambda:np.zeros((3,2,2),dtype=float))
    rows=[]
    for _,day in x.sort_values(['date','race_id','draw']).groupby('date',sort=True):
        for r in day.itertuples():
            key=(r.event_id,r.venue,r.surface,int(r.distance),r.grade_actual)
            h=hist[key]
            ss=[]
            for j,cond in enumerate([r.cond_finish,r.cond_match,r.cond_prior]):
                if not np.isfinite(cond):ss.append(0.);continue
                q=int(cond)
                n0,n1=h[j,:,0]
                if min(n0,n1)<3:ss.append(0.);continue
                n=h[j,q,0];other=h[j,1-q,0]
                diff=h[j,q,1]/n-h[j,1-q,1]/other
                ss.append(float(diff*(other/(n+other))*min(n0,n1)/(min(n0,n1)+10)))
            rows.append((r.id,float(np.mean(ss)),sum(s!=0 for s in ss)))
        # No use of same-day outcomes.
        for r in day.itertuples():
            h=hist[(r.event_id,r.venue,r.surface,int(r.distance),r.grade_actual)]
            for j,cond in enumerate([r.cond_finish,r.cond_match,r.cond_prior]):
                if np.isfinite(cond):
                    h[j,int(cond),0]+=1
                    h[j,int(cond),1]+=float(r.top3-r.pA)
    return pd.DataFrame(rows,columns=['id','score','active_conditions'])

def prepare(db,zip_path):
    with ZipFile(zip_path) as z:
        val=json.loads(z.read('final_audit/validation.json'))
        g=pd.read_csv(BytesIO(z.read('final_audit/uniform_lap_metrics.csv')),dtype={'race_id':str})[['race_id','grade_actual']]
    with open(db,'rb') as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
    assert sha==val['master_sha256'], (sha,val['master_sha256'])
    con=sqlite3.connect('file:'+str(Path(db).resolve())+'?mode=ro',uri=True)
    assert con.execute('pragma quick_check').fetchone()[0]=='ok'
    q="""SELECT r.id,r.old,r.event_id,r.race_id,r.date,r.draw,r.record_status,r.market_odds,r.market_active,r.target_hole,r.top3,r.age,r.sex,r.weight,r.previous_date,r.previous_class_code,r.previous_finish,r.previous_distance,r.previous_surface,r.days_since_previous,r.prior3_count,r.prior3_top3,e.year,e.field_declared,e.venue,e.surface,e.distance,e.going FROM runners r JOIN editions e ON r.race_id=e.race_id AND r.event_id=e.event_id WHERE e.complete_results=1 AND e.field_declared BETWEEN 12 AND 18"""
    x=pd.read_sql_query(q,con)
    con.close()
    assert x.id.is_unique
    x=x.merge(g,on='race_id',how='left',validate='many_to_one')
    x=x[x.grade_actual.isin(['G1','G2','G3'])].copy()
    raw_n=x.race_id.nunique()
    x['valid']=x.record_status.eq('result_record') & x.market_active.eq(1)&x.market_odds.gt(0)&x.top3.isin([0.,1.]) & x.draw.between(1,18)
    g=x.groupby('race_id')
    ok=g.valid.transform('all') & g.id.transform('size').eq(x.field_declared) & g.draw.transform('nunique').eq(x.field_declared)
    x=x[ok].copy()
    valid_races=x.race_id.nunique()
    # Existing market proxy classification, no actual current-race finishing feature.
    x=x[x.target_hole.eq(1)].copy()
    prev_date=pd.to_datetime(x.previous_date,format='%Y-%m-%d',errors='coerce')
    curr_date=pd.to_datetime(x.date,format='%Y-%m-%d',errors='raise')
    assert not (x.previous_date.notna()&prev_date.isna()).any()
    x['prev_known']=prev_date.notna()&prev_date.lt(curr_date)
    assert not (prev_date.notna()&prev_date.ge(curr_date)).any()
    for c in ['previous_class_code','previous_finish','previous_distance','previous_surface','days_since_previous']:
        x.loc[~x.prev_known,c]=np.nan
    x['log_odds']=np.log(x.market_odds)
    x['draw_rel']=(x.draw-1)/(x.field_declared-1)
    x['dist_change']=x.distance-x.previous_distance
    x['cond_finish']=np.where(x.previous_finish.notna(),x.previous_finish.le(5).astype(float),np.nan)
    known=x.previous_distance.notna()&x.previous_surface.notna()
    x['cond_match']=np.where(known,((x.previous_distance==x.distance)&(x.previous_surface==x.surface)).astype(float),np.nan)
    known3=x.prior3_count.eq(3)&x.prior3_top3.notna()&x.prev_known
    x['cond_prior']=np.where(known3,x.prior3_top3.ge(2).astype(float),np.nan)
    # Scope audit only; no row-level output.
    return x,{'source_version':135,'master_sha256':sha,'master_editions':val['flat_editions'],'normal_results':val['result_rows'],'raw_census_races':int(raw_n),'all_valid_races':int(valid_races),'candidate_races':int(x.race_id.nunique()),'hole_candidates':len(x),'prior_conditions_known':{c:int(x[c].notna().sum()) for c in ['cond_finish','cond_match','cond_prior']}}

def mean_race_brier(g,p):
    return float(g.assign(err=(g.top3-g[p])**2).groupby('race_id').err.mean().mean())
def report(g):
    a=dict(n=len(g),races=int(g.race_id.nunique()),active=int(g.active_conditions.gt(0).sum()))
    for lbl,p in [('A','pA'),('B','pB')]:
        z=g.sort_values(['race_id',p,'draw'],ascending=[True,False,True]).drop_duplicates('race_id')
        prob=np.clip(g[p],.001,.999)
        a[lbl]={'brier':mean_race_brier(g,p),'logloss':float(g.assign(ll=-(g.top3*np.log(prob)+(1-g.top3)*np.log1p(-prob))).groupby('race_id').ll.mean().mean()),'selected_hole_top3':int(z.top3.sum()),'selected_hole_races':len(z)}
    d=g.assign(d=(g.top3-g.pB)**2-(g.top3-g.pA)**2).groupby('race_id').d.mean().to_numpy()
    rng=np.random.default_rng(20261227)
    bs=d[rng.integers(0,len(d),size=(5000,len(d)))].mean(1)
    a['brier_diff_B_A_ci95']=[float(d.mean()),*map(float,np.quantile(bs,[.025,.975]))]
    return a

def main(a):
    x,audit=prepare(a.db,a.zip)
    num=['log_odds','field_declared','draw_rel','age','weight','distance','days_since_previous','previous_class_code','previous_finish','dist_change','prior3_count','prior3_top3']
    cat=['venue','surface','going','grade_actual','sex']
    model=make_pipeline(ColumnTransformer([('nums',make_pipeline(SimpleImputer(strategy='median',add_indicator=True),StandardScaler()),num),('cats',make_pipeline(SimpleImputer(strategy='most_frequent'),OneHotEncoder(handle_unknown='ignore')),cat)]),LogisticRegression(C=.1,max_iter=1000))
    tr=x.year.le(2022)
    model.fit(x.loc[tr,num+cat],x.loc[tr,'top3'])
    x['pA']=model.predict_proba(x[num+cat])[:,1]
    x=x.merge(conditional_scores(x),on='id',validate='one_to_one')
    dev=x.year.between(2023,2024)
    grid=np.arange(31)*.05
    devx=x[dev].copy()
    losses=[]
    for w in grid:
        devx['pB']=np.clip(devx.pA+w*devx.score,.001,.999)
        losses.append(mean_race_brier(devx,'pB'))
    w=float(grid[np.argmin(losses)])
    x['pB']=np.clip(x.pA+w*x.score,.001,.999)
    p={}
    for name,y in [('2023–24',x[dev]),('2025',x[x.year.eq(2025)]),('2026',x[x.year.eq(2026)]),('2025–26',x[x.year.ge(2025)]),('2025–26 active',x[x.year.ge(2025)&x.active_conditions.gt(0)])]:
        if len(y):p[name]=report(y)
    q=p['2025–26']; gate=(q['races']>=100 and q['n']>=500 and p['2025']['brier_diff_B_A_ci95'][0]<0 and p['2026']['brier_diff_B_A_ci95'][0]<0 and q['brier_diff_B_A_ci95'][2]<0 and q['B']['selected_hole_top3']>=q['A']['selected_hole_top3'])
    out={'study':'N-20261227-DB01','audit':audit,'training_n':int(tr.sum()),'dev_n':int(dev.sum()),'coefficient':w,'periods':p,'retrospective_gate_pass':bool(gate),'production':'HOLD; actual frozen app incremental and independent future validation not done'}
    Path(a.out).write_text(json.dumps(out,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(json.dumps(out,indent=2,ensure_ascii=False))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--db',required=True);p.add_argument('--zip',required=True);p.add_argument('--out',required=True);main(p.parse_args())
