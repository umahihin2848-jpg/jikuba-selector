import unittest
import numpy as np
import pandas as pd
import lci04 as l
class TestLCI04(unittest.TestCase):
    def test_same_marginals_different_pairing(self):
        a=[[1600,-1,0,.5],[1600,0,.2,.5],[1600,1,.4,.5]]
        b=[[1600,1,0,.5],[1600,0,.2,.5],[1600,-1,.4,.5]]
        aa=l.pair_summary(a,1600);bb=l.pair_summary(b,1600)
        np.testing.assert_allclose(aa[:-1],bb[:-1])
        self.assertGreater(aa[-1],0);self.assertLess(bb[-1],0);self.assertAlmostEqual(aa[-1],-bb[-1])
    def test_constant_or_missing(self):
        history=[[1600,1,.2,.2],[1600,1,.3,.2],[1600,1,.4,.2]]
        self.assertAlmostEqual(l.pair_summary(history,1600)[-1],0)
        self.assertEqual(l.pair_summary(history[:2],1600)[-1],0)
        self.assertEqual(l.pair_summary([[1600,1,np.nan,.2]],1600)[0],0)
        self.assertEqual(l.pair_summary(history,2200)[0],0)
    def test_recent_window_and_same_day(self):
        h=pd.DataFrame([dict(date=day,race_id=i,horse_no=1,reg='A',surface='芝',distance=1600,y=y,advance=g,front=.4) for i,(day,y,g) in enumerate([('2025-01-01',0,.1),('2025-01-02',1,.2),('2025-01-02',2,.3),('2025-01-03',0,.1)])])
        x=l.pair_features(h)
        self.assertEqual(x.pair_n.tolist(),[0,1,1,3])
        self.assertEqual(x.pair_excess.iloc[2],0)
        self.assertGreater(x.pair_excess.iloc[3],0)
        self.assertEqual(l.pair_summary([[1600,0,.1,.1]]*20,1600)[0],12)
    def test_single_new_feature(self):
        self.assertEqual(l.S2['J'][:-1],l.S2['I']);self.assertEqual(l.S2['J'][-1],l.EX)
        self.assertEqual(l.S1['J'][:-1],l.S1['B'])
if __name__=='__main__':unittest.main()
