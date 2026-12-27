# Reproducing the independent LCI02 study
Python 3, pandas, numpy, scipy, scikit-learn; sibling research_20261227_db02/db02.py. Inputs remain private and are not distributed here.
```
python lci02.py --target /path/to/umade.csv --lap /path/to/lap2016_2026.csv --db /path/to/graded_event_db.sqlite --master /path/to/grade-master.zip --ability /path/to/AbilityC-archive.zip --output results.json
python test_lci02.py
```
Subjects: complete historical high-class turf races, outcome-only evaluation on full graded fields. Stage 2 uses the exact existing DB02 archival Ability/M3 join restricted to same complete LCI coverage. Read PROTOCOL and RESULTS for scope and interpretation. Initial sparse history source was replaced for coverage failure before viewing model metrics. The data cut is 2026-10-04, not the full 2026 year. No production module, coefficients, or UI modified. Slope and adjustment are exploratory associations, not individual segment times or physiological conversions.
