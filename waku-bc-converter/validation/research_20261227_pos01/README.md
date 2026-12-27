# POS01 reproducibility
Python 3, numpy/pandas/scipy/scikit-learn; sibling research_20261227_trio01/trio01.py, research_20261227_asc01/asc01.py, research_20261227_db02/db02.py.
```
OPENBLAS_NUM_THREADS=1 python pos01.py --db /path/to/graded_event_db.sqlite --archive /path/to/prior-axis-trio-backtest.zip --master /path/to/grade-master.zip --ability /path/to/corrected-Ability-M3.zip --umade /path/to/umade.csv --output results.json
python test_pos01.py
```
Private input data not distributed. Exact previous front history match checked versus ASC01 producer. Separate old/corrected archives; strictly past features. Four partner candidates and unrestricted top six combinations evaluated separately. See PROTOCOL/RESULTS. No live prediction, odds/ROI, or production scoring changes.
