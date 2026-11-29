# TC-AGT-02 朝の通知

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-02（手順1〜6 の全部） |
| 自動テストに移した部分 | なし（通知するかどうかの判定は既存の TC-SCH-01・02 が固定している。ここでは main の契機・通知の表示・クリックで開く画面を確かめる） |
| 要件ID | REQ-F2-01 |
| 段階 | α・S13 の後 |
| 証拠 | `evidence/<実施日>/TC-AGT-02/` |
| 人間が行う操作 | 手順B の PC のロック解除、手順C の Windows の通知のクリック（README §3.9）。判定はエージェントが `rec()` で行う |

起動時の判定と、ロック解除の契機を別々に確かめる（Codex 指摘 M-05）。どちらも1日1回の条件を共有するため、「解除だけで通知が出る」状態は、起動を前日に済ませて日付をまたぐことで作る（手順B）。
powerMonitor のイベントを出す代わりの操作（`gt.power`）と通知のクリックの代わり（`gt.clickNotification`）は、手順D のつながりの確認だけに使い、OS との結合の合否には使わない。

## 前提

- README §3.2 の標準の前提（テスト用プロファイル）。`morning.notify: true`。state.json はない。
- `evening.showAfter` は手順A・D の実施時刻より後（例：実施時刻＋3時間）。
- Windows の通知（集中モード・応答不可を含む）が、テスト用プロファイルで新ツールに対して許可されている（TC-AGT-00b の (3) で `notificationEvents` に `show` が来たこと）。
- 手順B は、実施日の 23:50〜翌日 0:10 に行う（README §3.6）。人間がその時間にロック解除できること。

## 手順

**A. 起動時の判定**

1. 新ツールを起動し、10 秒待つ（1分ごとの処理の最初の判定より前）。`rec()` を `A1-rec.json` に残す。起動時刻はフックの `hookLoadedAt`。
2. 新ツールを終了する。state.json を `A2-state.json` に写す。

**B. ロック解除だけで出る（実際の OS のロック解除）**

3. 23:50〜23:58 の間に、state.json の `morningNotifiedDate` を当日（手順A で書かれた値のまま）にして新ツールを起動し、10 秒待って `rec()` を `B3-rec.json` に残す（起動時の判定では出ない）。
4. エージェントが `rundll32.exe user32.dll,LockWorkStation` で PC をロックする。0:00 を過ぎたら、`rec().idleQueries` を 5 秒ごとに読み、日付が変わった後の1分ごとの処理（tick）の記録が2件以上たまって間隔が 55〜65 秒であることを確かめる（tick の時刻の並びを `B4-ticks.json` に書く。修正2周目 M-05）。**直近の tick から 15〜40 秒たった時点で**（次の tick まで 20 秒以上ある時点）、人間に「今すぐロックを解除し、画面の右下に出る『朝のブリーフィング』の通知を、出ている間に1回クリックしてください（見逃したら通知センターから1回クリック）」と頼む。tick が2件たまらない場合（日付が変わった後も tick が `getSystemIdleTime` を呼ばない作り）は、tick の時刻を観測できないので #4 を「実施不可（道具）」とし、手順は続ける。エージェントは、解除の直後から 2 秒ごとにデスクトップ全体のスクリーンショット（`Add-Type -AssemblyName System.Windows.Forms` と `System.Drawing` で画面を写す）を 10 秒間撮り、通知が写った1枚を `B4-desktop.png` に残す。人間がクリックを終えたら、どこからクリックしたか（通知の表示中／通知センター）を聞いて `timing.json` に書く。

**C. OS の通知のクリックで朝の画面が開く**

5. クリックの後 10 秒待ち、`rec()` を `C5-rec.json`（手順4 の解除からの記録をすべて含む。#4・#5 の判定にも使う）、開いた画面のスクリーンショット `C5-morning.png`。
6. 朝の画面を閉じ、`gt.tray('朝のブリーフィング')` を押す。スクリーンショット `C6-from-tray.png`。新ツールを終了し、state.json を `C6-state.json` に写す。

