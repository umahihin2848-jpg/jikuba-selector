# Phase 38-B｜iPhone実機検証（LAN版）

本番公開は行わない。Vercelの利用可能チームが見つからないため、MacとiPhoneを同じ信頼できる自宅Wi-Fiに接続し、独立したHTTP originでPR #44の確定版を確認する。LAN版はHTTPSではなく、HTTPS限定機能・本番配信条件の代替ではない。外部公開、ポート転送、公共Wi-Fiでの起動はしない。

## Macでの起動
ターミナルで以下を実行（GitとPython 3.10以上が必要）。既存作業フォルダを変更しないよう新規クローンを用意する。

```sh
git clone --single-branch --branch research/hidb-phase38b-device-test https://github.com/umahihin2848-jpg/jikuba-selector.git hidb-phase38b-test
cd hidb-phase38b-test
python3 waku-bc-converter/tests/hidb-device-preview.py --lan
```

表示された TEST ONLY の http://...:8765/ をiPhoneのSafariで開く。Macのターミナルは起動中のままにする。接続できない場合は同一Wi-Fi、Macのファイアウォール、Wi-Fiの端末間通信制限を確認する。終了はCtrl+C。同じIP/ポートで再開しないと別の保存領域になる。IPの変化は永続化失敗と混同しない。

起動スクリプトはPR #44のSHA 5c3d6bd572f8df14bcbd4795941d8f8755c4ee70 をgit archiveで一時展開する。作業中のTARGETファイル、.git、未追跡ファイルは配信しない。配信物は公開リポジトリのコミット済みファイルに限る。正式な研究記録を試験領域に入れない。

## 実機で先に確認する項目
1. アプリの読み込み、画面幅、入力欄、HIDB研究記録の展開。
2. 保存状況を確認し、初回の空のDBを表示。Safariを終了・再開し同じURLを確認。
3. 実出馬表CSV（利用権限のあるもの）で分析。既存本番との全頭順位比較は同じデータ、オッズ、設定で行う。
4. 保存・復元試験は合成データと隔離環境で行い、正式研究DBに取り込まない。2027年の実レース事前保存は現時点で実施できない。
5. 個体カルテVer.4を読み込む場合は端末上でファイルを選択する。本番公開や研究DB更新はしない。

## 自動試験
このブランチのmain向けPRだけで動くGitHub Actionsを追加。Chromium/WebKitそれぞれに既存38項目と実IndexedDBの隔離試験10項目を実施する構成。実行結果を確認するまで合格扱いにしない。WebKitはiPhone Safari実機の代替ではない。

## 注意
このLAN起動は本番とは異なるoriginを使うが、HTTPでの試験である。HTTPSの本番相当確認、Safari実機、実CSV、カルテ性能、TARGET/SQLite連携、容量不足、来歴管理は別途確認する。mainへのマージと本番反映は保留。
