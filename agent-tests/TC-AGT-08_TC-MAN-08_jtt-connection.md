# TC-AGT-08 JTT の認証・接続設定の読み取り参照

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-08（全部。手順5 の認証情報の検索は、合成値に置き換えて隔離環境で行う） |
| 自動テストに移した部分 | なし（実際の JTT の設定ファイルと Jira が対象。読み取りの呼び方・書かないことは既存の TC-CON-01・02、TC-JIRA-02、TC-CFG-03） |
| 要件ID | REQ-F3-05, REQ-F6-02, REQ-2-02, REQ-5.4-11, REQ-7-07 |
| 段階 | α・S15 の後 |
| 証拠 | `evidence/<実施日>/TC-AGT-08/` |

## 前提

- JTT（feature ブランチ版）で Jira の接続設定が済んでいる（テスト用プロファイル。README §3.2 の手順0）。JTT の設定ファイルのパス（S0a の照合記録）。
- README §3.2 の標準の前提。前日の daily md あり。
- 元の手順5 の「認証情報の先頭数文字での検索」は、本人の認証情報を使わず、隔離環境（README §3.8）に置いた合成の識別値で行う（Codex 指摘 M-09）。本人の認証情報・その一部を、ファイルにもエージェントにも渡さない。
- 隔離環境に、feature ブランチ版の JTT と新ツール（ソースからの起動）を入れておく（TC-AGT-00d の (2) で作れることを確かめた環境）。

## 手順

1. JTT の設定ファイルの SHA-256 を取る（`01-hash.json`。パスとハッシュ値だけ）。
2. JTT を終了した状態（`Get-Process` で JTT のプロセスがないことを確かめる）で、新ツールを起動し、朝の画面と夕の画面を開く。それぞれスクリーンショット `02-morning.png`・`02-evening.png`、`rec().windows` と画面の文字を残す。
3. JTT の設定ファイルの SHA-256 をもう一度取る（`03-hash.json`）。
4. JTT を起動し、JTT の画面で Jira の接続先（URL）を、つながらない値（`https://invalid.example.invalid`）に変えて保存し、JTT を終了する。新ツールで朝の画面を開き直す（`04-morning-broken.png`、画面の文字）。JTT を起動して接続先を元の値に JTT の画面で戻し、終了する。新ツールで朝の画面を開き直す（`04-morning-restored.png`）。
5. **隔離環境で**（README §3.8）：`node tools\canary.mjs new $AGT\canary.json` で合成値を作り、隔離環境の JTT の画面で、接続先を `https://<urlPart>.example.invalid`、トークンを合成値 `token` にして保存する（つながらない値。外には何も送られない）。JTT を終了し、新ツールを標準の前提（隔離環境の中の `$GT`）で起動して、朝の画面と夕の画面を開き、夕を記録してから終了する（接続設定を読む経路を一通り通す）。先に `node tools\canary.mjs selftest $AGT\canary.json $AGT\canary-selftest --out 05-selftest.json`（陽性対照。README §3.8）を流し、続けて `node tools\canary.mjs scan $AGT\canary.json <新ツールの userData> <$GT\data> <%TEMP%> --out 05-search.json` で、合成値が §3.8 の探せる形のどれでも写っていないかを調べる（JTT の設定ファイルは対象に入れない。指定したフォルダが1つでも見つからなければ `ok: false`）。`canary.json` の SHA-256 を `hashes.json` に書く。隔離環境を破棄する。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | JTT が起動していなくても取得できる | `02-morning.png` の文字 | ③に Jira の進行中チケットのキーが1件以上ある。「Jira から取得できなかったため」を含まない |
| 2 | 認証情報の入力を求めない | `rec-gt.json` の `windows`・`dialogs`、手順2 の画面の文字 | 認証・ログイン・トークンの入力欄を持つ画面・ダイアログがない |
| 3 | 設定ファイルを書き換えない | `01-hash.json` と `03-hash.json` | 同じハッシュ値 |
| 4 | JTT 側の変更がそのまま効く | `04-morning-broken.png` の文字 | 「Jira から取得できなかったため、手元の記録だけで表示しています」がある |
| 5 | 元に戻すと取得できる | `04-morning-restored.png` の文字 | ③に Jira のチケットがあり、上の文言がない |
| 6 | 新ツール側に認証情報を写さない | `05-selftest.json`、`05-search.json` | `05-selftest.json` が `ok: true`（陽性対照がすべて見つかり、陰性対照が0件）。`05-search.json` が `ok: true`（対象の見つからない・読めないものが0件）で、`scannedFiles` が1以上、`hits` が0件（README §3.8 の探せる形のどれでも見つからない。修正2周目 M-04） |

## 証拠

`01-hash.json`、`03-hash.json`、画像、`05-search.json`、`hashes.json`、`rec-gt.json`、`result.json`。`canary.json` は証拠に入れない（README §3.8）。

## 後片付け

接続先が元の値に戻っていること（手順4 の #5）を確かめ、隔離環境が破棄されたことを確かめて、README §6 の後片付けをする。
