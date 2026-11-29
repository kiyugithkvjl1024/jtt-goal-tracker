# TC-AGT-34 （β）他の利用者への配布はオプトインで、停止通知は既定オフ

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-34（全部） |
| 自動テストに移した部分 | なし（β の配布用の一括インストーラと、他の利用者に見立てた環境が対象） |
| 要件ID | REQ-2-04 |
| 段階 | β・S17 の中（β 配布用のインストーラを作り、下の「インストーラの操作」を書き足し、β の版の TC-AGT-00b・00d が合格した後） |
| 証拠 | `evidence/<実施日>/TC-AGT-34/` |
| 外部への書き込み | 計測の前半（環境 A・B の手順2・4）で、テスト用チケット T への本人の worklog 各1件と、それに伴う TimeTracker AX の記録（README §6 の「書き込んでよい範囲」） |

「入れない」「入れる」の両方の経路で、JTT の計測を実際に止め、worklog・TimeTracker AX・停止通知ファイルの前後差分と、`goalLinkStopEvents` の真偽値を記録する（Codex 指摘 M-04）。認証情報を写さないことは、別の環境 C で合成値を使って調べる。

## 前提

- β の配布用の一括インストーラ（JTT の変更を本線に入れた後のもの）。
- **インストーラの操作（S17 で確定して、この欄に書き足す。Codex 指摘 M-07）**：TC-AGT-23 の前提と同じ3つ（起動のしかた・終わりの判定・証拠の取り方）に加え、「新ツールを入れる／入れない」の選び方（引数か UI Automation のチェックボックスの名前）を書く。書かれていなければ「実施不可」とする。
- 検証用の環境3つ（本人の環境とは別。Windows Sandbox か検証用の VM。README §3.8）：
  - 環境 A・B：本線版の JTT だけが入り、Jira の接続設定は、テスト用チケット T に記録できるテスト用のもの（本人が JTT の画面で設定する。エージェントは見ない）。TimeTracker AX は、本人がその環境のテスト用ブラウザのプロファイルでログインしておく。
  - 環境 C：本線版の JTT だけが入り、Jira の接続設定は合成値（README §3.8。つながらない値）。
- エージェントは各環境の中で PowerShell を実行できる（Windows Sandbox の `.wsb` の LogonCommand か、VM のリモートの PowerShell）。`agent-tests\tools\` を各環境に写してある。

## 手順

「前後の記録」は TC-AGT-06 と同じ（worklog・TimeTracker AX・停止通知ファイル）。`goalLinkStopEvents` は `node tools\jtt-setting-flag.mjs <JTT の設定ファイル> goalLinkStopEvents --out <file>` で取る（真偽値だけが出る）。

1. 環境 A でインストーラを起動し、新ツールを入れるかどうかの選択の画面・選択肢・既定の値を記録する（`01-options.json`、スクリーンショット `01-installer.png`）。
2. 環境 A で「入れない」を選んでインストールを終える。インストール済みのアプリの一覧（`02-installed.json`）、`02-flag.json`。前後の記録（名前 `02`）の before を取り、JTT で T の計測の開始と、30 秒後の停止をし、after を取る。JTT の `dialogs`。
3. 環境 B でインストーラを実行し、「入れる」を選んでインストールする。インストール済みのアプリの一覧（`03-installed.json`）、`03-flag.json`。
4. 環境 B で前後の記録（名前 `04`）の before を取り、JTT で T の計測の開始と、30 秒後の停止をし、after を取る。JTT の `dialogs`。
5. 環境 C で合成値を作って JTT に設定し（README §3.8）、インストール前のファイルの一覧を取る。インストーラで「入れる」を選んでインストールし、新ツールを1回起動して朝の画面を開いて終了する。インストール後の一覧との差を `05-new-files.json`（`{ "files": [ { "path": "…" } ] }` の形）にまとめ、`node tools\canary.mjs selftest $AGT\canary.json $AGT\canary-selftest --out 05-selftest.json`（陽性対照。README §3.8）、続けて `node tools\canary.mjs scan $AGT\canary.json --list 05-new-files.json --out 05-canary.json`（JTT 自身の設定ファイルは一覧から外し、外したパスを `notes` に書く。一覧のファイルが1つでも見つからない・読めなければ `ok: false`。修正2周目 M-04）。新ツールの config.json のキーの名前だけを `05-config-keys.json` に書く。

## 合否基準

「1件増える」は、その手順の before と after の件数の差がちょうど1。

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 利用者が選べ、既定で入らない | `01-options.json` | 新ツールを入れるかの選択肢があり、既定の値が「入れない」（チェックなし） |
| 2 | 入れないとき新ツールが入らない | `02-installed.json` | 新ツールがない |
| 3 | 入れないとき JTT が従来どおり | `02-worklog-*.json`、`02-ttax-*.json`、JTT の `dialogs` | worklog と TimeTracker AX の記録が1件ずつ増え、`dialogs` が0件 |
| 4 | 入れないとき停止通知を書かない | `02-flag.json`、`02-stop-diff.json` | フラグが `absent` か `false`。計測を止めた後も停止通知ファイルがないか、行が増えていない |
| 5 | 入れるとき新ツールが入る | `03-installed.json` | 新ツールがある |
| 6 | 入れても停止通知は既定でオフ | `03-flag.json`、`04-stop-diff.json` | フラグが `absent` か `false`（`true` でない）。計測を止めた後も停止通知ファイルがないか、行が増えていない |
| 7 | 入れても JTT が従来どおり | `04-worklog-*.json`、`04-ttax-*.json`、JTT の `dialogs` | worklog と TimeTracker AX の記録が1件ずつ増え、`dialogs` が0件 |
| 8 | 認証情報を写さない | `05-new-files.json`、`05-selftest.json`、`05-canary.json`、`05-config-keys.json` | `05-selftest.json` が `ok: true`。`05-canary.json` が `ok: true`（`missing`・`unreadable` が0件）で、`scannedFiles` が一覧の件数と同じ（1以上）、合成値の `hits` が0件。config のキーに Jira の URL・トークン・認証に当たるもの（`url`・`baseUrl`・`token`・`auth`・`password`・`credential` を含む名前）がない。増えたファイルの名前に `token`・`credential`・`secret`・`auth` を含むものがない |

## 証拠

上の JSON・画像、`hashes.json`（`canary.json` の SHA-256）、`result.json`。`canary.json` は証拠に入れない。

## 後片付け

検証用の環境はすべて破棄する（Windows Sandbox なら閉じる）。本人の環境には何も入れない。テスト用チケット T の worklog と TimeTracker AX の記録は消さない（README §6）。`notes` に増やした件数と各件の開始時刻・秒数を書く。
