# HIDB Phase 42 / local profile integration

- Open the development app and select the market residual JSON produced by Database Manager v0.6 (schema hidb-market-residual-v1). Do not select the ZIP or SQLite database. Read-only reference, not model input. File remains in memory for the current session; select again on reload. No private racing data committed.
- Confirm current race and roster/odds. For an available verified snapshot, select horse, check the 10 digit blood registration ID in TARGET and enter it. Same-name horses are not auto-selected.
- Strictly prior dates only; displays up to 20 history rows, observed win/top3 frequency, mean market rank residual, and condition-vs-other shrinkage (both samples >=5, harmonic effective n, shrink 5).
- Missing or C/hold graded snapshot may prevent display; independent C snapshot can display when confirmed. No estimate of future odds, ability or return.
- Import limits 50 MiB, 60,000 horses, 400,000 rows; variable date and counts validated. These are conservative engineering limits, not capacity measurements on an iPhone.
- Ver.4 research data remain a separate reader. The Phase38 graded forward/backup bridges and old profile reader are copied unchanged; their old annual and snapshot restrictions remain. No model/production budget changes.
- Local actual source was inspected with Python: 9,428 horses, 70,095 starts, 5,941 races, 60,753 non-null residuals through 2026-11-22. One shared horse name. JS synthetic tests 19, Phase40 44, Phase41 18, old backup 24+14. For the actual JSON use HIDB42_REAL_PROFILE=/path/to/file node waku-bc-converter/tests/hidb-phase42-profile.test.cjs.
- No full browser/mobile confirmation yet. #48 Phase40 failed panel visibility; CSS specificity strengthened and diagnostic added, not claimed resolved. New file validation checks schema/consistency, not provenance or residual recalculation. No restore for non-graded records. Do not merge until full E2E and real device review.
