# TC-AGT-05 日中に通知やポップアップを出さない

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-05（全部） |
| 自動テストに移した部分 | なし（scheduler の判定は既存の TC-SCH-03。ここでは JTT の実際の停止で新ツールが何も出さないことを確かめる） |
| 要件ID | REQ-F3-02 |
| 段階 | α・S13 の後 |
| 証拠 | `evidence/<実施日>/TC-AGT-05/` |
| 外部への書き込み | テスト用チケットへの本人の worklog 3件と、それに伴う TimeTracker AX の記録 3件（手順2。README §6 の表） |

## 前提

- README §3.2 の標準の前提（4b の JTT 側の退避を含む）。JTT の `goalLinkStopEvents: true`（JTT の画面の設定で変える）。
- `evening.showAfter` を実施時刻＋2時間にする（「日中」の状態）。朝の通知は済んでいる：state.json の `morningNotifiedDate` を実施日にしておく。
- 新ツールと JTT を両方、README §3.3・§3.4 の方法で起動しておく。

## 手順

1. 新ツールの `rec()` を `before.json` に保存する。
2. JTT でテスト用チケットの計測を開始し、30 秒後に停止する。これを3回くり返す（間は 30 秒あける）。停止通知ファイルの行数を毎回記録する。
3. 最後の停止から 120 秒待つ（夕の判定は1分ごとのため、2回分の判定を待つ）。新ツールの `rec()` を `after.json` に保存する。デスクトップ全体のスクリーンショット（PowerShell の `System.Windows.Forms.Screen` と `Graphics.CopyFromScreen`）を `03-desktop.png` に残す。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 停止通知は書かれている（前提が効いている） | 手順2 の行数 | 3行増えている |
| 2 | 通知を出さない | `after.json` と `before.json` の `notifications` の差 | 0件 |
| 3 | ウィンドウを開かない・表示しない | `after.json` と `before.json` の `windows` の差（event `created`・`show`・`visible`。README §3.3） | 0件（隠れたウィンドウを後から表示する作りでも `show` で見つかる） |
| 4 | ダイアログを出さない | `dialogs` の差 | 0件 |

## 証拠

`before.json`、`after.json`、`stop-lines.json`、`03-desktop.png`、`result.json`。

## 後片付け

state.json・`evening.showAfter` を戻して、README §6 の後片付け（JTT 側は、設定ファイルの控えによるバイト単位の復元で `goalLinkStopEvents` を元の値に戻す。控えがなければ JTT の画面で戻す。修正3周目 M-09）をする。
