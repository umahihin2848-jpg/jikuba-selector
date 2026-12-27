import numpy as np
import pandas as pd
from cs01 import performance_score,summaries,features

def test_sign_and_units():
    # same 1600m time, 0.6 seconds/1000m slow track vs fast.
    raw=performance_score(60,96,1600,0)
    assert np.isclose(raw,0)
    assert np.isclose(performance_score(60,96,1600,+.6),raw+.6)
    assert np.isclose(performance_score(60,96,1600,-.6),raw-.6)

def test_same_history():
    a=[[2000,.4,.1,67,-1.,0.,1.],[1800,.6,.2,67,-3.,-2.,-1.]]
    v=summaries(a,2000);assert v[0]==2
    assert np.isclose(v[7]-v[5],1.) and np.isclose(v[9]-v[5],2.)
    assert all(np.isnan(summaries(a[:1],2000)[5:]))
    assert summaries(a,3200)[0]==0

def test_day_cutoff():
    h=pd.DataFrame([{'date':date,'reg':'H|2018','surface':'芝','distance':2000,'performance':.5,'y':0,'cls':67,'actual_R':r,'actual_H':r+.2,'actual_C':r+.4} for date,r in [('2021-01-01',1),('2021-01-02',2),('2021-01-03',99)]])
    target=pd.DataFrame([{'date':'2021-01-03','race_id':'r','horse_no':1,'reg':'H|2018','surface':'芝','distance':2000}])
    a=features(target,h)
    assert int(a.nclock.iloc[0])==2 and np.isclose(a.speed_R_mean.iloc[0],5/3)
    h.loc[h.date=='2021-01-03','actual_R']=-999
    b=features(target,h)
    assert np.isclose(a.speed_R_mean.iloc[0],b.speed_R_mean.iloc[0])

if __name__=='__main__':
    for fn in (test_sign_and_units,test_same_history,test_day_cutoff):
        fn();print(fn.__name__,'PASS')
