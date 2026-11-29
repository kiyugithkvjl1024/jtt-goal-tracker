# TC-AGT-16 生成の失敗と無効化中の表示

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-16（手順1〜5 の画面の表示と、画面からの再生成） |
| 自動テストに移した部分 | TC-DGN-19：生成に失敗した前日の daily md を翌日に再生成すると、前日のファイルが `generated: true` になり、当日のファイルはできない。失敗時のテンプレート保存・無効化中の扱いは既存の TC-DGN-09・10・11、TC-CPL-01、TC-GIM-03 |
| 要件ID | REQ-6.2-01, REQ-6.2-02, REQ-F4-21 |
| 段階 | α・S14 の後（手順4 で F1 の画面を使うため、全体を S14 で流す。Codex 指摘 M-07） |
| 証拠 | `evidence/<実施日>/TC-AGT-16/` |

## 前提

- README §3.2 の標準の前提。当日の worklog がある。
- (a) `copilot.enabled: true`、`copilot.command` を存在しないコマンド名（`C:\agt\no-such-copilot.exe`）にする。(b) `copilot.enabled: false`。

## 手順

1. (a) で夕を記録する（ハイライト1件、Q2・Q3 はスキップ）。結果画面の文字 `01-result.txt`、スクリーンショット `01-result.png`、「生成できませんでした」の行の `styles()` を `01-style.json`。当日の daily md を `files\01-daily.md`。
2. `copilot.command` を記録用ラッパー（日次生成に `daily-output-ok.md` を返す）に戻し、結果画面の「再生成」を押す。生成が終わるまで待ち、`files\02-daily.md`、`02-result.txt`。
3. 当日の daily md を消し、(b) にして夕を記録する。結果画面の文字 `03-result.txt`、スクリーンショット `03-result.png`。
4. (b) のまま、`gt.tray('目標の取り込み')` を押す。画面の文字 `04-import.txt`、スクリーンショット `04-import.png`。
5. 当日の daily md を消す。(a) にして夕を記録して閉じる。当日の daily md の名前を前日の日付に変え、frontmatter の `date:` も前日に直す（「翌日」の代わり）。`copilot.command` を記録用ラッパーに戻し、`gt.tray('記録を表示')` →「前の日」で前日の結果画面を開く。スクリーンショット `05-prev.png`。「再生成」を押し、生成が終わったら前日の daily md を `files\05-prev-daily.md`、当日の daily md の有無を記録する。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 失敗は灰色の1行と「再生成」 | `01-result.txt`、`01-style.json` | `文面を生成できませんでした。回答はそのまま保存しています` が1行あり、色が灰色（R・G・B の差が 16 以内）。「再生成」ボタンがある。赤系の色がない |
| 2 | 失敗してもテンプレートで保存 | `files\01-daily.md` | `generated: false`。`## 生データ` にハイライトと worklog がある |
| 3 | 画面から再生成できる | `files\02-daily.md` | `generated: true` で、G1 に `- 前進:` がある |
| 4 | 無効化中はエラーも再生成も出さない | `03-result.txt` | 「生成できませんでした」も「再生成」もなく、テンプレートの md（`## 生データ`）が表示される |
| 5 | 無効化中は F1 を使えない旨を出す | `04-import.txt` | `Copilot が無効のため使えません。goals.md は手書きで作れます` がある |
| 6 | 前の日も再生成できる | `05-prev.png`、`files\05-prev-daily.md` | 前日の結果画面に「再生成」があり、押した後の前日の daily md が `generated: true` で `- 前進:` がある。当日の daily md はできていない |

## 証拠

上の文字・画像・`files\`、`recorder\log\`、`rec-gt.json`、`result.json`。

## 後片付け

`copilot.command`・`copilot.enabled` を README §3.2 の値に戻し、README §6 の後片付けをする。
