import numpy as np
import pandas as pd
from lci02 import hist_features,features,early_lap

def test_shrink_and_neutral():
    assert hist_features([],2000)[-2:]==[0,0]
    assert hist_features([(1,1,0,2000,0),(2,2,0,2000,0)],2000)[-2:]==[0,0]
    h=[(-1,-1,1,2000,.5),(0,0,1,2000,.5),(1,1,1,2000,.5)]
    z=hist_features(h,2000)
    assert np.isclose(z[-2],2/6)
    assert np.isclose(z[-1],(2/6)*(-600/1400))
def test_no_same_day_future():
    rows=[]
    for date,rid,early,y in [('20200101','r1',70.,0.),('20200102','r2',70.,1.),('20200102','r3',73.,2.),('20200103','r4',70.,3.)]:
        rows.append(dict(date=date,race_id=rid,reg='h',distance=1800,venue='v',going='良',cls=2,early=early,y=y,gap600=.1,finish=1,field=5,leader600=early/2))
    d=pd.DataFrame(rows)
    a=features(d)
    assert a.hist_n.tolist()==[0,0,0,2]
    d.loc[3,'y']=999;d.loc[3,'early']=99
    b=features(d)
    assert np.array_equal(a[['hist_n','mean_y','slope','adjust']].to_numpy(),b[['hist_n','mean_y','slope','adjust']].to_numpy())
def test_lap_and_extrapolation():
    assert np.isclose(early_lap('12-12-12-12-12-12-12-12',1600),60)
    assert np.isnan(early_lap('12-12',1600))
    h=[(1,1,10,2000,.5),(2,2,10,2000,.5),(3,3,10,2000,.5)]
    z=hist_features(h,2000)
    assert np.isclose(z[-1],-z[-2]) # clipped to observed x minimum 1
if __name__=='__main__':
    for f in (test_shrink_and_neutral,test_no_same_day_future,test_lap_and_extrapolation):
        f();print(f.__name__,'PASS')
