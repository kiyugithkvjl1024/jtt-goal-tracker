# TC-AGT-11 停止通知がないときのトレイからの手動表示

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-11（全部） |
| 自動テストに移した部分 | なし（読み取りの失敗を例外にせず自動表示しないことは既存の TC-STP-05。ここでは実際のファイルの状態とトレイからの表示を確かめる） |
| 要件ID | REQ-F4-03, REQ-6.2-06 |
| 段階 | α・S11 の後 |
| 証拠 | `evidence/<実施日>/TC-AGT-11/` |

## 前提

- README §3.2 の標準の前提（停止通知ファイルの名前を変えるので、4b の JTT 側の退避も行う）。`evening.showAfter` を実施時刻より前にする（夕の時間帯）。state.json はない。
- 停止通知ファイルを `stop-events.jsonl.agt-away` に名前を変えておく（ファイルがない状態）。中身には、当日の showAfter 以降の停止が1行以上ある。

## 手順

1. 新ツールを起動し、120 秒待つ。`rec()` を `01-rec.json` に保存する。
2. `gt.tray('夕の記録')` を押す。夕の画面のスクリーンショット `02-evening.png`。Q1 で自由入力を1件書き、Q2・Q3 を「スキップ」して「記録する」を押す。当日の daily md を `files\02-daily.md` に写す。新ツールを終了し、当日の daily md と state.json を消す。
3. ファイルの名前を `stop-events.jsonl` に戻し、PowerShell で排他で開いたままにする（`[IO.File]::Open($p, 'Open', 'Read', 'None')` の戻り値を閉じずに持つ）。新ツールを起動し、1・2 をくり返す（`03-rec.json`、`03-evening.png`、`files\03-daily.md`）。終わったらファイルを閉じる。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | ファイルがないとき自動で出ない | `01-rec.json` の `windows` | 新しいウィンドウ（`windowEvents(windows, null, hookLoadedAt, <120 秒後>, ['created'])`。`created` は `kind` が null なので画面の種類を問わずに数える。README §3.3）が0件で、`windowEvents(windows, 'evening')` も0件（修正2周目 M-08） |
| 2 | ファイルがないときエラーを出さない | `01-rec.json` の `notifications`・`dialogs`、開いている画面 | `notifications` は朝の通知（タイトル「朝のブリーフィング」。state.json がないため起動時に出る。設計 5.1.1）を除いて0件。`dialogs`・開いている画面は0件 |
| 3 | トレイから開けて回答できる | `02-evening.png`、`files\02-daily.md` | 夕の画面が開き、daily md に自由入力のハイライトが書かれている |
| 4 | 読めないときも同じ | `03-rec.json`、`files\03-daily.md` | #1〜#3 と同じ結果 |

## 証拠

`01-rec.json`、`03-rec.json`、画像、`files\`、`result.json`。

## 後片付け

開いたままのファイルを閉じ、名前が `stop-events.jsonl` に戻っていることを確かめて、README §6 の後片付けをする。
