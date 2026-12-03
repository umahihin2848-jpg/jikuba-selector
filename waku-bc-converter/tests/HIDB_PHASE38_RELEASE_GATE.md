# HIDB Phase 38 本番公開ゲート

## 状態
2026-11-30：PR #43時点をmainと比較。追加4ファイル＋v3.htmlの研究JS読込2行のみ。既存モデル変更なし。既存14＋復元24の38項目再合格。カルテJS構文合格。実ブラウザ試験は未実行（この環境のloopback URLは管理制限で拒否）。公開保留。

## 自動試験（PCの隔離環境）
Phase 38のブランチを取得したローカル作業コピーで実施。テスト用の一時ブラウザプロファイル、ランダムなloopbackポート、合成2027年記録を使用。本番URL・本番DBでは実施しない。

```sh
node waku-bc-converter/tests/hidb-forward-bridge-v1.test.cjs
node waku-bc-converter/tests/hidb-backup-v1.test.cjs
npm install --no-save --package-lock=false playwright
npx playwright install chromium webkit
node waku-bc-converter/tests/hidb-browser-release-v1.cjs chromium
node waku-bc-converter/tests/hidb-browser-release-v1.cjs webkit
```

Node 20以上、Playwrightのブラウザ起動に必要なOS依存環境を用意。Chromium/WebKit各10項目を予定。WebKitはiOS Safari実機の代用にはならない。ブラウザ試験は研究記録UIと実IndexedDBの隔離試験であり、全ページE2Eではない。合成記録を研究DBへ取り込まない。

## 実アプリ試験（未実施）
本番とは異なるHTTPS originに、mainとPhase 38の検証ページをそれぞれ配置する。GitHub PagesのパスだけではIndexedDBを分離できない。既存記録がある本番originでは破壊的試験を行わない。実CSV・個体参照JSONは権限のある端末でのみ用意する。

| ID | 操作 | 合格基準 |
|---|---|---|
| E01 | 同一TARGET出馬表CSV・オッズ・設定でmainと候補版を分析 | 全馬Ability C、M3/M4、Axis8、展開が一致 |
| E02 | S/A/B成立レースでカルテを開き登録番号照合 | 正しい個体の対象日前履歴のみ。別IDは拒否 |
| E03 | C見送りに切替 | カルテ非表示、研究保存は可能 |
| E04 | カルテ読込時・閲覧後にモデル出力を比較 | E01の結果不変 |
| E05 | 当日発走前の研究保存 | 全頭・日時・レースIDがJSONと一致。テストoriginのみ |
| E06 | 条件変更・発走後・重複保存 | すべて拒否または確認リセット |
| E07 | Safariのタブを閉じ、アプリ終了後に再開 | 保存件数・内容一致 |
| E08 | ファイルAppにJSON書出し、ファイルを開いて確認 | 予測が全件含まれる |
| E09 | 別の隔離端末/プロファイルへ復元 | 内容一致。重複0追加、競合全拒否 |
| E10 | 正常な別タブ競合・容量不足を隔離環境で試験 | 不完全な書込なし、既存記録不変 |
| E11 | 390px幅および実機の縦向き画面 | 横はみ出しなし、操作・表示に支障なし |
| E12 | 14.5MB個体データを実機で読込 | 読込時間・検索時間を記録、異常終了なし |
| E13 | TARGET確定成績・SQLite照合 | 研究テスト用DBの件数・全頭ID・着順一致 |
| E14 | 117R台帳との連携 | 予測済・見送り・未分析を混同しない |
| E15 | 既存予想記録・予算上限確認 | 既存記録不変、4,000円上限維持 |

E05は正式な研究記録を捏造しない。将来日付の試験用時刻・合成記録は隔離テストとしてのみ扱い、2027年の正式研究に入れない。現時点では実レースの前向き試験は2027年以降に実施。

## 公開条件
自動試験とE01〜E15の証跡、端末/OS/ブラウザ版、コミットSHA、入力データの識別子、失敗・再試験結果を記録する。時刻は端末自己申告であり外部証明ではない。復元元の改変防止・永続的な来歴記録は未実装。mainマージは実機試験完了・利用者判断まで保留。PR #41〜43は履歴として保持し、Phase 38の統合Draft PRを確認対象にする。
