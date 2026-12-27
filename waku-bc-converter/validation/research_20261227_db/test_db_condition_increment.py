import unittest
import numpy as np
import pandas as pd
from db_condition_increment import conditional_scores

class TestAsOfConditionScoring(unittest.TestCase):
    def row(self, id, date, draw, cond, actual=0, venue='東京', grade='G1'):
        return dict(id=id,date=date,draw=draw, race_id=date+venue, event_id='X',
                    venue=venue,surface='芝',distance=1600,grade_actual=grade,
                    cond_finish=cond,cond_match=np.nan,cond_prior=np.nan,top3=actual,pA=.2)
    def test_prior_date_same_day_and_course(self):
        # Three historical yes and no per event; evaluation rows never see their own outcomes.
        rows=[self.row(f'y{i}','2024-01-01',i+1,1,1) for i in range(3)]
        rows += [self.row(f'n{i}','2024-01-01',i+4,0,0) for i in range(3)]
        rows += [self.row('yes','2025-01-01',1,1,0),self.row('no','2025-01-01',2,0,1)]
        rows += [self.row('same_date','2025-01-01',3,1,1)]
        rows += [self.row('other_course','2025-01-01',4,1,0,'中山'),self.row('other_grade','2025-01-01',5,1,0,'東京','G2')]
        d=conditional_scores(pd.DataFrame(rows)).set_index('id')
        for i in range(3):self.assertEqual(d.loc[f'y{i}','score'],0)
        self.assertAlmostEqual(d.loc['yes','score'],.5*3/13/3)
        self.assertAlmostEqual(d.loc['no','score'],-.5*3/13/3)
        self.assertAlmostEqual(d.loc['same_date','score'],d.loc['yes','score'])
        self.assertEqual(d.loc['other_course','score'],0)
        self.assertEqual(d.loc['other_grade','score'],0)
    def test_missing_condition_not_zero_category(self):
        rows=[self.row('unknown','2024-01-01',1,np.nan,1),self.row('next','2025-01-01',1,0,0)]
        d=conditional_scores(pd.DataFrame(rows)).set_index('id')
        self.assertEqual(d.loc['next','score'],0)
        self.assertEqual(d.loc['unknown','active_conditions'],0)

if __name__=='__main__':unittest.main()
