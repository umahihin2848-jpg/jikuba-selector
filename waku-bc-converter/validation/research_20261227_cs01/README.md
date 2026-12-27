# CS01 reproducibility
Python 3, numpy, pandas, scipy, scikit-learn; sibling research_20261227_td01/td01.py, research_20261227/track_context.py and research_20261227_db02/db02.py. Original data are private.
```
OPENBLAS_NUM_THREADS=1 python cs01.py --db /path/to/graded_event_db.sqlite --master /path/to/grade-master.zip --ability /path/to/AbilityC-archive.zip --history /path/to/umadete.csv --laps /path/to/lap2016_2026.csv --umade /path/to/umade.csv --results /path/to/historical-results.csv /path/to/2026-results.csv --output results.json
python test_cs01.py
```
All variants use identical eligible historical records. Time target is a defined proxy; current target outcome never used in features. Historical research not a prospective forecast. See preregistration and results.
