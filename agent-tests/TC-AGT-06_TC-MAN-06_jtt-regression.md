# TC-AGT-06 JTT の計測の回帰確認と停止通知

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-06（全部） |
| 自動テストに移した部分 | なし（JTT の実際の計測・worklog・TimeTracker AX の記録が対象。新ツール側の読み取りは既存の TC-STP-01〜05・TC-STA-02） |
| 要件ID | REQ-F3-01, REQ-F3-03, REQ-6.2-09, REQ-7-04, REQ-7-05 |
| 段階 | α・S3（JTT の feature ブランチ）の後。先に TC-AGT-00a（README §3.7）が合格していること |
| 証拠 | `evidence/<実施日>/TC-AGT-06/` |
| 外部への書き込み | テスト用チケット T への本人の worklog 4件と、それに伴う TimeTracker AX の記録 4件（README §6 の「書き込んでよい範囲」） |

## 前提

- 直前の TC-AGT-00a の (7)（00a の (6) で有効にした `goalLinkStopEvents` と、(6) で増えた停止通知の行を元に戻した照合。`00a-restore.json`）が合格していること（修正3周目 N3-1。00a の (6) のままでは #1 の「未設定か無効」の前提が崩れる）。そのうえで、この手順書の始めに README §3.2 の 4b をやり直す（`jtt-backup.json` はこの手順書の evidence に新しく作る）。
- README §3.2 の手順0（テスト用プロファイル）と 4b（JTT 側の退避。設定ファイルの同じフォルダの中の控えを含む）。JTT の本線版のソース（`$JTT_MAIN`）と feature ブランチ版のソース（`$JTT_FEATURE`。`JTT_FEATURE_DIR` も同じ）。どちらも `npm install` 済み。
- テスト用チケット T（本人が担当）の Jira の URL。
- TimeTracker AX は、本人が事前にテスト用のブラウザのプロファイルでログインしている（README §3.4 の共通の手順）。
- 新ツールは起動しない（JTT 単体の確認）。
- 本線版での比較用の結果：手順0 でエージェントが取る。

## 手順

**前後の記録の取り方**（各計測の前と後に、同じ名前で `-before`・`-after` を付けて取る。Codex 指摘 M-11）：
- worklog：`node tools\jira-worklogs.mjs T --out <名前>-worklog-<before|after>.json`
- TimeTracker AX：`node tools\ttax-records.mjs T --evidence $EV --name <名前>-ttax-<before|after>`
- 停止通知ファイル：`node tools\stop-lines.mjs snap <停止通知ファイル> <名前>-stop-<before|after>.json`、続けて `diff` で `<名前>-stop-diff.json`

0. **本線版の結果を取る**：前後の記録（名前 `00`）の before を取る。`$JTT_MAIN` を記録フックつきで起動する。T の URL を `Set-Clipboard` で入れ、開始ポップアップのスクリーンショット `00-main-popup.png` を取り、開始する。60 秒後に停止し、JTT の画面 `00-main-after.png` を残す。JTT を終了して、前後の記録の after を取る。
1. `$JTT_FEATURE` を起動する。`goalLinkStopEvents` は設定しない（既定）。`node tools\jtt-setting-flag.mjs <JTT の設定ファイル> goalLinkStopEvents --out 01-flag.json`。前後の記録（名前 `01`）の before を取ってから、手順0 と同じ操作（URL のコピー → 開始ポップアップ `01-popup.png` → 60 秒計測 → 停止）をし、JTT の画面 `01-after.png` を残して after を取る。
2. JTT の画面で `goalLinkStopEvents` を有効にし、`02-flag.json` を取る。前後の記録（名前 `02`）の before を取り、計測を 30 秒して停止し、after を取る。JTT の `rec().fileWrites` のうち停止通知ファイルへの書き込みの記録を `02-write-attempt.json` に書く。
3. 停止通知ファイルを読み取り専用にする（`Set-ItemProperty -Name IsReadOnly -Value $true`）。前後の記録（名前 `03`）の before を取る（`03-stop-before.json` の `readOnly` が true）。計測を 30 秒して停止する（停止の時刻 `t3`）。JTT の `rec().dialogs`、JTT の画面 `03-after.png` を残し、after を取る。**JTT の `rec().fileWrites` のうち停止通知ファイルへの書き込みの記録（ファイル名・`ok`・`code`・時刻）を `03-write-attempt.json` に書く**（修正2周目 M-11。手順2 の同じ記録を `02-write-attempt.json` に書いておき、書き込みの記録が取れることの対照にする）。JTT の log（S0a の照合記録の場所。あれば）の、この停止の時刻の行のうち停止通知の書き込みの失敗の行の有無を `03-write-failed.json` に書く（行の本文は書かず、有無と時刻だけ）。

