# TICKET01 reproduction
Python 3.12 / pandas numpy scipy sklearn. Same private frozen source as FUSION01 and ROLE01. Code imports existing sibling models. Does not fit or modify any model.
```
OPENBLAS_NUM_THREADS=1 python ticket01.py --db PRIVATE.sqlite --master PRIVATE_MASTER.zip --ability PRIVATE_ABILITY.zip --history PRIVATE_umadete.csv --laps PRIVATE_laps.csv --umade PRIVATE_umade.csv --archive PRIVATE_ARCHIVE.zip --results PRIVATE_2016_2025.csv PRIVATE_2026.csv --payouts PRIVATE_2016_2025.txt PRIVATE_2026.txt --model ../research_20261227_role01/frozen_model.json --output results.json
python test_ticket01.py
```
Long and recent are overlapping research panels, same per-race virtual budget across all eight types. Result JSON is aggregate only (not per-race or raw data). Strict full payout keys against exact finish, exclude any abnormal or refund race in common. See PROTOCOL and RESULTS for fixed choices, limits and interpretation. No production app edits, no live prices, no automatic purchase. 
