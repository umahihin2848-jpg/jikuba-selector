# TRIO02 reproducibility
Python 3, numpy/pandas/scipy/scikit-learn; sibling research_20261227_trio01/trio01.py, research_20261227_asc01/asc01.py, research_20261227_db02/db02.py. Private source data not distributed.
```
OPENBLAS_NUM_THREADS=1 python trio02.py --db /path/to/graded_event_db.sqlite --archive /path/to/prior-axis-trio-backtest.zip --master /path/to/grade-master.zip --ability /path/to/corrected-Ability-M3.zip --output results.json
python test_trio02.py
```
Exact unordered pairs conditional on a fixed axis being top3. Base axis probability unchanged, candidate ranking market-free, final popularity only in diagnostics. Earlier year cross-fit base used for calibrators; current-compatible archive separate sensitivity. No actual purchases, no UI/main/core changes. See PROTOCOL and RESULTS. Outcome audit appended without modifying models/gates.