## 合否基準

「1件増える」は、その手順の before と after の件数の差がちょうど1。

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 既定では停止通知を書かない | `01-flag.json`、`01-stop-diff.json` | フラグが `absent` か `false`。停止通知ファイルが before にも after にもないか、行が増えていない |
| 2 | 開始ポップアップが同じ | `00-main-popup.png` と `01-popup.png` の画面の文字（ボタン名・項目名） | 一致する（チケットの要約・時刻の違いは除く） |
| 3 | worklog が同じ形で記録される | `00-worklog-*.json` と `01-worklog-*.json` | どちらも1件増え、増えた1件の秒数が計測時間 ±60 秒 |
| 4 | TimeTracker AX の記録が同じ形 | `00-ttax-*.json` と `01-ttax-*.json` | どちらも T の記録が1件増えている |
| 5 | JTT の画面が同じ | `00-main-after.png` と `01-after.png` の画面の文字 | 一致する（時刻・時間の数値の違いは除く） |
| 6 | 有効にすると1行だけ増え、項目は3つだけ | `02-flag.json`、`02-stop-diff.json`、`02-write-attempt.json` | フラグが `true`。`appendedOnly` が true で `added` がちょうど1行、その行の `keys` が `at`・`type`・`v` だけ。worklog・AX も1件ずつ増えている。`02-write-attempt.json` に停止通知ファイルへの書き込み（`ok: true`）が1件ある（書き込みの記録が取れることの対照） |
| 7 | 書けなくても計測を止めない | `03-*.json`、`03-write-attempt.json`、`03-write-failed.json`、JTT の `dialogs` | (a) 停止通知ファイルが before で読み取り専用で、行が増えていない (b) **書き込みを試みて失敗した証拠**（修正2周目 M-11）：`03-write-attempt.json` に、`t3` から 10 秒以内の停止通知ファイルへの書き込みが `ok: false`（`code` が `EPERM` か `EACCES`）で1件以上ある（`03-write-failed.json` の失敗の行は参考に残す） (c) worklog・AX が1件ずつ増え、JTT の `dialogs` が0件 |

- #7 で停止通知の行が増えていた場合（読み取り専用が効かなかった）は、書き込みの失敗を起こせていないので「実施不可」とする。
- #7 (b) で、#6 の対照（`02-write-attempt.json` の `ok: true`）が取れているのに書き込みの記録がない場合は、JTT が書き込みを試みていない（有効なのに書かない）ので「不合格」。#6 の対照も取れていない場合は、記録フックで JTT の書き込みを観測できないので「実施不可（道具）」とする。

## 証拠

上の画像・JSON、`rec-jtt-main.json`、`rec-jtt-feature.json`、`result.json`。画像に認証情報が写っていないことを保存前に確かめる。

## 後片付け

停止通知ファイルの読み取り専用を外し、README §6 の JTT 側の後片付け（停止通知ファイルと、設定ファイルの控えによるバイト単位の復元。元が `absent` でも項目の有無まで戻る）をして、`jtt-setting-flag.mjs` の値・SHA-256 が `jtt-backup.json` と同じことを確かめる。テストで作った worklog と TimeTracker AX の記録は消さない（README §6。消すかは本人が決める）。`notes` に増やした件数（worklog 4件・AX 4件の予定）と、各件の開始時刻・秒数を書く。
