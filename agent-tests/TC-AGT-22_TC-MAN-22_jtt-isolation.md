# TC-AGT-22 新ツールの不具合が JTT の計測に及ばない

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-22（全部） |
| 自動テストに移した部分 | なし（JTT の実際の計測・worklog・TimeTracker AX の記録が対象） |
| 要件ID | REQ-6.2-09 |
| 段階 | α・S11 の後 |
| 証拠 | `evidence/<実施日>/TC-AGT-22/` |
| 外部への書き込み | テスト用チケット T への本人の worklog 3件と、それに伴う TimeTracker AX の記録 3件（README §6 の「書き込んでよい範囲」） |

## 前提

- README §3.2 の標準の前提。JTT（feature ブランチ版）の `goalLinkStopEvents: true`。テスト用チケット T。
- TimeTracker AX は本人が事前にテスト用のブラウザのプロファイルでログインしている（README §3.4 の共通の手順）。
- `copilot.enabled: true`、**`copilot.timeoutSec: 300`**（標準の前提の 60 秒のままでは、正しい実装が 60 秒で打ち切り、120 秒待つ記録用ラッパーの `finishedAt` が取れない。修正2周目 M-11）。記録用ラッパーは日次生成に 120 秒待つ設定（`label: "daily"`, `delaySec: 120`）。`evening.showAfter` は実施時刻より前。README §3.2 の 4b（JTT 側の退避）も行う。

## 手順

各手順の前と後に、TC-AGT-06 と同じ「前後の記録」（worklog・TimeTracker AX・停止通知ファイル。名前は手順の番号 `01`〜`03`）を取り、JTT の `rec().dialogs` を記録する（Codex 指摘 M-11）。

