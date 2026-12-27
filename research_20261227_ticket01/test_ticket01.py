import unittest
import numpy as np
import ticket01 as t
class Tests(unittest.TestCase):
    def fixture(self):
        frames={1:1,2:1,3:2,4:2,5:3,6:3,7:4,8:4,9:5,10:5,11:6,12:6}
        order=[3,1,5];result=t.actual_tickets(order,frames)
        s=list(' '*717);s[0:3]='HR2';s[11:27]='2026010506010111';s[27:31]='1212';s[31:86]='0'*55
        for k,(st,w,n,width) in t.SEC.items():
            for j,key in enumerate(sorted(result[k])):
                ktext=''.join(str(x) for x in key) if k=='frame' else ''.join(f'{x:02}' for x in key)
                chunk=ktext+'000000450'+'1'.zfill(w-width-9);assert len(chunk)==w
                s[st+j*w:st+(j+1)*w]=chunk
        return ''.join(s).rstrip(),order,frames
    def test_hr_all_eight(self):
        s,order,fr=self.fixture();d=t.payouts(s,order,fr,12)
        self.assertEqual(set(d),set(t.TYPES))
        self.assertEqual(d['exacta'],{(3,1):4.5})
        self.assertEqual(d['trifecta'],{(3,1,5):4.5})
        self.assertEqual(len(d['wide']),3)
        self.assertEqual(d['frame'],{(1,2):4.5})
    def test_invalid(self):
        s,order,fr=self.fixture()
        with self.assertRaises(ValueError):t.payouts(s[:31]+'1'+s[32:],order,fr,12)
        with self.assertRaises(ValueError):t.payouts(s[:-5],order,fr,12)
        with self.assertRaises(ValueError):t.payouts(s,[1,3,5],fr,12)
    def test_different_event_requirements(self):
        _,order,fr=self.fixture()
        tk=t.make_tickets(5,[3,2,4,7],fr);a=t.actual_tickets(order,fr)
        self.assertTrue(tk['wide']&a['wide']);self.assertFalse(tk['trio']&a['trio'])
        self.assertTrue(tk['place']&a['place']);self.assertFalse(tk['win']&a['win'])
        self.assertTrue(all(12%len(v)==0 for v in tk.values()))
    def test_q_event_mass(self):
        _,_,fr=self.fixture();nums=np.arange(1,13);w=np.arange(1,13,dtype=float);w/=w.sum()
        tk=t.make_tickets(1,[2,3,4,5],fr)
        q=t.probabilities(nums,w,tk,fr)
        self.assertAlmostEqual(q['win'],w[0],places=12)
        self.assertTrue(q['wide']>=q['trio'] and q['wide']>=q['quinella'])
        self.assertTrue(q['place']>=q['wide'] and q['win']>=q['exacta'])
        self.assertTrue(q['trio']>=q['trifecta'])
if __name__=='__main__':unittest.main()
