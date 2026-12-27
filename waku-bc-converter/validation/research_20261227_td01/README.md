# TD01 reproduction
Python 3, numpy, pandas, scipy, scikit-learn; sibling research_20261227/track_context.py and research_20261227_db02/db02.py. Private source files not included.
```
OPENBLAS_NUM_THREADS=1 python td01.py --db /path/to/graded_event_db.sqlite --master /path/to/grade-master.zip --ability /path/to/AbilityC-archive.zip --history /path/to/umadete.csv --laps /path/to/lap2016_2026.csv --umade /path/to/umade.csv --results /path/to/historical-results.csv /path/to/2026-results.csv --output results.json
python test_td01.py
```
Exact source audit, no future date or same/later target race inputs. Historical retrospective outcomes only, condition-affinity proxy, no proprietary Mahmoud data. See PROTOCOL.md and RESULTS.md. No production changes. 
