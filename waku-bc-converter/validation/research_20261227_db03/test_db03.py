import unittest
import numpy as np,pandas as pd
from db03 import countprob,tilt,forecasts,KEYS
class TestCount(unittest.TestCase):
    def test_uniform_count(self):
        from math import comb
        q=countprob(np.ones(12)*12,1)
        expected=[comb(5,m)*comb(3,d)*comb(4,3-m-d)/comb(12,3) for m,d in KEYS]
        np.testing.assert_allclose(q,expected)
    def test_zero_history(self):
        q=countprob(np.arange(2.,14.),.8)
        np.testing.assert_allclose(tilt(q,np.zeros(10),np.zeros(10)),q)
    def test_asof_guard(self):
        ds=pd.DataFrame([dict(event=e,date=d,year=2025,venue='中山',surface='芝',distance=2000,grade='G1',odds=np.arange(2.,14.),outcome=y) for e,d,y in [('a','2025-01-01',0),('b','2025-01-02',1),('a','2025-01-03',2),('c','2025-01-03',3),('a','2025-01-04',4)]])
        a,b,c,n=forecasts(ds,.8);ds.loc[3:,'outcome']=9
        x,y,z,m=forecasts(ds,.8)
        np.testing.assert_allclose(c[:4],z[:4]); np.testing.assert_allclose(b[:4],y[:4])
        self.assertEqual(n[2],1)
if __name__=='__main__':unittest.main()
