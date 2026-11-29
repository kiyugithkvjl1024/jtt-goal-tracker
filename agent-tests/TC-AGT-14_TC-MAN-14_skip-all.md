# TC-AGT-14 全問スキップしても警告しない

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-14（手順2「すべてスキップ」）。手順1「夕の入力が60秒以内」は本人の操作の速さが対象のため、人間テスト TC-MAN-26 の計測に含めた（test-design.md 2.3） |
| 自動テストに移した部分 | TC-DGN-17：3問をすべてスキップしても保存は成功し、生データの worklog 行が書かれ、警告・エラーを表す値もログもない（Jira も失敗した日は何も書かない）。既存の TC-EVE-07 |
| 要件ID | REQ-F4-16, REQ-3.1-P1 |
| 段階 | α・S11 の後 |
| 証拠 | `evidence/<実施日>/TC-AGT-14/` |

## 前提

- README §3.2 の標準の前提。当日の worklog が3〜5件ある。当日の daily md はない。

## 手順

1. `gt.tray('夕の記録')` で夕の画面を開く。
2. Q1・Q2・Q3 をすべて「スキップ」し、「記録する」を押す。押す前と後の `rec()` を `before.json`・`after.json`、結果画面のスクリーンショット `02-result.png` と文字 `02-result.txt`。
3. 当日の daily md を `files\02-daily.md` に写す。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 警告・確認のダイアログを出さない | `after.json` と `before.json` の `dialogs` の差 | 0件 |
| 2 | 画面に警告を出さない | `02-result.txt` | 「未入力」「入力されていません」「スキップ」「よろしいですか」「警告」を含まない |
| 3 | 保存される | `files\02-daily.md` | ファイルがあり、`## 生データ` に `- worklog:` の行があり、当日の worklog のキーがすべて入っている |

## 証拠

`before.json`、`after.json`、`02-result.png`、`02-result.txt`、`files\02-daily.md`、`result.json`。

## 後片付け

README §6 の後片付けをする。
