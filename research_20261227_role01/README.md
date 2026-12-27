# ROLE01 separate axis / hole candidate shadow
Research only. Not installed in production. Existing model/Q probabilities and external actual app axis are not modified. See PROTOCOL.md for the preregistered comparison. `development.json` gives only 2024 OOT development (2023 fit); 2025–26 not scored by ROLE01. The role head is trained among actual top3 with final popularity >=6 as target; its output times Q's conditional show marginal is a **ranking proxy**, not a calibrated joint probability, price expectation or fair odds. The role selects at most one additional horse, always total 4 and 6 formations. XA is whole Ability-drop diagnostic and A3 controls one-slot use of X_A.
 
## Prospective input
Use the exact FORWARD01 input contract and synthetic example, with schema changed to `role01-input-v1`, one extra `lci_A` numeric pre-start ordinary LCI prediction (relative seconds) per horse, and extra origin `lci_model_sha256` / `lci_parity_audit_sha256` (latter can be null for diagnostic). These are references to independent manifests and parity audit, not self-verifying evidence. Must produce exact LCI03 ordinary predictor from pre-start histories, not actual closing seconds, v24 energy or post-race outcome; current live LCI producer not connected. Same P3-81 / Ability C / POS01 history calculations, complete roster, genuine app pre-start axis >=50%, 12–18 runners, G1–G3, turf/dirt 1200–2500m. No final-popularity or odds field in input; final popularity allowed only in normal full settlement result. Independent timing, exact source export and current app parity require external audit. Preserve every calendar race + missing/excluded reason. Never reconstruct historical predictions as genuine pre-start records.
```
python role01.py forecast --input PRIVATE_input.json --model frozen_model.json --output PRIVATE/<race-id>.snapshot.json
python role01.py settle --snapshot PRIVATE/<race-id>.snapshot.json --result PRIVATE_result.json --model frozen_model.json --output PRIVATE/<race-id>.settled.json
python role01.py summarize --output PRIVATE/aggregate.json PRIVATE/*.settled.json
```
The forecast uses actual clock, exclusive create, replay verification, identity and finish/popularity check. Local clock/hash not an independent proof; summaries have certified_prospective_races=0/production_gate=false by design. Do not automatically approve or purchase. Evaluate end of 2027 when floor and external audit met against fixed Q/A3. FORWARD01, FUSION01, and app production untouched.
 
## Freeze reproduction
Use Python 3.12/numpy/pandas/scipy/sklearn and same private sources/arguments as FUSION01 (additional `--model new_frozen_model.json` and `--output new_development.json`):
```
OPENBLAS_NUM_THREADS=1 python role01.py freeze --db PRIVATE_DB.sqlite --master PRIVATE_MASTER.zip --ability PRIVATE_ABILITY_C_P3_81.zip --history PRIVATE_umadete.csv --laps PRIVATE_lap2016_2026.csv --umade PRIVATE_umade.csv --archive PRIVATE_OLD_AXIS_TRIO.zip --results PRIVATE_2016_2025_result.csv PRIVATE_2026_result.csv --model new_frozen_model.json --output new_development.json
python test_role01.py
```
FUSION01 preparation joins the full strict archival source and computes existing ordinary LCI before filtering; only 2023–24 are passed to ROLE01 fitting/scoring. Neither private inputs nor actual horse-specific predictions are committed. The saved model contains coefficient/scaler summaries and source hashes only.
