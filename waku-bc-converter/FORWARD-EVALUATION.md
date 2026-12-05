# 発走前記録の比較検証 v1
## 実行
Node.js 22: node waku-bc-converter/forward-evaluation-v1.cjs predictions.json verified-results.json
predictions.json は既存のHIDB発走前記録の書き出し。重賞（hidb-forward-v1）と重賞外（hidb-nongraded-forward-v1）は別々に実行する。旧Axis8台帳は対象外。
verified-results.json は配列。各行は race_id（16桁文字列）、verified:true、source（照合した公式結果の出典）、no_dead_heat:true、no_scratches:true、roster（全頭の no 数値/name 文字列）、top3（確定1〜3着馬番の数値配列）。取消や同着、未確認の結果は投入せず別記録にする。出典の確認は入力者の責任。本プログラムは公式サイトや時刻を外部照合しない。
## 評価
- 全頭：Ability順位（重賞C、重賞外v1）、M3順位、単勝由来PL市場3着内推定のレース内AUCを同じレースで比較。各レース等重み。市場との差も表示。
- 軸：Axis8較正3着内確率と同一馬の市場PL推定をBrier/Log Lossで比較。
- 候補・見送り・全記録を別集計。結果未結合のIDを明示し、重複ID、名簿不一致、発走後記録を拒否。
## 限界
既存HIDB記録は全頭順位、スコア、単勝を保存するが、独立M3較正3着内確率、較正に使うhist_n、HIDB条件別実績、枠連支持を全頭の発走前固定データとして保存していない。これらを後から現行DBで補完しない。次段階では別バージョンの検証専用スナップショットを設計し、既存台帳と本番予測を維持する。
AUCは順位識別力であり、確率較正や回収率の優位性を示さない。記録漏れ、オッズ時点、母集団選択、少数標本に注意。現段階は記述統計のみ。信頼区間や新モデル訓練は別工程。2027年の登録全レースの記録率も別途評価する。