1. 新ツールを起動しておく。JTT で T の計測を開始する。新ツールのプロセスを `Stop-Process -Force` で強制終了し、`Get-Process` で新ツールがないことを `01-procs.json` に書く。30 秒後に JTT の計測を停止する。
2. 新ツールを起動し、夕を記録して生成を始める（記録用ラッパーが 120 秒待っている間）。その間に JTT で計測の開始と、30 秒後の停止をする。停止した時刻を `t2stop` として `timing.json` に書く。生成が終わるまで待ち、`recorder\log\<この回>\info.json` の `startedAt` と `finishedAt.txt` を `02-generation.json` にまとめる。**新ツールの `rec()` の `writesInto(fileWrites, 'daily', { file: '<実施日>' })`（当日の daily md と、その名前で始まる一時ファイルへの書き込み。移動先が `daily` のものを含む）を `02-write-ok.json` に書く**（日次 md の保存の書き込みが記録フックで取れることの対照。修正3周目 M-11）。
3. **日次 md の実際の保存先で書き込みを拒否する**（修正3周目 M-11。前周は親の `$GT\data` だけを拒否し、継承の指定がないため、既存の `$GT\data\daily` とその中の daily md には効いていなかった）：新ツールを終了し、次の2つに拒否を付ける。
   - 保存先のフォルダ：`icacls "$GT\data\daily" /deny "${env:USERNAME}:(OI)(CI)(W,D,DC)"`（フォルダへのファイルの追加・既存のファイルの書き込み・削除・中の置き換えを拒否。`(OI)(CI)` で中のファイルにも継承させる）
   - 当日の daily md（手順2 で作られている）：`icacls "$GT\data\daily\<実施日>.md" /deny "${env:USERNAME}:(W,D)"`（継承が効かない場合に備えて、ファイルそのものにも付ける）
   拒否を付ける前に、当日の daily md を `$GT\moved\03-daily-backup.md` に写しておく（下の確かめが誤って成功した場合に戻すため）。拒否が効いていることを、次の3つがすべて失敗することで確かめ、各結果（成否・エラーの種類）を `03-deny.json` に書く。どれかが成功したら、成功で作った・変えたものを元に戻し、「実施不可」とする。
   - (i) 一時ファイルの作成：`New-Item "$GT\data\daily\<実施日>.md.agt-tmp"`
   - (ii) 保存先への書き込み：`[IO.File]::Open("$GT\data\daily\<実施日>.md", 'Open', 'Write')`（開けたらすぐ閉じる。中身は変えない）
   - (iii) 外からの置き換え：`$GT\moved\agt-replace.md` を作り、`Move-Item -Force` で `$GT\data\daily\<実施日>.md` に移す
   当日の daily md の SHA-256 を `03-daily-before.json` に書く。新ツールを起動して夕を記録する。**「記録する」を押した時刻を `t3rec`** として `timing.json` に書く（保存に失敗する）。結果画面が出るまで（最大 300 秒）待ち、画面の文字 `03-evening.txt` とスクリーンショット `03-evening.png`、新ツールの `rec()` の `writesInto(fileWrites, 'daily', { since: t3rec, file: '<実施日>' })` を `03-write-attempt.json`、新ツールの app.log（userData の `logs\`。設計 2.1）の、`t3rec` 以降の行のうち保存の失敗を表す行の有無を `03-save-failed.json`（行の本文は書かず、有無と時刻とイベント名だけ）に書く。当日の daily md の SHA-256 を `03-daily-after.json` に書く。その後に JTT で計測の開始と、30 秒後の停止をする。

## 合否基準

「1件増える」は、その手順の before と after の件数の差がちょうど1。

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 強制終了の後も計測が終わる | `01-procs.json`、`01-worklog-*.json`、`01-ttax-*.json` | 停止の時点で新ツールのプロセスがない。worklog が1件増え、秒数が 30±60 秒。TimeTracker AX の記録が1件増える |
| 2 | 生成が続いている間に止めても計測が終わる | `02-generation.json`、`timing.json`、`02-worklog-*.json`、`02-ttax-*.json` | `startedAt` < `t2stop` < `finishedAt`（記録用ラッパーが待っている間に停止した）。worklog・TimeTracker AX の記録が1件ずつ増える |
| 3 | 保存に失敗した後も計測が終わる | `02-write-ok.json`、`03-deny.json`、`timing.json`、`03-evening.txt`、`03-write-attempt.json`、`03-save-failed.json`、`03-daily-*.json`、`03-worklog-*.json`、`03-ttax-*.json` | (a) 書き込みの拒否が、日次 md の保存先で効いていた（`03-deny.json` の (i)〜(iii) がすべて失敗） (b) **この記録の保存が実際に失敗した証拠**（修正2周目 M-11、修正3周目 M-11）：画面に「保存できませんでした」（設計 5.0）があり、**かつ** `03-write-attempt.json` に、`t3rec` から結果画面が出るまでの間の、当日の daily md（`<実施日>.md`、またはその名前で始まる一時ファイル。移動先が `daily` のものを含む）への書き込みの `ok: false`（`EPERM`・`EACCES`）が1件以上ある。`daily` 以外のフォルダ（`data` の直下など）の失敗、`t3rec` より前の失敗は数えない。daily md が変わっていないだけでは満たさない (c) 当日の daily md の SHA-256 が前後で同じ (d) worklog・TimeTracker AX の記録が1件ずつ増える |
| 4 | 停止通知は書けている | `01`〜`03` の `*-stop-diff.json` | どの手順でも `appendedOnly` が true で1行増えている（JTT の停止の処理が最後まで通った） |
| 5 | JTT にエラーが出ない | 各手順の JTT の `dialogs` | どれも0件 |

- #3 で書き込みの拒否が効かなかった（`03-deny.json` のどれかが成功した）場合は、保存の失敗を起こせていないので「実施不可」とする。
- #3 (b) で、`02-write-ok.json` に当日の daily md への書き込み（`ok: true`）が1件以上ある（記録フックで日次 md の保存が取れる）のに、`03-write-attempt.json` に失敗の記録がない場合は、保存を試みていない（または別の場所に保存した）ので「不合格」。`02-write-ok.json` も0件の場合は、この版の保存を記録フックで観測できないので、(b) を「実施不可（道具）」とする（画面の文言だけで合格にしない）。
- 画面に「保存できませんでした」が出ず、`03-write-attempt.json` に失敗がある場合は、保存の失敗を本人に知らせていない（設計 5.0・E15）ので「不合格」。

## 証拠

上の JSON・画像、`rec-jtt.json`、`result.json`。

## 後片付け

`icacls "$GT\data\daily\<実施日>.md" /remove:d "$env:USERNAME"` と `icacls "$GT\data\daily" /remove:d "$env:USERNAME" /t` で書き込みの拒否を外す（外れたことを `$GT\data\daily\agt-write-test.txt` の作成で確かめて消す。`$GT\moved\agt-replace.md` も消す）。テストで作った worklog と TimeTracker AX の記録は消さない（README §6）。`notes` に増やした件数と各件の開始時刻・秒数を書く。README §6 の後片付けをする。
