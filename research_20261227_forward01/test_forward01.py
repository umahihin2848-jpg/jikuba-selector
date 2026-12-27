import copy, datetime as dt, math, tempfile, unittest
from pathlib import Path
import forward01 as f
HERE=Path(__file__).resolve().parent

def sample():
    return {'schema':'forward01-input-v1','race':{'race_id':'2027010506010111','date':'2027-01-05','post_at':'2027-01-05T15:30:00+09:00','venue':'中山','surface':'芝','distance':2000,'grade':'G3','going':'良','field':12,'prior_rpci':53.1},
            'axis':{'horse_no':1,'app_show_prob':.6},'origin':{'source_sha256':'0'*64,'captured_at':'2027-01-05T12:00:00+09:00','history_through':'2027-01-04','ability_version':'Ability C','m3_version':'P3-81','parity_audit_sha256':None},
            'horses':[{'horse_no':i,'horse_name':f'合成馬{i:02d}','rank':i,'m3Rank':13-i,'gap':float(i)/10,'ability_hist_n':4,'front':i/12,'front_n':3,'advance':0.01*(i-6),'advance_n':3} for i in range(1,13)]}
def result(hit=True):
    x=sample();order=[1,7,9] if hit else [2,7,9]
    order+=list(i for i in range(1,13) if i not in order)
    return {'race_id':x['race']['race_id'],'date':x['race']['date'],'status':'normal','horses':[{'horse_no':i,'horse_name':f'合成馬{i:02d}','finish':order.index(i)+1,'popularity':i} for i in range(1,13)]}
class TestForward(unittest.TestCase):
    def setUp(self):
        self.x=sample();self.m=f.read(HERE/'frozen_model.json');self.now=f.timestamp('2027-01-05T13:00:00+09:00')
    def snapshot(self):return f.forecast(self.x,self.m,self.now)
    def test_normalization_and_bayes(self):
        s=self.snapshot();p=s['prediction'];q=p['scenario']
        self.assertAlmostEqual(q['fast_proxy_given_axis_top3'],q['fast_proxy_prior']*q['axis_show_if_fast']/p['models']['E']['axis_show'])
        for x in p['models'].values():
            self.assertEqual(len(x['pair6']),6);self.assertEqual(len(x['partner4']),4);self.assertAlmostEqual(sum(r['p_given_axis'] for r in x['pairs']),1)
        self.assertAlmostEqual(p['models']['E']['axis_show'],p['models']['M']['axis_show'],places=6)
    def test_future_and_target_fields_rejected(self):
        with self.assertRaises(ValueError):f.forecast(self.x,self.m,f.timestamp('2027-01-05T15:30:01+09:00'))
        for field,where,value in [('history_through','origin','2027-01-05'),('finish','race',1),('app_show_prob','axis',.49)]:
            x=copy.deepcopy(self.x);x[where][field]=value
            with self.assertRaises(ValueError):f.forecast(x,self.m,self.now)
    def test_settlement_and_mismatch(self):
        s=self.snapshot();r=f.settle(s,result(),self.m)
        self.assertEqual((r['state'],r['axis_event'],r['hole_n']),('resolved',1,2))
        self.assertFalse(r['independent_time_proof']);self.assertFalse(r['parity_verified'])
        r0=f.settle(s,result(False),self.m);self.assertEqual(r0['axis_event'],0);self.assertIsNone(r0['models']['E']['cond_nll'])
        q=result();q['horses'][0]['horse_name']='別馬'
        self.assertEqual(f.settle(s,q,self.m)['state'],'excluded')
        q=result();q['horses'][0]['finish']=q['horses'][1]['finish']
        self.assertEqual(f.settle(s,q,self.m)['state'],'excluded')
        s['prediction']['models']['E']['axis_show']=.99;s['snapshot_sha256']=f.digest({k:v for k,v in s.items() if k!='snapshot_sha256'})
        with self.assertRaises(ValueError):f.settle(s,result(),self.m)
    def test_no_overwrite_no_duplicates_no_certification(self):
        r=f.settle(self.snapshot(),result(),self.m)
        summary=f.audit_summary([r]);self.assertEqual(summary['certified_prospective_races'],0);self.assertFalse(summary['production_gate']);self.assertFalse(summary['sample_floor_met'])
        with self.assertRaises(ValueError):f.audit_summary([r,r])
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'snap.json';f.write_new(p,r)
            with self.assertRaises(FileExistsError):f.write_new(p,r)
if __name__=='__main__':unittest.main()
