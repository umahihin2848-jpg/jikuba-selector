import unittest
import pandas as pd
from completeness import unique,close,count_e
class TestAudit(unittest.TestCase):
 def test_ambiguous_keys(self):
  x=pd.DataFrame({'id':['a','a','b','b'],'value':[1,1,2,3]})
  self.assertEqual(unique(x,['id']).id.tolist(),['a'])
 def test_clock(self):
  a=pd.Series([100.,100.,float('nan')]);b=pd.Series([100.04,100.06,100.])
  self.assertEqual(close(a,b).tolist(),[True,False,False])
 def test_prior_same_day_excluded(self):
  x=pd.DataFrame({'target':['t']*4,'horse':['h']*4,'date':['2024-01-01','2024-01-02','2024-01-02','2025-01-03'],'id':['a','b','c','d']})
  # Strictly previous date only; same day rows never serve as prior to one another.
  self.assertEqual(count_e(x),{'train_rows':0,'train_horses':0,'test_rows':1,'test_horses':1})
if __name__=='__main__':unittest.main()