**D. 設定と時刻の条件（日中に行う）**

7. 新ツールを起動し、`gt.power('unlock-screen')` を2回（3 秒あけて）出して 3 秒待つ。`rec()` を `D7-rec.json`。終了する。
8. `morning.notify: false` にし、state.json を消してから新ツールを起動し、10 秒待ってから `gt.power('unlock-screen')` を出し、3 秒待つ。`rec()` を `D8-rec.json`。終了する。
9. `morning.notify: true` に戻し、`evening.showAfter` を実施時刻より前（例：実施時刻−1時間）にし、state.json を消してから起動し、10 秒待つ。`rec()` を `D9-rec.json`。

## 合否基準

「朝の通知」は、`notifications` のうちタイトルが「朝のブリーフィング」のもの。

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 起動時の判定で出る | `A1-rec.json` | 朝の通知がちょうど1件で、その時刻が `hookLoadedAt` から 10 秒以内（1分ごとの処理より前）。`power` が0件 |
| 2 | 起動時の判定の後、state に当日が残る | `A2-state.json` | `morningNotifiedDate` が実施日 |
| 3 | 通知済みの日は起動しても出ない | `B3-rec.json` | 朝の通知が0件 |
| 4 | 実際のロック解除の経路だけで出る | `C5-rec.json`、`B4-ticks.json` | (a) `power` に `unlock-screen`（`source: 'os'`）がある (b) 朝の通知がちょうど1件で、その時刻 `n` が `unlock-screen` の受け取り `u` から 5 秒以内 (c) **tick との前後関係**（修正2周目 M-05）：日付が変わった後の tick の並び（`idleQueries` のうち、1つ前から 55〜65 秒後の記録）を `u` の前後にのばした予定の時刻のどれも、`u − 1 秒` から `n` の間に入らない（`u` の直前の tick から 10 秒以上・次の予定の tick より 10 秒以上前に通知が出た）。tick の予定の時刻が `u − 1 秒`〜`n` に入った場合は、tick から出た通知と見分けられないので #4 を「実施不可」とし、別の日にやり直す |
| 5 | OS が通知を表示した | `C5-rec.json`、`B4-desktop.png` | `notificationEvents` に、その通知の `show` がある（`failed` がない）。デスクトップの画像に「朝のブリーフィング」が写っている |
| 6 | OS の通知のクリックで朝の画面が開く | `C5-rec.json`、`C5-morning.png` | `notificationEvents` にその通知の `click`（`source: 'os'`）があり、そこから 10 秒以内に `windows` に `kind: 'morning'` の `show`（または `visible`）がある |
| 7 | トレイから朝の画面が開く | `C6-from-tray.png`、`openWindows` | 朝の画面が開いている |
| 8 | 同じ日の2回目の解除では出ない | `D7-rec.json` | 朝の通知が1件だけ（起動時か1回目の解除のどちらか）で、2回目の解除の後に増えていない |
| 9 | config でオフにできる | `D8-rec.json` | 朝の通知が0件 |
| 10 | 時刻で打ち切らない | `D9-rec.json` | 朝の通知がちょうど1件 |

## 証拠

`A1-rec.json`、`A2-state.json`、`B3-rec.json`、`B4-ticks.json`、`B4-desktop.png`、`C5-rec.json`、`C5-morning.png`、`C6-from-tray.png`、`C6-state.json`、`D7-rec.json`〜`D9-rec.json`、`timing.json`（人間が解除・クリックした時刻の申告）、`result.json`。

## 後片付け

`morning.notify`・`evening.showAfter` を元に戻し、README §6 の後片付けをする。

- 会社の決まりで日付をまたぐ実施（手順B）ができない場合は、#3〜#6 を「実施不可」とし、`notes` に理由を書く（推測で合格にしない）。
