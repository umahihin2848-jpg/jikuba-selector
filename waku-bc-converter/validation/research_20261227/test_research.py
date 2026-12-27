import unittest
import numpy as np
import pandas as pd
from track_context import date_parts, lap_key, shrink, add_prior, fit_weight
from grade_rpci import prior_values

class ResearchGuards(unittest.TestCase):
    def test_date_components(self):
        self.assertEqual(date_parts('2026.10. 4'),'20261004')
        self.assertEqual(date_parts('2026. 1. 4'),'20260104')
        self.assertEqual(date_parts('bad'),'')
    def test_laps(self):
        self.assertEqual(lap_key(' 12.0-11.3'),(120,113))
        self.assertIsNone(lap_key('7.0-12.0'))
        self.assertIsNone(lap_key('missing'))
    def test_shrink_empty(self):
        self.assertEqual(shrink([]),0.)
        self.assertAlmostEqual(shrink([1.,2.]),.75)
    def test_prior_same_day_and_surface_only(self):
        cols=['rid','date','venue','surface','r','cls','residual']
        rr=pd.DataFrame([
           ('a','20261004','東京','芝',1,7,2),
           ('b','20261004','東京','芝',5,67,-1),
           ('target','20261004','東京','芝',11,195,999),
           ('later','20261004','東京','芝',12,7,999),
           ('otherdate','20261003','東京','芝',1,7,999),
           ('othervenue','20261004','京都','芝',3,7,999),
           ('othersurface','20261004','東京','ダ',3,7,999)],columns=cols)
        row=add_prior(rr,rr[rr.rid.eq('target')]).iloc[0]
        self.assertEqual(row.n_high,1);self.assertEqual(row.n_all,2)
        self.assertAlmostEqual(row.x_high,-1/3);self.assertAlmostEqual(row.x_all,.25)
    def test_no_prior_observation(self):
        x=pd.DataFrame([dict(rid='a',date='20261004',venue='東京',surface='芝',r=1,cls=195,residual=9)])
        r=add_prior(x,x).iloc[0]
        self.assertEqual(r.n_all,0);self.assertEqual(r.x_all,0.)
    def test_event_history_asof_and_name_course_grade(self):
        rows=pd.DataFrame([
          ['previous','20250101','東京',11,'同名','東京|芝|1600|0',195,4.],
          ['wrong_course','20250102','京都',11,'同名','京都|芝|1600|0',195,99.],
          ['wrong_grade','20250103','東京',11,'同名','東京|芝|1600|0',179,99.],
          ['target','20260101','東京',11,'同名','東京|芝|1600|0',195,999.],
          ['same_day','20260101','東京',12,'同名','東京|芝|1600|0',195,999.],
          ['future','20260102','東京',11,'同名','東京|芝|1600|0',195,999.],
          ['wrong_name','20250104','東京',11,'違う','東京|芝|1600|0',195,99.]
          ],columns=['rid','date','venue','r','name','course','cls','residual'])
        a=prior_values(rows).set_index('rid')
        self.assertEqual(a.loc['target','n_prior'],1)
        self.assertAlmostEqual(a.loc['target','x_event'],1.)
        self.assertEqual(a.loc['same_day','n_prior'],1)
        self.assertEqual(a.loc['previous','n_prior'],0)
    def test_weight_bounds(self):
        self.assertEqual(fit_weight(np.array([1.]),np.array([10.])),1.5)
        self.assertEqual(fit_weight(np.array([1.]),np.array([-1.])),0.)
        self.assertEqual(fit_weight(np.array([0.]),np.array([10.])),0.)

if __name__=='__main__':unittest.main()
