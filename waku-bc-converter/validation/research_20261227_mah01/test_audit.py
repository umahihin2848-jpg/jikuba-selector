import pathlib,tempfile,unittest
import numpy as np
from audit_mahmoud import parse,correlations
from audit_l5 import parse_l5

class TestSchema(unittest.TestCase):
    def test_l3_and_l5_are_distinct(self):
        common='2026-12-27 中山11R\n 1 テストホース 牡 4\n'
        row='2025-01-01 仮レース 中山 11 芝2000 1 1 仮騎手 56 500 2 2:00.1 良 0 4-4-3-3 '
        l3=common+' 日付 レース名 通過順 指数 L3追走 L3指数\n'+row+'72 12 3\n'
        l5=common+' 日付 レース名 通過順 指数 L5追 L5指 L5-3 L3指\n'+row+'72 7 8 5 3\n'
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/'synthetic.txt';p.write_text(l3+'\f'+l5)
            a,c=parse([p]);b,e=parse_l5([p])
            self.assertEqual(len(a),1);self.assertEqual(len(b),1)
            self.assertEqual(c['excluded_L5_detail_pages'],1)
            self.assertEqual((a.P.iloc[0],a.L.iloc[0]),(12,3))
            self.assertEqual((b.P5.iloc[0],b.S.iloc[0],b.L5.iloc[0]),(7,5,8))
    def test_confirmed_precedence(self):
        page='2026-12-27 中山11R\n 1 テストホース 牡 4\n 日付 レース名 通過順 指数 L3追走 L3指数\n2025-01-01 仮レース 中山 11 芝2000 1 1 仮騎手 56 500 2 2:00.1 良 0 4-4-3-3 72 12 '
        with tempfile.TemporaryDirectory() as d:
            a=pathlib.Path(d)/'pre.txt';b=pathlib.Path(d)/'枠順確定.txt'
            a.write_text(page+'1');b.write_text(page+'3')
            x,c=parse([a,b]);self.assertEqual(len(x),1);self.assertEqual(x.L.iloc[0],3)
    def test_correlations(self):
        n,r,s=correlations([1,2,3],[3,2,1])
        self.assertEqual(n,3);self.assertAlmostEqual(r,-1);self.assertAlmostEqual(s,-1)
        self.assertTrue(np.isnan(correlations([1,1,1],[1,2,3])[1]))
if __name__=='__main__':unittest.main()
