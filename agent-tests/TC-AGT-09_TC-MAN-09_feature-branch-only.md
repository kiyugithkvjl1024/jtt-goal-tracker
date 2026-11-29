# TC-AGT-09 JTT 側の変更を feature ブランチだけに置く

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-09（全部） |
| 自動テストに移した部分 | なし（JTT のリポジトリと配布物が対象で、このフォルダの tests/ からは見えない） |
| 要件ID | REQ-F3-06 |
| 段階 | α・S3 の後（α の間は毎回の S15 の前にも流す） |
| 証拠 | `evidence/<実施日>/TC-AGT-09/` |

## 前提

- JTT のリポジトリ（`$JTT_REPO`）。`git fetch --all --tags` 済み。
- JTT 側の3点の変更（停止通知の追記、`shared/jira-client` の切り出し、`readJiraConnection()`）のコミットの一覧：feature ブランチで `git log --format=%H <本線>..<feature>` を取る。本線のブランチ名とリリースのタグの付け方は S0a の照合記録に従う。
- 他の利用者向けの最新のリリースの配布物（インストーラか、展開済みのアプリ）。

## 手順

1. 各コミットで `git branch -a --contains <commit>` と `git tag --contains <commit>` を実行し、`01-contains.json` にコミットごとの結果を書く。
2. 最新のリリースの配布物を一時フォルダに展開し（インストーラは `/extract` 相当の方法か、検証用の環境に入れた `resources\app.asar` を `npx @electron/asar extract` で展開）、すべてのファイルを `goalLinkStopEvents` と `shared/jira-client`・`jira-client` で検索する（`02-release-search.json`。ファイルのパスと件数）。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 変更は feature ブランチだけ | `01-contains.json` の branch | どのコミットも、出てくるブランチが feature ブランチ（とその追跡ブランチ）だけで、本線のブランチがない |
| 2 | リリースのタグに入っていない | `01-contains.json` の tag | どのコミットも0件 |
| 3 | 配布物に入っていない | `02-release-search.json` | `goalLinkStopEvents` も `jira-client` も0件 |

## 証拠

`commits.txt`、`01-contains.json`、`02-release-search.json`、`result.json`。

## 後片付け

展開した一時フォルダを消す。リポジトリのブランチ・タグは変更しない（`checkout`・`merge`・`push` をしない）。
