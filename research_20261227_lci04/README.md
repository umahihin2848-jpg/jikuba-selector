# LCI04 reproducibility — same-run progress × closing residual
Python 3.12 numpy/pandas/scipy/scikit-learn. Reuse sibling LCI03, POS01, TRIO01, ASC01, DB02, TD01 and track_context modules. Private source files not included.
```
OPENBLAS_NUM_THREADS=1 python lci04.py --db PRIVATE_DB.sqlite --master PRIVATE_MASTER.zip --ability PRIVATE_ABILITY_C_P3_81.zip --history PRIVATE_umadete.csv --laps PRIVATE_lap2016_2026.csv --umade PRIVATE_umade.csv --archive PRIVATE_OLD_AXIS_TRIO.zip --results PRIVATE_2016_2025_result.csv PRIVATE_2026_result.csv --output results.json
python test_lci04.py
```
See PROTOCOL and RESULTS. Stage1 ordinary LCI MAE exactly matches prior LCI03 A. On stage2 same 307 complete overlap races but POS01 C model and PL re-trained on the overlap, not comparison with prior 344-race panel. Frozen historical A/M inputs and prior-date summaries only, no target actual pace/progress/closing/pop/odds as predictors. Fixed axis is archived final-market-proxy chosen axis, not operational. Position rank and closing may partly overlap in timeline, no actual individual segment velocity or physiological claims. No prospective proof; no app integration or purchases.
