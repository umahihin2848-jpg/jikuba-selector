import numpy as np
import pandas as pd
from lci03 import pair_fit,summaries,features,graded_only
import sqlite3,tempfile
from pathlib import Path

def test_matched_sign():
    a=np.array([[1600,0,.2,50,.5,-.5],[1600,1,.2,50,.5,.5],[1600,.1,.3,51,.5,-.5],[1600,1.1,.3,51,.5,.5]])
    s,n=pair_fit(a,True)
    assert n==2 and np.isclose(s,2/3)
    b=a.copy();b[:,1]*=-1
    assert np.isclose(pair_fit(b,True)[0],-s)
    f=summaries(a,1600,.5,True);assert f[12]>0 and np.isclose(f[-1],s*.5)
    assert summaries(a,1600,.5,False)[12]==0.

def test_matching_rejects_pace_position_confound():
    a=np.array([[1600,0,.2,45,.5,-.5],[1600,1,1.5,60,.5,.5],[1600,.1,.3,45,.5,-.5],[1600,1.1,1.6,60,.5,.5]])
    assert pair_fit(a,False)[0]>0
    assert pair_fit(a,True)==(0.,0)
    a[:,5]=np.nan;assert pair_fit(a,True)==(0.,0)

def test_no_same_day_or_future():
    rows=[]
    for i,day in enumerate(['2023-01-01','2023-01-02','2023-01-02','2023-01-03']):
        rows.append(dict(date=day,race_id=str(i),horse_no=1,reg='horse|2020',surface='芝',distance=1600,y=i,gap600=.2,rpci=50,performance=.5,x=(-1)**i*.5,na=1))
    d=features(pd.DataFrame(rows))
    assert d.n.tolist()==[0,1,1,3]
    assert d.M_pairs.tolist()==[0,0,0,1]
    assert (d.M_delta==0).all()
def test_grade_scope():
    rows=[];runners=[];editions=[]
    for surface,rid in [('芝','2023010101010111'),('ダ','2023010101010112')]:
        editions.append(dict(race_id=rid,field_declared=5,complete_results=1,result_n=5,surface=surface,distance=1600))
        for i in range(1,6):
            hid=rid+f'{i:02d}';name=f'horse{i}'
            rows.append(dict(id=hid,race_id=rid,horse=name,reg=name+'|2020',finish=i,popularity=i,late=35.,surface=surface,distance=1600))
            runners.append(dict(id=hid,race_id=rid,horse=name,reg='2020000000',finish=i,pop=i,last600_horse=35.,record_status='result_record'))
    with tempfile.TemporaryDirectory() as x:
        path=Path(x)/'test.sqlite'
        with sqlite3.connect(path) as c:
            pd.DataFrame(runners).to_sql('runners',c,index=False)
            pd.DataFrame(editions).to_sql('editions',c,index=False)
        d,a=graded_only(pd.DataFrame(rows),path)
        assert len(d)==10 and a['accepted_芝']==a['accepted_ダ']==1
        bad=pd.DataFrame(rows);bad.loc[bad.surface=='ダ','late']=40.
        d,a=graded_only(bad,path)
        assert len(d)==5 and a['mismatch']==1

if __name__=='__main__':
    for f in [test_matched_sign,test_matching_rejects_pace_position_confound,test_no_same_day_or_future,test_grade_scope]:
        f();print(f.__name__,'PASS')
