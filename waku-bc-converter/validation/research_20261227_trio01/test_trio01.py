import numpy as np
import pandas as pd
from scipy.special import softmax
from trio01 import set_design,residual_features,match_joint,fit_pl_fast
import asc01 as asc

def test_orthogonality_and_match():
    g=pd.DataFrame({'front':np.linspace(.1,.9,12),'strength':np.linspace(.8,.2,12)})
    p=asc.probs(softmax(np.linspace(-1,1,12)),3)[0]
    c,I=set_design(len(g))
    F=residual_features(p,g)
    assert np.max(np.abs(p@F))<1e-10
    assert np.max(np.abs(I.T@(p[:,None]*F)))<1e-9
    q,err=match_joint(p,F@np.array([.8,-.5,.2]))
    assert np.isclose(q.sum(),1)
    assert err<1e-8
    assert not np.allclose(q,p)
    assert np.max(np.abs(q@I-p@I))<1e-8
    for i in range(len(g)):assert np.isclose(q[(c==i).any(axis=1)].sum(),(p@I)[i])
def test_zero_tilt():
    p=asc.probs(softmax(np.arange(9)/4),3)[0]
    q,err=match_joint(p,np.zeros_like(p))
    assert np.allclose(q,p) and err<1e-10
def test_packed_fit_equivalence():
    rng=np.random.default_rng(2712)
    xs=[rng.normal(size=(n,3)) for n in [7,8,12,15,18,10]]
    orders=[rng.permutation(len(z))[:3] for z in xs]
    assert np.allclose(fit_pl_fast(xs,orders),asc.fit_pl(xs,orders),atol=1e-5)
if __name__=='__main__':
    for fn in (test_orthogonality_and_match,test_zero_tilt,test_packed_fit_equivalence):
        fn();print(fn.__name__,'PASS')
