import numpy as np
import pandas as pd
from td01 import affinity,lap_metrics,hist_design,MET,GC,EC

def test_similarity_and_shrink():
    a=np.array([-1,0,1]);x=np.array([-1,0,1])
    assert affinity(a,x,1,.7)>0
    assert affinity(a,x,-1,.7)<0
    assert affinity([1,1,1],x,1,.7)==0
    assert affinity([0,1],[0,1],1,.7)==0

def test_uniform_definition():
    v=[120]*10
    z=lap_metrics(v)
    assert np.allclose(z,[60,60,60,0,0])

def test_day_block_and_neutral():
    h=pd.DataFrame([{'date':date,'reg':'H|2018','surface':'芝','distance':2000,'y':y,'performance':.5,'all':v,'na':1,**dict(zip(MET,[60+v,61,60,.5,.1]))} for date,y,v in [('2021-01-01',-1,-1),('2021-01-02',0,0),('2021-01-03',1,1),('2021-01-04',9,5)]])
    d=pd.DataFrame([{'race_id':'r','date':'2021-01-04','year':2021,'age':3,'horse_name':'H','horse_no':1,'surface':'芝','distance':2000,'prior_editions':1,**dict(zip(GC,[61,61,60,.5,.1])),**dict(zip(EC,[0]*5))}])
    p=pd.DataFrame([{'race_id':'r','high':-1,'all':1,'nh':1,'na':2}])
    a=hist_design(d,h,p)
    assert int(a.h_n.iloc[0])==3 and a.compat_all.iloc[0]>0 and a.compat_high.iloc[0]<0
    h.loc[h.date=='2021-01-04','y']=-999
    b=hist_design(d,h,p)
    assert np.allclose(a[['compat_all','compat_high','compat_generic','compat_event']],b[['compat_all','compat_high','compat_generic','compat_event']])
    p.loc[:,'na']=0
    c=hist_design(d,h,p);assert c.compat_all.iloc[0]==c.compat_high.iloc[0]==0
if __name__=='__main__':
    for f in (test_similarity_and_shrink,test_uniform_definition,test_day_block_and_neutral):
        f();print(f.__name__,'PASS')
