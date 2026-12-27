import numpy as np
import pandas as pd
from trio02 import base_prediction,conditional,calibrated,fit_calibration,score_context
import asc01 as asc
import trio01
from scipy.special import softmax
def fixture():
    weights=softmax(np.linspace(1,-1,12));p,m=asc.probs(weights,3)
    c,_=trio01.set_design(12);rank=np.arange(1,13)
    return p,m,c,rank

def test_conditional_and_tail():
    p,m,c,rank=fixture();ix,pairs,r,h,z,q=conditional(p,m,c,rank,0)
    assert len(r)==55 and np.isclose(r.sum(),1) and np.isclose(q,m[0])
    assert np.array_equal(h,(rank[pairs]>=6).sum(axis=1))
    assert np.all(pairs!=0)
    pred=calibrated(r,z,{'T':np.zeros(1),'H':np.zeros(3),'D':np.zeros(5)})
    for v in pred.values():assert np.allclose(v,r)
    v=calibrated(r,z,{'H':np.array([0.,.8,1.2])})['H']
    assert v[h>0].sum()>r[h>0].sum()
    assert np.isclose((q*v).sum(),q)
    # axis order/number has no impact on conditional normalization
    assert np.isclose(conditional(p,m,c,rank,11)[2].sum(),1)

def test_synthetic_fit_recovers_tail_shift():
    p,m,c,rank=fixture()
    _,_,r,h,z,_=conditional(p,m,c,rank,0)
    # deterministic repeated teacher tail pair; fit should favor that mass.
    i=int(np.flatnonzero(h==2)[0]);fit=fit_calibration([(r,z,i)]*150)
    assert calibrated(r,z,fit)['H'][h==2].sum()>r[h==2].sum()

def test_capture_exact_not_union():
    p,m,c,rank=fixture()
    g=pd.DataFrame({'date':['2025-01-01']*12,'year':[2025]*12,'grade':['G2']*12,'finish':[1,3,4,5,6,7,8,9,10,11,12,2],'popularity':np.arange(1,13)})
    row=score_context(g,p,m,c,rank,0,{'T':np.zeros(1),'H':np.zeros(3),'D':np.zeros(5)},'fixed')
    assert row['axis_event']==row['hole_event']==row['hole_partners']==1
    assert row['B_hit']==row['T_hit']==row['H_hit']==row['D_hit']
    assert row['B_hole_hit']<=row['B_hole_union']
    r2=score_context(g,p,m,c,rank,2,{'T':np.zeros(1),'H':np.zeros(3),'D':np.zeros(5)},'fixed')
    assert not r2['axis_event'] and r2['B_hit']==r2['B_hole_hit']==0
if __name__=='__main__':
    for f in [test_conditional_and_tail,test_synthetic_fit_recovers_tail_shift,test_capture_exact_not_union]:
        f();print(f.__name__,'PASS')
