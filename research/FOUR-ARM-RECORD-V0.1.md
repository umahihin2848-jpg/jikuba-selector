# 4方式発走前記録の暫定契約 v0.1 — 2026-12-11
状態：研究用プロトタイプ、採用・正式事前登録・評価は禁止。本番モデル・予算・台帳を変更しない。元の28項目プロンプト全文は再検索しても未回収（要約と項目16の全頭確率のみ確認）。AIモデル・原文・情報締切の正式固定は未実施。
## 実行
node research/four-arm-record-v0.1.cjs draft.json
node tests/four-arm-record-v0.1.test.cjs
既存PR #57のF.evaluateとF.market、既存Axis8凍結コア、年間登録表を再利用。予測記録のみ読み取り、結果を結合しない。
## 記録
- envelope: version=four-arm-forward-draft-v0.1, mode=draft_only, records（最大117件）。1レース1記録。重賞の正式登録対象のみ。非重賞・拡張研究は未対応。
- race: race_id, date, venue, name, grade, surface, distance, field_size, scheduled_at（JST）。
- common: snapshot_id（任意識別子）、cutoff（UTC、暫定T-15）、odds_at（UTC、当日かつ締切以前）、odds_source, schedule_source, attested, horses（no,name,odds、馬番順）。締切より古いオッズも現試作では可、許容取得時差は正式固定前の課題。
- Aは保存済み共通単勝から既存PL計算。1人気同オッズなら軸未定。Bの参考軸がなければ同一軸p3はnull。
- B: status=valid の場合 snapshot_id, completed_at, input_attested, hidb（既存HIDB書き出し記録そのもの）。レース・全頭オッズ・時刻を照合して既存F.evaluateで結果なしの再照合。C判定も保存記録として区別。validは構造妥当であって選出ではない。hold/missing/outは理由のみ。
- C: status=valid（暫定構造妥当）の場合 snapshot_id, completed_at, model, prompt_id, prompt_status=prototype_unfrozen, raw_response, independent_attested, input_attested, sources（source,available_at,collected_at）、horses（共通名簿・オッズ）、probabilities（no,name,p1,p2,p3）、axis（整数またはnull）。0〜1、各馬で単調、全頭合計1/2/3に1e-5許容。根拠時刻は共通締切以前。原文・抽出の同一性、AI独立性、公式ソースは自己申告。正式採用不可。
- D: status=hold, reasonのみ。確率入力を拒否。既存定性記録との照合や凍結済み学習モデルの適用は未実装。Phase4/5を再利用する方針維持。
- 結果フィールド混入・重複・範囲不正・時刻不整合・名簿/オッズ不一致・不正確率等は拒否。自由文の未来情報・偽造を自動検出できない。snapshot_idはハッシュや時刻証明ではない。欠損はnull/HOLD、補完なし。
- 出力全件 eligible_for_scoring=false。正式版では原文、モデル、資料固定とハッシュ・出力契約、評価期間、正式時点規則を決める。データ入手と保存UI、信頼区間、集計は未実装。
## 今回の検証
既存研究コードを再取得し、JS実行環境で37アサーション全合格。現行mainのHIDB capture試験14項目合格。既存の早い時刻の合成候補・C見送り記録は暫定T-15より前のため2/2拒否。試験ハーネスのcapture時刻だけを06:30Z（15:30JST、15:40予定発走）へ変更して同じ現行capture関数で新規生成した2件は2/2受理。実記録の改変・実レース試験ではない。既存研究CIに試験追加、CI結果と実ブラウザ/iPhoneは未確認。mainへのマージなし。
