# ASC01 reproducibility
Python 3, numpy, pandas, scipy, scikit-learn. No private horse-level data included. 
```
python asc01.py --db /path/to/graded_event_db.sqlite --archive /path/to/previous-axis-trio-backtest.zip --master /path/to/grade-master.zip --umade /path/to/umade.csv --output results.json
python test_asc01.py
```
Read PROTOCOL.md and RESULTS.md. Old archived Ability/M3 proxy and exact fixed axis list; no current actual race data as forecast inputs, no market feature in PL. A prior final-market proxy determined the fixed gate. Historical exploratory archival evaluation; no production code. Conditional probability matched-marginal null fit verifies equal top2/top3 marginal probabilities separately, not equal across ticket types. 
