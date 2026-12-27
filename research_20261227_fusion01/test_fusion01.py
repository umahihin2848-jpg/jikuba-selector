import unittest
import numpy as np
import fusion01 as f
class TestFusion(unittest.TestCase):
    def test_disjoint_blocks_and_dropouts(self):
        self.assertEqual(len(set(sum(f.BLOCKS.values(),[]))),len(f.Q))
        for k,block in [('X_A','A'),('X_M','M'),('P0','L'),('X_P','P')]:
            self.assertEqual(set(f.COLS[k]),set(f.Q)-set(f.BLOCKS[block]))
    def test_simplex_and_conditional_bayes(self):
        p={k:np.array([.05+i*.05,.3,.65-i*.05]) for i,k in enumerate(f.EXPERTS)}
        q=f.pool(p,f.PRIOR);self.assertAlmostEqual(q.sum(),1)
        mask=np.array([True,True,False]);ax=np.array([p[k][mask].sum() for k in f.EXPERTS])
        posterior=f.PRIOR*ax/(f.PRIOR@ax)
        c=sum(v*p[k][mask]/ax[i] for i,(k,v) in enumerate(zip(f.EXPERTS,posterior)))
        np.testing.assert_allclose(c,q[mask]/q[mask].sum())
        with self.assertRaises(ValueError):f.pool(p,np.ones(5))
    def test_meta_train_favors_better_experts_without_leak(self):
        a=np.tile([.05,.08,.07,.08,.12],(40,1))
        w=f.train_pool(a)
        self.assertGreater(w[-1],f.PRIOR[-1]);self.assertAlmostEqual(w.sum(),1);self.assertTrue((w>=0).all())
        self.assertLessEqual(f.objective(w,a)[0],f.objective(f.PRIOR,a)[0])
        flat=np.tile(np.ones(5)*.01,(20,1))
        np.testing.assert_allclose(f.train_pool(flat),f.PRIOR,atol=1e-6)
    def test_exact_marginal_match(self):
        np.random.seed(34)
        n=12;c,I=f.trio.set_design(n)
        w=[np.random.dirichlet(np.ones(n)*3) for _ in f.EXPERTS]
        p={k:f.asc.probs(v,3)[0] for k,v in zip(f.EXPERTS,w)}
        q=f.pool(p,f.PRIOR);init=sum(v*b for v,b in zip(w,f.PRIOR))
        m=f.asc.match_marginal(q@I,3,init)
        np.testing.assert_allclose(m@I,q@I,atol=1e-6)
if __name__=='__main__':unittest.main()
