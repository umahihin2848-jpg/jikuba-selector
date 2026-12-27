# LCI03 reproducibility
Python 3, numpy/pandas/scipy/scikit-learn; reuse sibling research_20261227_td01/td01.py, research_20261227/track_context.py and research_20261227_db02/db02.py. Private original input data not included.
```
OPENBLAS_NUM_THREADS=1 python lci03.py --db /path/to/graded_event_db.sqlite --master /path/to/grade-master.zip --ability /path/to/AbilityC-archive.zip --history /path/to/umadete.csv --laps /path/to/lap2016_2026.csv --umade /path/to/umade.csv --results /path/to/historical-results.csv /path/to/2026-results.csv --output results.json
python test_lci03.py
```
See PROTOCOL.md and RESULTS.md. Same complete grade fields for all variants. First turf-only scope inherited from LCI02 corrected transparently to prespecified turf/dirt scope. Historical grade data end 2026-10-04. Matched comparisons are associations, not physical ground resistance, an independently measured physiological conversion rate, or individual section laps. No production implementation or paid inputs.
