# TC-AGT-20 目標の取り込み（F1）

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-20（手順1〜4 の画面の操作。下書き・確定の中身は自動テストに移した） |
| 自動テストに移した部分 | TC-GIM-06：目標2件の抽出で goals.draft.md だけができ（目標名・なぜあり、目印は空）、直した下書きは確定でき、作り直すと前の下書きは日時付きで残り、goals.md があれば確定しない。既存の TC-GIM-01〜05 |
| 要件ID | REQ-F1-01, REQ-F1-02, REQ-F1-03, REQ-F1-04 |
| 段階 | α・S14 の後 |
| 証拠 | `evidence/<実施日>/TC-AGT-20/` |

## 前提

- README §3.2 の標準の前提のあと、`$GT\data\goals.md` を消す（goals.md がない）。`copilot.enabled: true`。
- 記録用ラッパーは目標抽出のテンプレートに当たったら、目標2件（目標名・なぜ・前進の目印つき）の文を返す：`tests\fixtures\copilot\goals-extract-ok.md` を使う（中身に目印があることを先に確かめる。なければ目印の行を足した写しを `$EV\recorder\` に作って使う）。
- ダミーの目標画面の画像2枚（`$GT\images\goal-a.png`・`goal-b.png`）。実在の人事評価の内容を含まない。
- 画像を選ぶダイアログは OS のファイル選択のため、`dialog.showOpenDialog` の戻り値を記録フックで差し替える（`app.evaluate` で `dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [<2枚のパス>] })`）。この差し替えはこの手順書の中だけで行い、差し替えたことを `notes` に書く。

## 手順

1. `gt.tray('目標の取り込み')` →「画像を選ぶ」（差し替えたダイアログで2枚）→「下書きを作る」を押す。終わるまで待ち、`$GT\data` のファイル一覧を `01-files.json`、スクリーンショット `01-import.png`。`recorder\log\1\info.json` を確かめる。
2. 「下書きを開く」を押し、起動したプロセスのコマンドラインを `02-opened.json` に書く（開いたエディタは閉じる）。goals.draft.md を `files\02-draft.md` に写す。G1 の `- なぜ:` の行を PowerShell で `- なぜ: 手戻りを減らしたいから` に書き換えて保存する（エディタでの編集の代わり）。
3. 「確定する」を押す。`$GT\data` のファイル一覧 `03-files.json`、goals.md を `files\03-goals.md`。
4. もう一度「画像を選ぶ」→「下書きを作る」で新しい下書きを作り、「確定する」を押す。画面の文字 `04-message.txt`、スクリーンショット `04-exists.png`。goals.md の SHA-256 を手順3 の後と比べる。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 下書きだけができる | `01-files.json` | `goals.draft.md` があり、`goals.md` がない |
| 2 | 渡したのは選んだ画像だけ | `recorder\log\1\info.json` の `files` | 2件で、SHA-256 が `goal-a.png`・`goal-b.png` と一致する |
| 3 | 下書きを外部のアプリで開く | `02-opened.json` | 新しいプロセスのコマンドラインに goals.draft.md のパスがある |
| 4 | 目標名と「なぜ」が入り、目印は空 | `files\02-draft.md` | 見出しが2つ、各目標に `- なぜ:` の値があり、`- 前進の目印:` の値が空。記録用ラッパーが返した目印の文を含まない |
| 5 | 確定で goals.md ができ、直した「なぜ」が入る | `03-files.json`、`files\03-goals.md` | goals.md があり、`- なぜ: 手戻りを減らしたいから` がある |
| 6 | goals.md があるときは確定しない | `04-message.txt`、ハッシュ値 | `goals.md が既にあるため確定できません。下書きから手で書き写してください` があり、goals.md のハッシュ値が変わらない |

## 証拠

上のファイル一覧・文字・画像・`files\`、`recorder\log\`、`result.json`。

## 後片付け

`dialog.showOpenDialog` の差し替えは新ツールの終了で消える。`$GT\data` を README §3.2 の状態に戻し、README §6 の後片付けをする。
