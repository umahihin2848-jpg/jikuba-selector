"""Research-only fixed-axis prospective forecast and settlement; no live purchase path."""
import argparse, datetime as dt, hashlib, itertools, json, math, re, sqlite3, sys
from pathlib import Path
import numpy as np
import pandas as pd
from scipy.special import softmax, expit
from sklearn.preprocessing import StandardScaler
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder
from sklearn.linear_model import LogisticRegression

ROOT=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'research_20261227_pos01'))
import pos01 as pos
import asc01 as asc
import trio01 as trio
import db02
MODELS=['B1','B2','C','D','E','M']
TZ=dt.timezone(dt.timedelta(hours=9))
def canonical(x):return json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
def digest(x):return hashlib.sha256(canonical(x)).hexdigest()
def filehash(p):
    h=hashlib.sha256()
    with open(p,'rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
    return h.hexdigest()
def read(p):return json.loads(Path(p).read_text())
def write_new(p,x):
    with open(p,'x',encoding='utf-8') as f:json.dump(x,f,ensure_ascii=False,indent=2,allow_nan=False);f.write('\n')
def check(ok,why):
    if not ok:raise ValueError(why)
def timestamp(s):
    t=dt.datetime.fromisoformat(s)
    check(t.tzinfo is not None,'timestamp requires UTC offset')
    return t
def is_sha(s):return isinstance(s,str) and bool(re.fullmatch('[a-f0-9]{64}',s))
def feature_spec(s,b,c):return {'cols':c,'mean':s.mean_.tolist(),'scale':s.scale_.tolist(),'coef':b.tolist()}
def z(g,f):return (g[f['cols']].to_numpy(float)-np.array(f['mean']))/np.array(f['scale'])
def prepare_input(x):
    # Exact allowlists: do not accept current result, odds or realized RPCI fields.
    check(set(x)=={'schema','race','axis','horses','origin'},'input keys')
    check(x['schema']=='forward01-input-v1','input schema')
    r,a,o=x['race'],x['axis'],x['origin']
    check(set(r)=={'race_id','date','post_at','venue','surface','distance','grade','going','field','prior_rpci'},'race keys')
    check(set(a)=={'horse_no','app_show_prob'},'axis keys')
    check(set(o)=={'source_sha256','captured_at','history_through','ability_version','m3_version','parity_audit_sha256'},'origin keys')
    day=dt.date.fromisoformat(r['date']); t=timestamp(r['post_at']); cap=timestamp(o['captured_at'])
    check(t.astimezone(TZ).date()==day and cap<t,'post/capture time')
    check(dt.date.fromisoformat(o['history_through'])<day,'history cutoff must precede target day')
    check(is_sha(o['source_sha256']) and (o['parity_audit_sha256'] is None or is_sha(o['parity_audit_sha256'])),'source hashes')
    check(o['ability_version']=='Ability C' and o['m3_version']=='P3-81','version mismatch')
    check(isinstance(r['race_id'],str) and re.fullmatch(r'20\d{14}',r['race_id']) and r['race_id'][:8]==day.strftime('%Y%m%d'),'race id/date')
    n=r['field'];hs=sorted(x['horses'],key=lambda h:h['horse_no'])
    check(isinstance(n,int) and 12<=n<=18 and len(hs)==n,'field size')
    check(r['surface'] in ['芝','ダ'] and r['grade'] in ['G1','G2','G3'] and r['going'] in ['良','稍','重','不'],'race category')
    check(r['venue'] in ['札幌','函館','福島','新潟','東京','中山','中京','京都','阪神','小倉'] and isinstance(r['distance'],int) and 1000<=r['distance']<=4000 and math.isfinite(r['prior_rpci']) and 0<r['prior_rpci']<100,'race context')
    nums=[h['horse_no'] for h in hs]; names=[asc.norm(h['horse_name']) for h in hs]
    check(all(isinstance(i,int) and 1<=i<=18 for i in nums) and len(set(nums))==n and len(set(names))==n and all(names),'roster must be unique')
    check(a['horse_no'] in nums and .5<=a['app_show_prob']<=1,'fixed axis requires app pre-start show>=50%')
    keys={'horse_no','horse_name','rank','m3Rank','gap','ability_hist_n','front','front_n','advance','advance_n'}
    for h in hs:
        check(set(h)==keys,'horse keys')
        check(all(math.isfinite(h[k]) for k in keys-{'horse_name'}),'numeric fields finite')
        check(all(isinstance(h[k],int) for k in ['rank','m3Rank','ability_hist_n','front_n','advance_n']),'counts/ranks int')
        check(1<=h['rank']<=n and 1<=h['m3Rank']<=n and h['ability_hist_n']>=0,'rank or history invalid')
        fn,an=h['front_n'],h['advance_n']
        check(0<=an<=fn<=5 and 0<=h['front']<=1 and abs(h['advance'])<=an/(an+3)+1e-12,'position history invalid')
        check((fn>0 or h['front']==.5) and (an>0 or h['advance']==0),'unsupported history must be neutral')
    g=pd.DataFrame(hs)
    for k in ['race_id','date','venue','surface','grade','going','distance','field','prior_rpci']:g[k]=r[k]
    g=asc.design(g)
    g['relative_front']=(g.front-g.front_avg)*g.front_n/(g.front_n+3)
    g['adv_hist']=np.log1p(g.advance_n)
    g['delta_x_relative']=(g.aq-g.mq)*g.relative_front
    g['delta_x_advance']=(g.aq-g.mq)*g.advance
    return g
def scenario_probability(g,m):
    f=m['scenario']; row=g.iloc[0]
    num=(np.array([row[k] for k in asc.RNUM],float)-f['mean'])/f['scale']
    cat=np.array([float(row[k]==x) for k,c in zip(asc.RCAT,f['categories']) for x in c])
    return float(expit(np.r_[num,cat]@f['coef']+f['intercept']))
def distribution(g,m):
    c,I=trio.set_design(len(g));p={}
    for name,f in m['pos_models'].items():p[name]=asc.probs(softmax(z(g,f)@f['coef']),3)[0]
    f=m['E']; x=z(g,f);b=np.array(f['coef'])
    w0=softmax(np.column_stack([x,asc.sx(g,0)])@b);w1=softmax(np.column_stack([x,asc.sx(g,1)])@b)
    p0=asc.probs(w0,3)[0];p1=asc.probs(w1,3)[0];s=scenario_probability(g,m)
    p['E']=(1-s)*p0+s*p1
    p['M']=asc.match_marginal(p['E']@I,3,(1-s)*w0+s*w1)
    check(all(np.all(v>0) and abs(v.sum()-1)<1e-8 for v in p.values()),'probability mass')
    check(np.max(np.abs((p['E']-p['M'])@I))<=1e-6,'marginal match')
    return c,I,p,s,p0,p1
def verify_model(m):
    check(m['schema']=='forward01-model-v1' and m['model_sha256']==digest({k:v for k,v in m.items() if k!='model_sha256'}),'model digest')
    check(m['training']['end']==2024 and m['training']['start']==2023,'unexpected training span')
    check(list(m['pos_models'])==['B1','B2','C','D'],'frozen control set')
def make_payload(x,m):
    verify_model(m);g=prepare_input(x);c,I,p,s,p0,p1=distribution(g,m)
    nums=g.horse_no.to_numpy();ai=int(np.where(nums==x['axis']['horse_no'])[0][0])
    mask=np.any(c==ai,axis=1)
    q0=p0[mask].sum();q1=p1[mask].sum();q=(1-s)*q0+s*q1
    out={'scenario':{'fast_proxy_prior':s,'fast_proxy_given_axis_top3':float(s*q1/q),'axis_show_if_slow':float(q0),'axis_show_if_fast':float(q1)},'models':{}}
    for model,v in p.items():
        ix,q,r,mar,top4,top6,union=pos.candidate_sets(c,v,ai)
        pairs=c[ix][c[ix]!=ai].reshape(-1,2)
        out['models'][model]={'axis_show':q,'pairs':[{'horses':nums[pr].tolist(),'p_given_axis':float(pp)} for pr,pp in zip(pairs,r)],
            'partner4':nums[top4].tolist(),'pair6':nums[pairs[top6]].tolist(),'pair6_union':nums[union].tolist()}
    return out
def forecast(x,m,now):
    check(now.tzinfo is not None,'clock timezone')
    check(x['race']['date']>='2027-01-01','prospective forecast accepts 2027+ only')
    check(timestamp(x['origin']['captured_at'])<=now<timestamp(x['race']['post_at']),'record must be made before post')
    p=make_payload(x,m)
    out={'schema':'forward01-snapshot-v1','research_only':True,'production_impact':False,'clock_proof':'local_clock_only',
         'created_at':now.isoformat(),'model_sha256':m['model_sha256'],'input':x,'prediction':p}
    out['snapshot_sha256']=digest(out)
    return out
def settle(s,r,model):
    check(s['schema']=='forward01-snapshot-v1' and s['research_only'] is True and s['production_impact'] is False and s['snapshot_sha256']==digest({k:v for k,v in s.items() if k!='snapshot_sha256'}),'snapshot digest')
    x=s['input'];g=prepare_input(x)
    check(s['model_sha256']==model['model_sha256'] and digest(make_payload(x,model))==digest(s['prediction']),'prediction does not replay from freeze')
    check(timestamp(x['origin']['captured_at'])<=timestamp(s['created_at'])<timestamp(x['race']['post_at']) and x['race']['date']>='2027-01-01','nonprospective')
    check(set(r)=={'race_id','date','status','horses'} and r['race_id']==x['race']['race_id'] and r['date']==x['race']['date'],'result race identity')
    base={'race_id':r['race_id'],'date':r['date'],'snapshot_sha256':s['snapshot_sha256'],'model_sha256':s['model_sha256'],
          'independent_time_proof':False,'parity_verified':False}
    if r['status']!='normal':return {**base,'state':'excluded','reason':'non-normal/cancelled/changed field'}
    hs=r['horses']; expected={int(h.horse_no):asc.norm(h.horse_name) for h in g.itertuples()}
    check(all(set(h)=={'horse_no','horse_name','finish','popularity'} for h in hs),'result fields')
    actual={h['horse_no']:asc.norm(h['horse_name']) for h in hs};f=len(expected)
    if len(hs)!=f or actual!=expected:return {**base,'state':'excluded','reason':'roster changed/incomplete'}
    if sorted(h['finish'] for h in hs)!=list(range(1,f+1)) or any(not isinstance(h['popularity'],int) or not 1<=h['popularity']<=f for h in hs):
        return {**base,'state':'excluded','reason':'tie/invalid outcome or popularity'}
    a=x['axis']['horse_no'];top={h['horse_no'] for h in hs if h['finish']<=3};hit=a in top
    partners=top-{a} if hit else set()
    holes={h['horse_no'] for h in hs if h['horse_no'] in partners and h['popularity']>=6}
    out={**base,'state':'resolved','axis_event':int(hit),'hole_event':int(bool(holes)),'hole_n':len(holes),'models':{}}
    for k,m in s['prediction']['models'].items():
        q=m['axis_show'];pairs={tuple(v['horses']):v['p_given_axis'] for v in m['pairs']}
        mar={i:sum(pp for pair,pp in pairs.items() if i in pair) for i in expected if i!=a}
        actual_p=pairs[tuple(sorted(partners))] if hit else None
        pool=set(m['partner4']);u=set(m['pair6_union']);exact=hit and sorted(partners) in m['pair6'];form=hit and partners<=pool
        out['models'][k]={'cand_hole':len(pool&holes),'cand_partner':len(pool&partners),'form_hit':int(form),'form_hole':int(form and bool(holes)),
                          'pair_hit':int(exact),'pair_hole':int(exact and bool(holes)),'union_hole':len(u&holes),'union_partner':len(u&partners),
                          'cond_nll':-math.log(actual_p) if hit else None,'axis_nll':-math.log(q*actual_p if hit else 1-q),
                          'cond_brier':float(np.mean([(p-(i in partners))**2 for i,p in mar.items()])) if hit else None}
    return out

def audit_summary(rows):
    check(len({r['race_id'] for r in rows})==len(rows),'duplicate race settlement')
    check(len({r['model_sha256'] for r in rows})<=1,'mixed model versions')
    resolved=[r for r in rows if r['state']=='resolved']
    report={'input_races':len(rows),'resolved':len(resolved),'excluded':len(rows)-len(resolved),'certified_prospective_races':0,'production_gate':False}
    if not resolved:return report
    df=pd.DataFrame([{**{k:v for k,v in r.items() if k!='models'},**{m+'_'+k:v for m,s in r['models'].items() for k,v in s.items()}} for r in resolved])
    hits=df[df.axis_event==1];holes=hits[hits.hole_event==1]
    report.update(axis_events=len(hits),hole_events=len(holes),hole_n=int(holes.hole_n.sum()),models={})
    for m in MODELS:
        report['models'][m]={k:int(df[m+'_'+k].sum()) for k in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole','union_partner']}
        for k in ['cond_nll','axis_nll','cond_brier']:
            v=df[m+'_'+k].mean();report['models'][m][k]=float(v) if pd.notna(v) else None
    report['contrasts']={}
    for a,b in [('E','M'),('E','C'),('C','B2')]:
        report['contrasts'][a+'-'+b]={'cand_hole':pos.ratio_ci(holes,holes[a+'_cand_hole']-holes[b+'_cand_hole'],'hole_n'),
            'cond_nll':trio.interval(hits,hits[a+'_cond_nll']-hits[b+'_cond_nll'],.975) if len(hits) else None}
    report['sample_floor_met']=len(hits)>=50 and len(holes)>=30
    report['warning']='local clock/manifest hash are not external timestamp or parity evidence; no production approval'
    return report

def train_and_replay(a):
    v,join_audit=db02.join(a.db,a.master,a.ability)
    raw,_=asc.load(a.db,a.archive,a.master)
    meta=raw.drop_duplicates('race_id').set_index('race_id')
    check(set(v.race_id)<=set(meta.index),'corrected/archive scenario join')
    for key in ['axis','venue','prior_rpci','scenario']:v[key]=v.race_id.map(meta[key])
    v['regkey']=v.horse_name.map(asc.norm)+'|'+(v.year-v.age).astype(int).astype(str);v['m3Rank']=v.m3_rank
    d=pos.features(v,pos.history_source(a.umade))
    tr=d[d.year.between(2023,2024)];sr=tr.drop_duplicates('race_id')
    mods,_=pos.fit(d,2023,2024)
    sf,b=mods['C'];groups=[g for _,g in tr.groupby('race_id',sort=False)]
    be=trio.fit_pl_fast([np.column_stack([sf.transform(g[pos.C]),asc.sx(g,int(g.scenario.iloc[0]))]) for g in groups],[np.argsort(g.finish.to_numpy())[:3] for g in groups])
    cl=make_pipeline(ColumnTransformer([('num',StandardScaler(),asc.RNUM),('cat',OneHotEncoder(handle_unknown='ignore'),asc.RCAT)]),LogisticRegression(C=.1,max_iter=1000))
    cl.fit(sr[asc.RNUM+asc.RCAT],sr.scenario)
    ct=cl.steps[0][1];lr=cl.steps[1][1];sc=ct.named_transformers_['num'];cat=ct.named_transformers_['cat']
    m={'schema':'forward01-model-v1','training':{'start':2023,'end':2024,'races':len(sr),'horses':len(tr),'scenario_rate':float(sr.scenario.mean())},
       'source_sha256':{k:filehash(getattr(a,k)) for k in ['db','archive','master','ability','umade']},
       'pos_models':{k:feature_spec(s,b,pos.MODELS[k]) for k,(s,b) in mods.items()},
       'E':feature_spec(sf,be,pos.C),'scenario':{'mean':sc.mean_.tolist(),'scale':sc.scale_.tolist(),'categories':[x.tolist() for x in cat.categories_],'coef':lr.coef_[0].tolist(),'intercept':float(lr.intercept_[0])}}
    m['model_sha256']=digest(m);verify_model(m)
    write_new(a.model,m)
    replay=[];err=0.;err_s=0.;err_input=0.;match_err=0.;shifts=[];s_error=[]
    for _,g in d[d.year.between(2025,2026)].groupby('race_id',sort=False):
        c,I,p,s,p0,p1=distribution(g,m);_,_,expected=pos.score_prob(g,mods)
        err=max(err,max(float(np.max(np.abs(p[k]-expected[k]))) for k in expected))
        err_s=max(err_s,abs(s-cl.predict_proba(g.iloc[:1][asc.RNUM+asc.RCAT])[0,1]));match_err=max(match_err,float(np.max(np.abs((p['E']-p['M'])@I))))
        s_error.append((s-g.scenario.iloc[0])**2)
        fixed=int(g.axis.iloc[0])
        if not fixed:continue
        ai=int(np.where(g.horse_no.to_numpy()==fixed)[0][0]);mask=(c==ai).any(1)
        shifts.append(abs(s*p1[mask].sum()/p['E'][mask].sum()-s))
        # Verify manual export contract and frozen prediction for every fixed-archive race.
        first=g.iloc[0];day=first.date
        x={'schema':'forward01-input-v1','race':{**{k:(int(first[k]) if k in ['distance','field'] else str(first[k]) if k!='prior_rpci' else float(first[k])) for k in ['race_id','date','venue','surface','distance','grade','going','field','prior_rpci']},'post_at':day+'T15:30:00+09:00'},
           'axis':{'horse_no':fixed,'app_show_prob':.5},'origin':{'source_sha256':'0'*64,'captured_at':day+'T12:00:00+09:00','history_through':(dt.date.fromisoformat(day)-dt.timedelta(days=1)).isoformat(),'ability_version':'Ability C','m3_version':'P3-81','parity_audit_sha256':None},
           'horses':[{k:(int(getattr(h,k)) if k in ['horse_no','rank','m3Rank','ability_hist_n','front_n','advance_n'] else str(getattr(h,k)) if k=='horse_name' else float(getattr(h,k))) for k in ['horse_no','horse_name','rank','m3Rank','gap','ability_hist_n','front','front_n','advance','advance_n']} for h in g.itertuples()]}
        # Archive race IDs and input dates are checked, not live attestations.
        out=make_payload(x,m);px=out['models']
        for name in MODELS:
            _,q,cond,_,_,_,_=pos.candidate_sets(c,p[name],ai)
            err_input=max(err_input,abs(px[name]['axis_show']-q),float(np.max(np.abs(np.array([j['p_given_axis'] for j in px[name]['pairs']])-cond))))
        row=pos.context(g,c,p,ai,'fixed');replay.append(row)
    r=pd.DataFrame(replay);h=r[r.axis_event==1]
    report={'historical_only':True,'model_sha256':m['model_sha256'],'training':m['training'],'join_audit':join_audit,
            'replay_all_races':len(s_error),'replay_fixed':len(r),'axis_events':len(h),'hole_events':int(h.hole_event.sum()),'hole_n':int(h.hole_n.sum()),
            'max_prior_model_triple_probability_diff':err,'max_scenario_classifier_diff':err_s,'max_input_replay_conditional_diff':err_input,'max_matched_marginal_diff':match_err,
            'scenario_brier':float(np.mean(s_error)),'mean_abs_axis_scenario_shift':float(np.mean(shifts)),'models':{},'prospective_races':0,'production_gate':False}
    for name in MODELS:
        report['models'][name]={k:int(r[name+'_'+k].sum()) for k in ['cand_hole','cand_partner','form_hit','form_hole','pair_hit','pair_hole','union_hole']}
        report['models'][name]['cond_nll']=float(h[name+'_cond_nll'].mean());report['models'][name]['axis_nll']=float(r[name+'_axis_nll'].mean())
    check(max(err,err_s,err_input)<1e-10 and match_err<=1e-6,'replay parity failed')
    write_new(a.output,report);print(json.dumps(report,ensure_ascii=False,indent=2))
def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest='command',required=True)
    t=sub.add_parser('freeze')
    for k in ['db','archive','master','ability','umade','model','output']:t.add_argument('--'+k,required=True)
    f=sub.add_parser('forecast')
    for k in ['input','model','output']:f.add_argument('--'+k,required=True)
    s=sub.add_parser('settle')
    for k in ['snapshot','result','model','output']:s.add_argument('--'+k,required=True)
    a=sub.add_parser('summarize');a.add_argument('--output',required=True);a.add_argument('settlements',nargs='+')
    a=p.parse_args()
    if a.command=='freeze':train_and_replay(a)
    elif a.command=='forecast':
        x=read(a.input);m=read(a.model);write_new(a.output,forecast(x,m,dt.datetime.now(dt.timezone.utc)))
    elif a.command=='settle':write_new(a.output,settle(read(a.snapshot),read(a.result),read(a.model)))
    else:write_new(a.output,audit_summary([read(p) for p in a.settlements]))
if __name__=='__main__':main()
