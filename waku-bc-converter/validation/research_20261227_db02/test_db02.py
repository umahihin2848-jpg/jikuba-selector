import unittest,numpy as np,pandas as pd
from db02 import profiles,calibrate,MET,GC,EC
class TestDemand(unittest.TestCase):
    def test_future_and_same_day(self):
        t=pd.DataFrame([dict(race_id=str(i),date=d,event_id=e,surface='芝',distance=1600,venue='東京',going='良',grade_actual='G1',**{m:v for m in MET}) for i,(d,e,v) in enumerate([('2020-01-01','b',1),('2020-01-02','a',3),('2020-01-03','a',4),('2020-01-03','b',500),('2020-01-04','a',7)])])
        p=profiles(t);t.loc[3:,MET]=10000;q=profiles(t)
        np.testing.assert_allclose(p.loc[:3,GC+EC],q.loc[:3,GC+EC],equal_nan=True)
        self.assertAlmostEqual(p.loc[2,'e_speed'],(3-1)/5)
        self.assertAlmostEqual(p.loc[2,'g_speed'],1)
    def test_calibration(self):
        for z in [np.arange(12)/3, np.linspace(-40,40,18),np.zeros(16)]:
            p=calibrate(z);self.assertAlmostEqual(p.sum(),3);self.assertTrue((np.diff(p)>=0).all())
if __name__=='__main__':unittest.main()
