# TC-AGT-33 別プロセスで動き、JTT 本体に同梱しない

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-33（全部） |
| 自動テストに移した部分 | なし（実際のプロセスと配布物が対象。child_process を使うのが copilotRunner だけであることは既存の TC-STA-06） |
| 要件ID | REQ-2-01, REQ-7-06, REQ-F5-01 |
| 段階 | α・S15 の後（TC-AGT-23 でインストールした状態） |
| 証拠 | `evidence/<実施日>/TC-AGT-33/` |

## 前提

- インストール済みの JTT と新ツール（TC-AGT-23）。新ツールの config は README §3.2（`copilot.enabled: true`、記録用ラッパーは日次生成に 30 秒待つ）。インストール版の新ツールも同じ userData の config を読む。
- 環境変数 `GT_RECORDER_DIR` をユーザーの環境変数として設定しておく（インストール版はフックなしで起動するため）。

## 手順

1. JTT と新ツールを起動し、`Get-CimInstance Win32_Process` で両方のプロセス（名前・PID・親 PID・実行ファイルのパス）を `01-processes.json` に書く。
2. 新ツールで夕を記録し、生成中（記録用ラッパーが待っている 30 秒の間）に、記録用ラッパーのプロセスとその親・親の親を `02-tree.json` に書く。`recorder\log\<最後>\info.json` の `parentPid` も合わせる。
3. JTT のトレイのメニュー・メニューバー・各画面のボタンの名前を、JTT のソースからの起動（記録フックつき）で集めて `03-jtt-ui.json` に書く。
4. JTT のインストール先の `resources\app.asar`（または `resources\app`）のファイル一覧を `npx @electron/asar list` で取り、`04-jtt-files.txt` に書く。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 別々のプロセス | `01-processes.json` | JTT と新ツールの main プロセスの PID が違い、どちらも相手の子孫でない |
| 2 | Copilot は新ツールの main から起動 | `02-tree.json` | 記録用ラッパーの親（`shell:false` のため直接の親）が新ツールの main プロセスで、親の親をたどっても JTT のプロセスがない |
| 3 | JTT に目標・振り返りの機能がない | `03-jtt-ui.json` | 「目標」「振り返り」「ブリーフィング」「夕の記録」「goal」を含む名前がない |
| 4 | JTT のパッケージに新ツールのファイルがない | `04-jtt-files.txt` | `goal-tracker` を含むパスがない。新ツールの `features/`・`renderer/morning` などのファイルがない |

## 証拠

上の JSON・文字、`recorder\log\`、`result.json`。

## 後片付け

`GT_RECORDER_DIR` のユーザーの環境変数を消し、README §6 の後片付けをする。
