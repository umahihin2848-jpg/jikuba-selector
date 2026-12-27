# TRIO01 reproducibility
Python 3 + numpy, pandas, scipy, scikit-learn; sibling research_20261227_asc01/asc01.py. Private inputs are not distributed.
```
OPENBLAS_NUM_THREADS=1 python trio01.py --db /path/to/graded_event_db.sqlite --archive /path/to/previous-axis-trio-backtest.zip --master /path/to/grade-master.zip --umade /path/to/umade.csv --output results.json
python test_trio01.py
```
Audit all-grade DB, exact historical archived panel, separate raw-final-market proxy and market-free Ability/old M3. Identical fixed-axis candidate counts; exact unordered triples. See preregistration and results. No operational scoring or purchase code is changed; no runner outcomes or raw source data in repository. 
