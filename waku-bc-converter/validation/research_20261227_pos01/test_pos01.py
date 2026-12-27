import numpy as np
import pandas as pd
from scipy.special import softmax
from pos01 import summarize_history,features,candidate_sets,context,MODELS
import asc01 as asc
import trio01

def test_history_shrinkage_and_day_cutoff():
    assert summarize_history([])==(.5,0,0.,0)
    f,n,a,m=summarize_history([(0.1,.4),(.5,np.nan),(.9,.2)])
    assert n==3 and m==2 and np.isclose(f,.5) and np.isclose(a,.12)
    d=pd.DataFrame([dict(date=x,race_id=str(i),horse_no=1,regkey='a|2020',surface='芝',distance=1600,field=12,rank=3,m3Rank=7,ability_hist_n=4,gap=.2) for i,x in enumerate(['2020-01-01','2020-01-02','2020-01-03'])])
    u=pd.DataFrame([dict(date=x,regkey='a|2020',surface='芝',front=f,advance=a) for x,f,a in [('2020-01-01',.4,.2),('2020-01-02',.6,-.4),('2020-01-03',1.,1.)]])
    t=features(d,u)
    assert t.front_n.tolist()==[0,1,2] and np.allclose(t.front,[.5,.4,.5])
    assert np.isclose(t.advance[0],0) and np.isclose(t.advance[1],.05) and np.isclose(t.advance[2],-.04)
    assert np.isclose(t.delta_x_advance[1],(4/11)*.05)
    assert (t.relative_front==0).all()

def test_candidates_fixed_count_and_condition():
    p,m=asc.probs(softmax(np.linspace(1,-1,12)),3);c,_=trio01.set_design(12)
    ix,q,cond,mar,top4,top6,union=candidate_sets(c,p,0)
    assert len(top4)==4 and len(set(top4))==4 and 0 not in top4
    assert len(top6)==6 and len(ix)==55 and np.isclose(q,m[0])
    assert np.isclose(cond.sum(),1) and np.isclose(mar.sum(),2)
    assert len(union)>=4

def test_candidate_capture_vs_pair():
    p,m=asc.probs(softmax(np.linspace(1,-1,12)),3);c,_=trio01.set_design(12)
    g=pd.DataFrame({'date':['2025-01-01']*12,'year':[2025]*12,'finish':[1,2,3,4,5,6,7,8,9,10,11,12],'popularity':[1,6,8,2,3,4,5,7,9,10,11,12]})
    row=context(g,c,{k:p for k in MODELS},0,'fixed')
    assert row['hole_n']==2 and row['B1_cand_hole']==2 and row['B1_form_hit']==1 and row['B1_form_hole']==1
    row=context(g,c,{k:p for k in MODELS},8,'fixed')
    assert row['axis_event']==0 and row['B1_cand_hole']==row['B1_form_hit']==row['B1_pair_hit']==0
if __name__=='__main__':
    for f in [test_history_shrinkage_and_day_cutoff,test_candidates_fixed_count_and_condition,test_candidate_capture_vs_pair]:
        f();print(f.__name__,'PASS')
