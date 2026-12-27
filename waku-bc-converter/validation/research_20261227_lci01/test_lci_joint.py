import unittest,numpy as np,pandas as pd
from lci_joint import crps,interp,simulations,metrics
class TestJoint(unittest.TestCase):
    def test_crps_point(self):
        x=np.tile([1.,-2.],(20,1));np.testing.assert_allclose(crps(x,np.array([2.,0.])),[1,2])
    def test_interpolation(self):
        np.testing.assert_allclose(interp(np.array([0.,1.,2.]),3),[0,1,2])
    def test_same_donor_vectors(self):
        g=pd.DataFrame({'A':np.arange(12.),'gpred':np.arange(12.)/3})
        donors=[pd.DataFrame({'ec':np.arange(12.)*k,'eg':np.arange(12.)*k}) for k in range(5)]
        a,b,n=simulations(g,donors,np.random.default_rng(1),100)
        self.assertEqual(n,5);self.assertTrue(np.isfinite(a).all())
        np.testing.assert_allclose(b,np.tile((g.A-g.A.median()-g.gpred+g.gpred.median()).to_numpy(),(100,1)),atol=1e-10)
if __name__=='__main__':unittest.main()
