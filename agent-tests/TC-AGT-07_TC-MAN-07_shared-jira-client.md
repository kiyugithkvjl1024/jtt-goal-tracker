# TC-AGT-07 Jira クライアントの共有モジュール

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-07（手順1 の JTT 側との比較、手順3 のインストール済みの版の比較） |
| 自動テストに移した部分 | TC-STA-10：新ツールのソース（コメントを含む）に Jira の REST の URL がなく、新ツールの package.json が `@jtt/jira-client` を `file:` で参照する（手順2 と手順1 の新ツール側）。jiraService が渡された共有モジュールを使うことは既存の TC-JIRA-03 |
| 要件ID | REQ-F3-04, REQ-F6-01 |
| 段階 | α・S15 の後（インストール済みの両アプリが要る） |
| 証拠 | `evidence/<実施日>/TC-AGT-07/` |

## 前提

- JTT（feature ブランチ版）と新ツールのソース。一括インストーラで両方を入れてある（TC-AGT-23 の後でよい）。

## 手順

1. JTT の `package.json` と新ツールの `package.json` から `dependencies["@jtt/jira-client"]` を読み、`01-deps.json` に書く。それぞれの `file:` の参照先を、その package.json のフォルダからの絶対パスに直す。
2. 参照先のフォルダの `package.json` の `name`・`version` を読む（`02-shared.json`）。
3. インストール済みの JTT と新ツールのそれぞれで、`resources\app.asar`（または `resources\app`）の中の `node_modules\@jtt\jira-client\package.json` を読む（asar は `npx @electron/asar extract-file <asar> node_modules/@jtt/jira-client/package.json`）。`version` と、`package.json` を除く全ファイルの SHA-256 の一覧を `03-installed.json` に書く。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 同じ `file:` 参照 | `01-deps.json` | どちらも `file:` で始まり、絶対パスに直すと同じフォルダ（JTT リポジトリの `shared/jira-client`。設計 3.2.1） |
| 2 | 参照先が共有モジュール | `02-shared.json` | `name` が `@jtt/jira-client` |
| 3 | インストール済みの版が同じ | `03-installed.json` | 両アプリの `version` が同じで、ファイルの SHA-256 の一覧も同じ |

## 証拠

`01-deps.json`、`02-shared.json`、`03-installed.json`、`result.json`。

## 後片付け

展開した一時ファイルを消す。
