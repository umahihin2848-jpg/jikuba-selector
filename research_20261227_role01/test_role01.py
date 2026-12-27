import copy,datetime as dt,itertools,unittest
from pathlib import Path
import numpy as np
import role01 as r
BASE=Path(__file__).resolve().parent
class Tests(unittest.TestCase):
    def test_slot_control(self):
        c,_=r.f.trio.set_design(7)
        q=r.f.asc.probs(np.array([.30,.22,.17,.13,.09,.06,.03]),3)[0]
        xa=r.f.asc.probs(np.array([.25,.16,.14,.12,.10,.09,.14]),3)[0]
        p={'q':q,'xa':xa};h=np.array([.1,.01,.01,.01,.01,.01,.99])
        a,pairs,cond,mar,score,picks=r.pick(c,p,h,0)
        self.assertTrue(np.isclose(cond.sum(),1))
        self.assertTrue(np.isclose(mar.sum(),2))
        self.assertTrue(np.array_equal(picks['R3'][:3],picks['Q'][:3]))
        self.assertEqual(picks['R3'][-1],6)
        self.assertNotIn(6,picks['Q'])
        self.assertTrue(np.all(score<=mar))
        self.assertTrue(all(len(set(v))==4 and 0 not in v for v in picks.values()))
    def fixture(self):
        m=r.fw.read(BASE/'frozen_model.json')
        x=r.fw.read(r.ROOT/'research_20261227_forward01/input_example.json');x['schema']='role01-input-v1'
        x['origin']['lci_model_sha256']='1'*64;x['origin']['lci_parity_audit_sha256']=None
        for i,h in enumerate(x['horses']):h['lci_A']=(i-6)/10
        return m,x
    def test_forecast_and_settlement(self):
        m,x=self.fixture()
        now=r.fw.timestamp('2027-01-05T13:00:00+09:00')
        s=r.forecast(x,m,now);p=s['prediction']
        self.assertAlmostEqual(sum(v['p_given_axis'] for v in p['all_pair_prob_Q']),1)
        self.assertAlmostEqual(sum(v['p_given_axis'] for v in p['partner_prob_Q']),2)
        self.assertTrue(all(len(v['formation6'])==6 for v in p['models'].values()))
        self.assertEqual(p['models']['R3']['partner4'][:3],p['models']['Q']['partner4'][:3])
        ax=x['axis']['horse_no']
        top=[ax,*p['models']['R3']['partner4'][:2]]
        rest=[h['horse_no'] for h in x['horses'] if h['horse_no'] not in top]
        order=top+rest
        result={'race_id':x['race']['race_id'],'date':x['race']['date'],'status':'normal','horses':[{'horse_no':h['horse_no'],'horse_name':h['horse_name'],'finish':order.index(h['horse_no'])+1,'popularity':h['horse_no']} for h in x['horses']]}
        a=r.settle(s,result,m)
        self.assertEqual(a['models']['R3']['form_hit'],1)
        self.assertFalse(a['certified'])
        self.assertEqual(r.summary([a])['axis_events'],1)
        broken=copy.deepcopy(s);broken['prediction']['models']['Q']['partner4'][0]=ax;broken['snapshot_sha256']=r.fw.digest({k:v for k,v in broken.items() if k!='snapshot_sha256'})
        with self.assertRaises(ValueError):r.settle(broken,result,m)
        result['horses'][1]['popularity']=result['horses'][0]['popularity']
        self.assertEqual(r.settle(s,result,m)['state'],'excluded')
    def test_reject_leakage_time_hash(self):
        m,x=self.fixture();now=r.fw.timestamp('2027-01-05T13:00:00+09:00')
        for k in ['finish','popularity','odds']:
            y=copy.deepcopy(x);y['horses'][0][k]=1
            with self.assertRaises(ValueError):r.make(y,m)
        y=copy.deepcopy(x);y['origin']['history_through']=y['race']['date']
        with self.assertRaises(ValueError):r.make(y,m)
        with self.assertRaises(ValueError):r.forecast(x,m,r.fw.timestamp(x['race']['post_at']))
        broken=copy.deepcopy(m);broken['head']['intercept']+=1
        with self.assertRaises(ValueError):r.make(x,broken)
    def test_no_axis_hit(self):
        pred={'models':{k:{'partner4':[2,3,4,5],'formation_mass_Q':.2} for k in r.MODELS}}
        out=r.outcomes(pred,1,{2,3,4},{3,4})
        self.assertEqual(out['axis_event'],0);self.assertEqual(out['hole_n'],0)
        self.assertTrue(all(v['form_hit']==v['cand_partner']==v['cand_hole']==0 for v in out['models'].values()))
if __name__=='__main__':unittest.main()
