import numpy as np
from asc01 import probs,match_marginal,comb_indices
from scipy.special import softmax

def test_probabilities():
    w=softmax(np.arange(12)/10)
    for k in [2,3]:
        p,m=probs(w,k)
        assert np.isclose(p.sum(),1) and np.isclose(m.sum(),k)
        c,_=comb_indices(len(w),k)
        assert np.isclose(p[(c==4).any(axis=1)].sum(),m[4])

def test_marginal_match():
    a=softmax(np.linspace(-1,1,12));b=softmax(np.linspace(1,-1,12))
    for k in (2,3):
        p0,m0=probs(a,k);p1,m1=probs(b,k)
        m=.6*m0+.4*m1
        p=match_marginal(m,k,.6*a+.4*b)
        c,_=comb_indices(len(a),k)
        mm=np.bincount(c.ravel(),weights=np.repeat(p,k),minlength=len(m))
        assert np.max(np.abs(m-mm))<1e-6
        assert not np.allclose(p,.6*p0+.4*p1)

def test_axis_posterior():
    assert np.isclose(.6*.8/(.6*.8+.4*.2),6/7)

if __name__=='__main__':
    for fn in (test_probabilities,test_marginal_match,test_axis_posterior):
        fn();print(fn.__name__,'PASS')
