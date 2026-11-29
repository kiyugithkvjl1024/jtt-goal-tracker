# TC-AGT-18 Jira の取得失敗と、JTT の設定が読めないとき

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-18（全部） |
| 自動テストに移した部分 | なし（取得に失敗したときの表示データ・保存は既存の TC-MOR-10・TC-EVE-11、設定が読めないときの扱いは TC-CON-02。ここでは実際のネットワーク断と設定ファイルの欠けで確かめる） |
| 要件ID | REQ-6.2-04, REQ-6.2-05, REQ-F6-08 |
| 段階 | α・S13 の後（朝の画面を使うため。Codex 指摘 M-07） |
| 証拠 | `evidence/<実施日>/TC-AGT-18/` |
| 人間が行う操作 | 実行A の、管理者権限の PowerShell でのファイアウォールの規則の作成・削除（README §3.9） |

通信の遮断（実行A）と設定ファイルの欠け（実行B）は、**別々の実行**で確かめる。それぞれ、原因を入れる前に Jira から取得できること（基準）と、原因だけが入っていること（もう一方の原因がないこと）を記録してから判定する（Codex 指摘 M-10）。

## 前提

- README §3.2 の標準の前提（テスト用プロファイル）。前日の daily md がある。`copilot.enabled: true`（仮案が出ないことを確かめるため。記録用ラッパーは仮案を0秒で返す設定）。
- 当日の worklog に、仮案の対象になるチケット（当日 2.0h 以上か見積もり超え）がある（取得できるときは Q2 に仮案が出る状態）。
- **実行A の検証環境**：本人の PC（Jira に実際につながる環境）。規則の作成と削除だけ、人間が管理者権限の PowerShell で行う（README §3.9）。規則は、新ツールを動かす Electron の実行ファイルからの送信だけを止める：`New-NetFirewallRule -DisplayName agt-block-jira -Direction Outbound -Program <goal-tracker\node_modules\electron\dist\electron.exe の絶対パス> -Action Block`。JTT は別の実行ファイルで動かすか、手順の間は起動しない。人間が管理者権限を使えない場合は、実行A を「実施不可」とする（実行B は行ってよい）。
- JTT の設定ファイルのパス（S0a の照合記録）と SHA-256（`00-hash.json`）。

## 手順

**状態の記録**（各実行の「原因を入れる前」「原因を入れた後」「戻した後」に取る。`<実行>-state-<before|during|after>.json`）：
- 規則の有無：`Get-NetFirewallRule -DisplayName agt-block-jira -ErrorAction SilentlyContinue` があるか（`ruleExists`）。
- JTT の設定ファイル：元の場所にあるか（`settingsExists`）と SHA-256。

**実行A：通信の遮断だけ**

1. 状態（`A-state-before.json`）を取る。`ruleExists: false`、`settingsExists: true` であることを確かめる。当日の daily md がないことを確かめる。
2. 基準：朝の画面を開き、文字 `A1-baseline-morning.txt` を残して閉じる（③に Jira のチケットのキーがある＝取得できる状態）。
3. 人間に規則の作成を頼む。状態（`A-state-during.json`）を取る（`ruleExists: true`、`settingsExists: true`）。
4. 朝の画面を開き、文字 `A4-morning.txt`、スクリーンショット `A4-morning.png`。
5. 夕の画面を開き、Q1 の文字 `A5-q1.txt`、「次へ」で Q2 の文字 `A5-q2.txt`。Q1 で自由入力 `問い合わせの整理` を書き、Q2・Q3 はスキップして「記録する」。当日の daily md を `files\A5-daily.md`。`rec().windows`・`dialogs` を `A5-rec.json`。
6. 人間に規則の削除を頼む。状態（`A-state-after.json`）を取る（`ruleExists: false`）。当日の daily md を `$GT\moved\` に移す。

**実行B：設定ファイルの欠けだけ**

7. 状態（`B-state-before.json`）を取る。`ruleExists: false`、`settingsExists: true` であることを確かめる（実行A の規則が残っていない）。当日の daily md がないことを確かめる。
8. 基準：朝の画面を開き、文字 `B8-baseline-morning.txt` を残して閉じる（取得できる状態に戻っている）。
9. JTT を終了した状態で、JTT の設定ファイルを `.agt-away` に名前を変える（中身は開かない）。状態（`B-state-during.json`）を取る（`ruleExists: false`、`settingsExists: false`）。
10. 4・5 と同じ操作をする（`B10-morning.txt`・`B10-morning.png`、`B10-q1.txt`・`B10-q2.txt`、`files\B10-daily.md`、`B10-rec.json`）。
11. JTT の設定ファイルのあった場所にファイルが新しくできていないかを確かめてから（`B11-recreated.json`）、名前を戻す。状態（`B-state-after.json`）を取り、SHA-256 を `B11-hash.json` に。当日の daily md を `$GT\moved\` に移す。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 各実行で、原因が1つだけ入っていた | `A-state-*.json`、`B-state-*.json`、`A1-baseline-morning.txt`、`B8-baseline-morning.txt` | 実行A の during は `ruleExists: true`・`settingsExists: true`、実行B の during は `ruleExists: false`・`settingsExists: false`。どちらの before も `ruleExists: false`・`settingsExists: true` で、基準の朝の画面の③に Jira のチケットのキーがある |
| 2 | 通信の遮断：朝はローカルだけで出る | `A4-morning.txt` | 「昨日の前進」「昨日決めた if-then」「しばらく記録がない目標」の区画があり、`Jira から取得できなかったため、手元の記録だけで表示しています` がある。③に Jira のチケットのキーがない |
| 3 | 通信の遮断：夕は自由入力だけで保存できる | `A5-q1.txt`、`A5-q2.txt`、`files\A5-daily.md` | Q1 に worklog の候補がなく自由入力欄がある。Q2 に仮案がない。daily md に `- ハイライト: 問い合わせの整理` がある |
| 4 | 設定の欠け：朝・夕も同じ | `B10-*.txt`、`files\B10-daily.md` | #2・#3 と同じ |
| 5 | 認証情報の入力を求めない | `A5-rec.json`・`B10-rec.json` の `windows`・`dialogs`、画面の文字 | 認証・ログイン・トークンの入力欄がない |
| 6 | JTT の設定を作り直さない・書き換えない | `B11-recreated.json`、`00-hash.json` と `B11-hash.json` | 名前を変えている間に元の場所にファイルができていない。戻した後のハッシュ値が同じ |
| 7 | 戻した後は元どおり | `A-state-after.json`・`B-state-after.json` | どちらも `ruleExists: false`・`settingsExists: true` |

## 証拠

上の文字・画像・`files\`・状態の JSON、`00-hash.json`、`B11-hash.json`、`rec-gt.json`、`result.json`。

## 後片付け

ファイアウォールの規則 `agt-block-jira` が消えていること、JTT の設定ファイルの名前が戻っていることを確かめ（#7）、`$GT\moved\` を消して、README §6 の後片付けをする。
