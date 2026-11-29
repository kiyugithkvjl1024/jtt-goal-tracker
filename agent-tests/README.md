# エージェント実行テスト（agent-tests/）

test-design.md の手動テスト TC-MAN-01〜34 のうち、自動テストにできず、かつ人の体験・判断そのものではないもの（30件）を、
会社環境の GitHub Copilot（エージェントモード）が手順どおりに実行し、合否まで判定する形に書き換えた手順書の置き場所。
分類の全体は ../manual-reduction-log.md と test-design.md 2.3.0 にある。

- 手順書の ID は `TC-AGT-<元の TC-MAN の番号>`（例：TC-MAN-10 → TC-AGT-10）。ファイル名は `TC-AGT-nn_TC-MAN-nn_<内容>.md`。
- 元の TC-MAN のうち自動テストに移した部分（A 分）は、各手順書の冒頭の表に ID を書いた。手順書はその残り（B 分）だけを扱う。
- 人間がするのは、§5 の結果の記録と証拠を見て「エージェントの判定が証拠と合っているか」を確かめることと、§3.9 に挙げた OS の操作だけ。手順の実行と合否の判定はエージェントが行う。
- Codex のレビュー（../codex-manual-review.md）の修正1周目で、道具の自己確認を4つ（TC-AGT-00a〜00d）に分け、隔離した検証用の環境（§3.8）と人間が行う OS 操作（§3.9）を定めた。経緯は ../manual-review-decisions.md。
- 再確認（../codex-manual-recheck.md）への修正2周目で、自己確認を「準備はステップの前、自己確認はそのステップで成果物を作った後・最初のケースの前」に置き直し（§3.7）、JTT 側の退避と復元（§3.2 の 4b）、1分ごとの処理・ファイルの読み書きの記録（§3.3）、合成値の検査の陽性対照（§3.8）、書き込んでよい件数の一覧（§6）を足した。

---

## 1. テスト実施の順番（自動 → エージェント → 人間）

| 順 | 種類 | 誰が | 入口条件 | 出口条件 |
|---|---|---|---|---|
| 1 | 自動テスト（`tests/`。TC-<略号>-nn） | 開発者（Sonnet）が `npm test` | そのステップの実装ができた | そのステップまでの自動テストが全件通る（`npm run test:alpha` / `npm test`） |
| 2 | エージェント実行テスト（このフォルダ。TC-AGT-nn） | Copilot エージェントが実行・判定 | 同じステップの自動テストが全件通っている。そのステップで使う道具の自己確認（§3.7 の TC-AGT-00a〜00d のうち該当するもの）が合格 | 対象の手順書がすべて「合格」。不合格は不具合として直し、自動テスト → 該当の手順書の順にやり直す |
| 3 | 人間テスト（test-design.md 2.3 に残した TC-MAN-25〜28） | 本人 | α の自動テストとエージェント実行テスト（α 分 26件。TC-AGT-24 は S16 の最初に流す）がすべて合格 | 試用の5営業日を終え、TC-MAN-25〜27 の記録がある。TC-MAN-28 は Copilot の社内確認の後に行う（test-design.md 2.3.2） |

- 前の段で不合格が残っているうちは、次の段に進まない（自動で落ちる不具合を、エージェントや人の時間で見つけない）。
- どのステップでどの手順書を流すかは、implementation-guide-sonnet.md §2 の表の「完了条件」と §0.7 にある。下の §7 の一覧にも書いた。

---

## 2. エージェントに渡す指示（1件ごと）

人間は、手順書1件ごとに次の形でエージェントに渡す。

```
agent-tests/README.md の §3〜§6 の決まりに従い、agent-tests/<ファイル名> を上から順に実行して判定してください。
- 手順に書いていない操作をしない。判定は「合否基準」の表だけで行う。
- 最初に beginCase('<ID>', <合否基準の表の全行>) を呼び、表の各行を check(<#>, …) で1回ずつ記録してください（§3.3）。
- 証拠は §4 のとおり evidence/<実施日>/<TC-AGT-nn>/ に残し、saveResult で result.json を書いてください。
- 判定できない（道具が動かない・前提がそろわない）ときは「実施不可」とし、推測で合格にしないでください。
- 「人間が行う操作」（§3.9）に当たる手順は、人間に頼んで終わるのを待ち、その時刻を記録してください。自分で代わりの操作をしないでください。
- 終わったら後片付けをして、results/<実施日>.md に1行追記してください。
```

---

## 3. 実行環境と道具

### 3.1 必要なもの

- 本人の Windows PC（Windows 10/11）。PowerShell 5.1 以上。Node.js 20 以上。
- テスト用の Windows ユーザー（§3.2 の「テスト用プロファイル」。作れない場合の扱いも §3.2）。
- `goal-tracker/`（新ツールのソース。`npm install` 済み）と、JTT の feature ブランチ版のソース（`npm install` 済み。環境変数 `JTT_FEATURE_DIR`）。β の手順書では β の版。
- このフォルダで `npm install`（`package.json` の `playwright` だけ。アプリの依存ではない。アプリの npm 依存は `@jtt/jira-client` だけのまま）。
- §3.5 の記録用ラッパー `tools\bin\copilot-recorder.exe`（初回に作る）。
- テスト用の Jira チケット（本人が担当するもの。§6 の「書き込んでよい範囲」）。実在の人事評価の内容を含まないダミーの目標画面の画像（F1 用）。
- 隔離した検証用の環境（§3.8。TC-AGT-08 の手順5、TC-AGT-23 の手順6〜8、TC-AGT-34 で使う）。

### 3.2 テスト用の dataDir と config（「標準の前提」）

手順書の「前提」に「標準の前提」とあるときは、次の状態にしてから始める。本番の dataDir・本番の config・本番の state は使わない。

0. **テスト用プロファイル**：エージェント実行テストは、本人のふだんの Windows ユーザーとは別の、テスト用の Windows ユーザー（例：`agt-test`）でサインインして行う。新ツールと JTT の userData・`%APPDATA%`・停止通知ファイルが、本人のふだんの環境と分かれる。JTT の接続設定は、本人がそのユーザーで JTT の画面から設定する（接続先は本人の Jira。書き込むのは §6 のテスト用チケットだけ）。
   - 会社の決まりでテスト用ユーザーを作れない場合は、本人のユーザーで行い、下の 4（新ツール）・4b（JTT）の退避と、後片付けの復元を必ず行う。そのときは `result.json` の `notes` に「プロファイル分離なし」と書く。本人のユーザーでは、JTT の計測（§6 の一覧）が本人のふだんの JTT の記録として残るので、§6 の件数の一覧を本人に渡す。
1. テスト用のフォルダ `$GT = "$env:USERPROFILE\gt-agent-test"` を作る（あれば中身を消す。消す前に、そのフォルダが本番の dataDir でないことを config で確かめる）。
2. `$GT\data` を dataDir とし、`tests\fixtures\goals\goals.md` を `$GT\data\goals.md` に写す（G1・G2。G1 に「なぜ」と目印あり、G2 は目印が空）。
3. 前日の daily md が要る手順書では、`tests\fixtures\daily\2026-11-25.md` を `$GT\data\daily\<実施日の前日>.md` に写し、frontmatter の `date:` を同じ日付に直す（日付だけ直し、ほかは変えない）。
4. **新ツールの userData を丸ごと退避する**（Codex 指摘 M-09）：userData（設計 2.1。`config.json`・`state.json`・`logs\` を含む）が既にあれば、フォルダごと `<userData>.agt-backup` に名前を変える（既に `.agt-backup` があれば、前回の後片付けが終わっていないので止めて人間に知らせる）。退避したことと、退避の前の `config.json`・`state.json` の SHA-256 を `$EV\backup.json` に書く（中身は書かない）。
4b. **JTT 側を退避する**（修正2周目 M-09。テスト用プロファイルでも本人のユーザーでも行う）：手順書が JTT の設定（`goalLinkStopEvents`）・停止通知ファイルを変える・JTT で計測する場合（§6 の一覧の手順書と TC-AGT-05・10・11・18）、始める前に次を `$EV\jtt-backup.json` に書く。
   - `goalLinkStopEvents` の値（`tools\jtt-setting-flag.mjs`。`absent`／`true`／`false` だけ）と、JTT の設定ファイルの SHA-256（中身は読まない・表示しない）。
   - 停止通知ファイルの有無・SHA-256・行数・読み取り専用かどうか。あれば `<JTT の userData>\stop-events.jsonl.agt-backup` に写す（停止通知の行は `{v,type,at}` だけで、認証情報を含まない。設計 2.5）。既に `.agt-backup` があれば、前回の後片付けが終わっていないので止めて人間に知らせる。
   - **JTT の設定ファイルの同じフォルダの中のバイト単位の控え**（修正3周目 M-09）：手順書が `goalLinkStopEvents` を変える場合（00a・06・10・22・34 など、元の値が手順書の前提と違うときを含む）、JTT を終了した状態で、`Copy-Item <設定ファイル> <設定ファイル>.agt-backup`（JTT の userData の中。同じフォルダ・同じ利用者の権限のまま）で控えを作り、控えの SHA-256 が元と同じことを `jtt-backup.json` に書く。控えは開かない・表示しない・中身を読まない・evidence など userData の外へ写さない。既に `.agt-backup` があれば止めて人間に知らせる。本人のユーザーで行う場合（プロファイル分離なし）は、控えを作る前に本人の了承を得て `notes` に書く。
     - 理由：元の値が `absent`（項目がない）とき、JTT の画面では `true`／`false` しか選べず、項目のない状態に戻せない。画面で戻すと、JTT が保存のたびに設定ファイル全体を書き直して、ハッシュ値でも元のままかを確かめられない。控えを同じ場所でバイト単位に戻せば、項目の有無まで戻り、SHA-256 の一致で確かめられる（前周の「設定ファイルは写さない」の例外。§6）。
5. 新ツールの config.json（userData の下）を次の内容で作る。
   ```json
   { "dataDir": "<$GT\\data>", "copilot": { "enabled": false, "command": "<agent-tests\\tools\\bin\\copilot-recorder.exe の絶対パス>", "timeoutSec": 60 },
     "morning": { "notify": true }, "evening": { "showAfter": "17:00" }, "stalledGoalDays": 5 }
   ```
   `copilot.enabled` は手順書が true を指示したときだけ true にする。記録用ラッパーは外部に何も送らないので、社内確認の前でも true にしてよい（test-design.md 2.3.0）。**実際の `copilot` コマンドを指定しない。**
6. state.json は作らない（4 で userData ごと退避したので、その日の通知・自動表示をまだしていない状態になる）。手順書が「state.json を消す」と書いたときは、テスト用の userData の state.json だけを消す（退避した `.agt-backup` には触らない）。

### 3.3 新ツールの起動と操作（Playwright ＋ 記録フック）

新ツールと JTT はどちらも Electron アプリ。ソースから、記録フック `tools\agt-hook.cjs` を先に読み込んで起動し、Playwright で画面を操作する。
`tools\agt-lib.mjs` に共通の関数を置いた（未検証。§3.7 の自己確認で確かめてから使う）。

```js
import { launchApp, shot, text, beginCase, check, saveResult, firstShown, windowEvents, intervalsSec, judgments, loopRoots, triggerOf, tickGaps, writesInto } from './tools/agt-lib.mjs';
beginCase('TC-AGT-01', [{ no: 1, name: '①が先頭' }, { no: 2, name: '④の行' } /* 合否基準の表の全行 */]);
const gt = await launchApp({ name: 'gt', appDir: process.env.GT_APP_DIR, evidenceDir: EV });
await gt.tray('朝のブリーフィング');            // トレイのメニュー項目を押す（記録フック経由。OS のトレイは触らない）
const win = await gt.waitWindow(/morning/);    // 開いた画面（Playwright の Page）
await shot(win, EV, '01-morning');             // スクリーンショット
const body = await text(win);                  // 画面の文字（innerText）
check(2, '④の行', '…がある', body, body.includes('…'), ['01-morning.png']);   // 表の # と同じ番号で記録する
await saveResult(EV, 'TC-AGT-01');             // result.json を書く
```

- `check(no, name, expected, actual, pass, evidence)`：`no` は合否基準の表の `#`。`pass` は真偽値だけを受け付ける（渡し忘れると例外）。
- `saveResult` は、`beginCase` に渡した表の行がすべて1回ずつ記録され、すべて `pass: true` のときだけ「合格」を書く。欠け・重複・表にない行があれば「不合格」とし、`notes` に理由を書く。外から指定できる判定は「実施不可」だけ（Codex 指摘 M-08）。
- `beginCase` で前のケースの記録は消える。1つのプロセスで複数の手順書を流しても、前の件の行は残らない。

記録フック（main プロセスの中で動く）が記録するもの。`await gt.rec()` で読み出す。

| 記録 | 中身 | 使い道 |
|---|---|---|
| `hookLoadedAt` | フックが読み込まれた時刻（アプリのコードより前） | 起動からの時間の基準（TC-AGT-10 の手順4） |
| `notifications` | Electron の `Notification.show()` が呼ばれた時刻・番号・タイトル・本文 | 通知を出そうとしたか・何回か |
| `notificationEvents` | 各通知の `show`（OS が表示した）・`click`・`close`・`failed` の時刻と、`source`（`os`＝OS から届いた／`emulated`＝`clickNotification` で出した） | OS が実際に表示したか、実際のクリックが届いたか（TC-AGT-02） |
| `dialogs` | `dialog.showMessageBox*`・`showErrorBox` の呼び出し時刻・タイトル・本文 | エラーや確認のダイアログが出たか |
| `windows` | BrowserWindow ごとの `created`・`loaded`・`show`・`visible`・`closed` の時刻と、ウィンドウ ID、その時点の URL・タイトル・画面の種類（`kind`＝URL のファイル名。`morning`・`evening` など） | どの画面がいつ表示されたか（TC-AGT-05・10・11）。**`created` は URL の読み込みの前に記録されるので `kind` が null**。画面の種類はウィンドウ ID で引く（`windowEvents(windows, kind, since, until, events)`・`firstShown(windows, kind, since)`。`firstShown` は実際の表示の `show`／`visible` だけを拾い、`loaded` は数えない。修正2周目 M-01・M-08） |
| `power` | powerMonitor の `unlock-screen`・`lock-screen`・`resume`・`suspend` を受け取った時刻と `source`（`os`／`emulated`） | 契機が実際の OS から届いたか（TC-AGT-02） |
| `idleQueries` | `powerMonitor.getSystemIdleTime()` が呼ばれた時刻と値 | 朝の通知をまだ出していない日の1分ごとの処理（tick）が走った時刻（設計 5.1.1・実装ガイド S10）。ロック解除の経路からの通知と tick からの通知を見分ける（TC-AGT-02。修正2周目 M-05） |
| `fileAccess` | 名前に `stop-events` を含むファイルの `stat`・読み取り・`open` の時刻（ファイル名と親フォルダ名だけ）と `origin`（下） | 起動時と1分ごとの判定が実際に走った時刻と契機（設計 3.1.2。TC-AGT-10。修正2周目 M-01、修正3周目 M-01） |
| `fileWrites` | `writeFile`・`appendFile`・`copyFile`・`rename`（同期・コールバック・Promise のどれも。`rename`・`copyFile` は移動先・写し先も `to` に残す）、書き込みモードの `open`（文字のフラグ `w`・`a`・`+` と、数値のフラグ `O_WRONLY`・`O_RDWR`・`O_APPEND`・`O_CREAT`・`O_TRUNC`）、`createWriteStream` の時刻・ファイル名・親フォルダ名・成否・エラーコード・`origin`。fd・FileHandle への書き込み（`fs.write`・`handle.write`）は記録しない（開いた `open` は残る） | 書き込みを試みて失敗したこと（TC-AGT-06 の #7＝JTT の停止通知、TC-AGT-22 の #3＝新ツールの日次 md の保存）、書き込みがないこと（TC-AGT-31 の reports）。フォルダへの書き込みは `writesInto(fileWrites, <フォルダ名>, { since, until, file })` で、親フォルダか移動先・写し先が合うものを数える（修正3周目 N3-2。前周は `rename` の移動元だけを記録し、数値のフラグの `open` を読み取りに分けていたため、reports の外からの移動や数値のフラグでの作成を拾えなかった） |
| `origin`（`fileAccess`・`fileWrites` の各記録） | 読み書きが `setTimeout`・`setInterval` のコールバックの中（`await` の後・その中で予約したタイマーを含む）で起きたなら、そのタイマーの `timerId`・`kind`（`timeout`／`interval`）・`delayMs`・`armedAt`・`parentId`（予約したときに動いていたタイマー。なければ null）・`rootId`（予約のつながりの先頭）。タイマーの外（起動の処理・IPC・powerMonitor のイベントなど）なら `null` | 判定の契機（起動時か1分ごとの処理か）を、記録の上で見分ける（TC-AGT-10 #5。`judgments`・`loopRoots`・`triggerOf`。修正3周目 M-01） |
| `timerTicks` | 待ちが 30 秒以上のタイマーが発火した時刻・`timerId`・`kind`・`delayMs`・`parentId`・`rootId`（最大 50000 件。超えた分は `timerTicksDropped` に数だけ） | 1分ごとの処理のタイマーのつながり（`loopRoots`）と、それが夜間・週末も動き続けたこと（`tickGaps`。TC-AGT-10 #2・#5、TC-AGT-31 #7。修正3周目 M-01・M-03） |
| `trayLabels` | トレイのコンテキストメニューの項目名（入れ子も平らにして） | メニューの項目の確認、`tray(label)` での操作 |
| `openWindows` | 今開いているウィンドウの ID・タイトル・URL・表示中か | 画面が開いているか |

- `gt.clickNotification(i)` は、i 番目（0 始まり）に出た通知のクリックの代わりに、その通知の `click` イベントを出す（`source: 'emulated'`）。OS の通知のクリックの確かめには使わない（§3.9）。
- `gt.power('unlock-screen')` は、main プロセスの `powerMonitor` に同じ名前のイベントを出す（`source: 'emulated'`）。実際にロック・解除はしない。OS のロック解除の確かめには使わない（§3.9）。
- `idleQueries`・`fileAccess`・`fileWrites`・`origin`・`timerTicks` は、main プロセスの `powerMonitor`・`fs`・`setTimeout`／`setInterval`（`globalThis` と `require('timers')`）の関数を包んで記録する（元の関数をそのまま呼ぶ。`origin` は Node の `AsyncLocalStorage` で、タイマーのコールバックの中にいることを伝える）。アプリがこれ以外の手段（ワーカー・子プロセス・renderer・`timers/promises`）で同じ処理をしている場合は記録されない（`origin` は null になる）。ファイルの読み書きとタイマーの記録は、Electron なしで `node tools\hook-selftest.cjs` で確かめられる（electron を代役に差し替えて、移動先・数値のフラグ・書き込みのストリーム・写し・タイマーの由来の記録を一時フォルダで確かめる。§3.7 の 00a (0)）。そのため、手順書はこれらを使う前に「記録が取れていること」の対照（例：TC-AGT-10 の手順2 の前の1分ごとの stat、TC-AGT-06 の手順2 の追記の成功）を合否の前提に入れる。対照が取れなければ「実施不可（道具）」とする（推測で合格にしない）。
- 画面の色・太字の確認は `win.evaluate` で `getComputedStyle` を読む（`agt-lib.mjs` の `styles(win, selector)`）。
- 起動するときの環境変数：`GT_RECORDER_DIR=$EV\recorder`（記録用ラッパーのログの置き場所。手順書ごとに分ける）。
- インストール版（パッケージ済みのアプリ）では `-r` が効かないため、環境変数 `NODE_OPTIONS=--require <agt-hook.cjs の絶対パス>` をつけて `_electron.launch({ executablePath })` で起動する。パッケージの設定（Electron の fuse）で `NODE_OPTIONS` が無効なら、その手順書は「実施不可（道具）」とする。これが働くかは TC-AGT-00d で先に確かめる。

### 3.4 JTT の起動と操作、Jira・TimeTracker AX・停止通知の確認

- JTT も `launchApp({ name: 'jtt', appDir: process.env.JTT_APP_DIR, ... })` で、同じ記録フックつきで起動する。計測の開始は、テスト用チケットの Jira の URL を `Set-Clipboard` でクリップボードに入れ、開始ポップアップのボタンを押す。ボタンの名前は JTT のソース（S0a の照合記録）で確かめて手順書の実行メモに書く。
- 停止通知ファイル：`$env:APPDATA\<JTT_APP_DIR_NAME>\stop-events.jsonl`（設計 2.1・2.5。名前は S3 で確かめた値）。**操作ごとに前後を `tools\stop-lines.mjs snap` で取り、`diff` で差分を出す**（最後の1行だけを見ない。Codex 指摘 M-11）。行の中身は `{v,type,at}` だけで、認証情報を含まない。
- JTT の設定ファイルは**開かない・中身を表示しない**。同一性は `Get-FileHash -Algorithm SHA256` のハッシュ値だけで記録する。例外は、真偽値の項目1つの値だけを出す `tools\jtt-setting-flag.mjs`（`goalLinkStopEvents` の確認。ほかのキー・値は出さない）。
- Jira の worklog の確認は `tools\jira-worklogs.mjs <キー> --out <file>`。共有モジュール `@jtt/jira-client`（`$JTT_FEATURE_DIR\shared\jira-client`。β で JTT の変更を本線に入れた後は、本線の JTT のソースを `JTT_FEATURE_DIR` に指定する）の `readJiraConnection()` と読み取りのメソッドだけを使い、指定チケットの当日の本人の worklog の「開始時刻・秒数」と件数だけを出す。接続設定・トークン・利用者の ID は出力しない。共有モジュールができる S3 の中で、最初に使う TC-AGT-06 の前に TC-AGT-00a で確かめる（本線版の JTT で計測した worklog も、Jira 側の記録なのでこの道具で同じように読める）。
- **TimeTracker AX の記録の確認（共通の手順。Codex 指摘 M-11）**：
  1. 前提（人間）：本人が、テスト用のブラウザのプロファイル（`$env:TTAX_PROFILE_DIR`。ふだんのブラウザとは別のフォルダ）で TimeTracker AX に事前にログインしておく。ログインの操作・認証情報の入力はエージェントにさせない。
  2. 前提（S3 で1回）：本人とエージェントで、当日の記録の画面の URL（`{date}` を含む形）と、1件の記録の行のセレクタ、ログイン画面の目印を `tools\ttax.config.json` に書く（Git に入れない）。
  3. 確かめるとき：`node tools\ttax-records.mjs <キー> --evidence $EV --name <名前>` を、**操作の前と後の両方で**流す。チケットのキーを含む行の件数・行の文字・スクリーンショットが `<名前>.json`・`<名前>.png` に残る。合否は前後の件数の差で判定する。ログイン画面が出たら「実施不可」。

### 3.5 記録用ラッパー（copilot-recorder.exe）

test-design.md 2.3.0 の「記録用ラッパー」を、`shell:false` で直接起動できる exe として作る（`.cmd`・`.ps1` は `shell:false` では起動できないため）。

```powershell
Add-Type -Path agent-tests\tools\CopilotRecorder.cs -OutputAssembly agent-tests\tools\bin\copilot-recorder.exe -OutputType ConsoleApplication
```

- 受け取った引数・作業フォルダ（cwd）・作業フォルダのファイル一覧（名前・バイト数・SHA-256）・`-p` のプロンプト・自分の PID と親プロセスの PID・開始と終了の時刻を、`%GT_RECORDER_DIR%\log\<連番>\` に書く（`info.json` の `startedAt`、`finishedAt.txt`）。
- 返す文と待ち時間は `%GT_RECORDER_DIR%\settings.json` で決める：`{ "delaySec": 0, "rules": [ { "label": "daily", "contains": "<プロンプトに含まれる文字列>", "file": "<返す文のファイル>", "delaySec": 30, "exitCode": 0, "stderr": "<標準エラーに書く文>" } ], "default": "<ファイル>" }`。上から最初に当たった規則を使う。用途の見分けには、dataDir\prompts\ の各テンプレートの見出しの文字列を `contains` に書く。`label`・`stderr` は任意（当たった規則の `label` は `response.json` に残る）。
- 返す文の見本は `tests\fixtures\copilot\`（`daily-output-ok.md`・`stuck-draft-ok.txt`・`goals-extract-ok.md` など）を使う。
- 外部への通信はしない。ログはローカルの `$EV\recorder\` にだけ書く。

### 3.6 時刻の条件

- `evening.showAfter` は「実施した時刻＋数分」（`HH:MM`）に書き換えて使い、後片付けで元に戻す（test-design.md 2.3.0）。OS の時計は変えない。
- 曜日の条件がある β の手順書（TC-AGT-29）は、`beta.weeklyAdvice.day` を実施日の曜日（または前後の曜日）に書き換えて条件を作る。「同じ ISO 週の別の日に導線を出した」状態は、テスト用の userData の state.json の `weeklyEntryShownDate` に同じ週の**過去の**日付を書いて作る（OS の時計は変えない）。そのため TC-AGT-29 は月曜日には行わない（同じ週に過去の日がない。修正2周目 M-02）。
- 週をまたぐ実際の運用（TC-AGT-31 の手順6）は、木曜から翌週の水曜までの7日間、新ツールを起動したままにして、日曜→月曜を通す（OS の時計は変えない。起動し直していないことは `hookLoadedAt` で確かめる）。
- 「60秒以内」などの時間は、記録フックと Playwright の時刻（`Date.now()`）の差で計る。人の操作の速さは計らない（人の所要時間は TC-MAN-26）。
- 日付の変わり目が要る手順（TC-AGT-02 の手順B）は、実施日の 23:50 から翌日 0:10 の間に行う。

### 3.7 道具の自己確認（TC-AGT-00a〜00d）

自己確認は、**道具の準備（ビルド・テスト用プロファイル・隔離環境の用意）をステップの前に済ませ、自己確認そのものは、そのステップで自己確認に要る成果物（画面・保存の配線・インストーラ）を作り、そのステップの自動テストが通った後、そのステップの最初の TC-AGT の前に流す**（修正2周目 M-07。自己確認が、まだ作っていない画面やインストーラを要求しないようにした）。道具を直したときもやり直す。不合格なら、その道具を使う手順書はすべて「実施不可（道具）」とする。
自己確認も `beginCase`・`check`・`saveResult` で記録し、`evidence/<実施日>/TC-AGT-00x/result.json` に残す。各項目は「実際に使う操作と観測を1回ずつ」確かめる（Codex 指摘 M-07・M-08）。

| ID | 準備（ステップの前） | 自己確認を流すとき（implementation-guide-sonnet.md §2） | 対象 | 確かめること |
|---|---|---|---|---|
| TC-AGT-00a | S3 の前：`agent-tests/` で `npm install`、テスト用プロファイル（§3.2 の手順0）、`tools\ttax.config.json`（§3.4） | S3 の中：JTT の feature ブランチに3点の変更（共有モジュールを含む）を入れた後、TC-AGT-06 の前 | JTT・Jira・TimeTracker AX・停止通知の道具、記録フックのファイル・タイマーの記録 | (0) **記録フックの単体の確かめ**（修正3周目 N3-2・M-01）：`node tools\hook-selftest.cjs --out $EV\hook-selftest.json` が `ok: true`（`rename`・`copyFile` の移動先、数値のフラグの `open`、`createWriteStream`、失敗の記録、読み取りだけの `open` を数えないこと、タイマーの外・即時のタイマー・予約し直すタイマー・`setInterval`・`await` の後・`setImmediate` の `origin`、タイマーの振る舞いを変えないこと。`ok: false` なら、記録フックを使う手順書はすべて実施不可（道具）） (1) `$JTT_MAIN` と `$JTT_FEATURE` のそれぞれを §3.4 の方法で起動でき、`rec()` の `windows` と `trayLabels`（またはウィンドウの一覧）が取れる (2) `jira-worklogs.mjs` がテスト用チケットで `ok: true` を返し、出力に `baseUrl`・`token`・`auth`・`accountId` の文字がない (3) `ttax-records.mjs` が当日の記録の画面に到達して `ok: true` を返す（ログイン画面なら不合格） (4) `stop-lines.mjs` の `snap`／`diff` が、手で1行足したテスト用の写し（`$EV\copy.jsonl`。本物のファイルではない）で `added` に1行を出す (5) `jtt-setting-flag.mjs` が、テスト用に作った JSON（`{"a":{"b":true},"c":"x"}`）で `a.b` は `true`、`c` は `not-boolean` を返し、`x` を出さない (6) `$JTT_FEATURE` を記録フックつきで起動し、テスト用の写しではなく JTT 自身が書く経路を1回通す：`goalLinkStopEvents` を有効にして計測を 20 秒して止め、`rec().fileWrites` に停止通知ファイルへの追記（`ok: true`）が記録される（記録されなければ、TC-AGT-06 の #7 は判定できないので実施不可。この計測は §6 の TC-AGT-00a の1件） (7) **(6) で変えた JTT 側を元に戻して照合する**（修正3周目 M-09・N3-1。直後の TC-AGT-06 の #1 は「未設定か無効」が前提のため）：§3.2 の 4b を 00a の始めに行っておき、(6) の後に JTT を終了して §6 の「JTT 側の後片付け」をする（設定ファイルを同じフォルダの控えでバイト単位に戻す、停止通知ファイルを `.agt-backup` で置き換える・なかったなら消す、読み取り専用の属性を戻す）。続けて、`jtt-setting-flag.mjs` の値・設定ファイルの SHA-256・停止通知ファイルの有無・SHA-256・行数・属性が、すべて `jtt-backup.json` と同じことを `$EV\00a-restore.json` に書き、`.agt-backup` の控えが2つとも消えたことを確かめる。1つでも合わなければ 00a を不合格とし、TC-AGT-06 を始めない（人間に知らせる） |
| TC-AGT-00b | S11 の前：記録用ラッパーのビルド（§3.5）、テスト用の dataDir と config（§3.2） | S11 の中：夕の画面と IPC（`evening:*`・`daily:*`）の配線を作り、S11 の自動テストが通った後、TC-AGT-10 の前 | 新ツールの起動・記録フック・画面・結果の記録 | (1) 新ツールを §3.3 の方法で起動し、`trayLabels` に設計 1.5 の α のトレイ項目（朝のブリーフィング・夕の記録・記録を表示・目標の取り込み・記録フォルダを開く・config.json を開く・終了）がそろう（S11 の時点で未実装の画面の項目は、項目があることだけを見る） (2) `gt.tray('夕の記録')` で夕の画面が開き、`windows` に**同じウィンドウ ID** の `created`（`kind` は null でよい）と、`kind: 'evening'` の `show`（または `visible`）が記録され、`windowEvents(windows, 'evening')` がその ID の `created` も返す。スクリーンショットが保存できる (3) `gt.notifyFromMain('agt-self-check')`（main プロセスの `new Notification({title}).show()`。renderer の `Notification` ではない）が `notifications` に記録され、`notificationEvents` に `show` が来る（来なければ OS の通知が働いていない。TC-AGT-02 は実施不可） (3b) **実際のクリック**：(3) の通知を、人間が1回クリックする（§3.9）。`notificationEvents` にその通知の `click` が `source: 'os'` で記録される（記録されなければ TC-AGT-02 の #6 は実施不可） (4) `gt.dialogFromMain('agt-self-check')` が `dialogs` に記録される (5) `gt.power('unlock-screen')` が `power` に `source: 'emulated'` で記録される (5b) **実際のロック解除**：エージェントが PC をロックし、人間が解除する（§3.9）。`power` に `unlock-screen` が `source: 'os'` で記録される (5c) `evening.showAfter` を実施時刻より前にし、当日の停止がない停止通知ファイル（テスト用の写しを JTT の userData に置く。§3.2 の 4b で退避した後）で新ツールを起動して 130 秒待つ間に、`fileAccess` に停止通知ファイルの記録が起動直後と1分ごとに合わせて3件以上あり、間隔（`intervalsSec`。2 秒以内に続くものは1件にまとめる）が 55〜65 秒（来なければ TC-AGT-10 の #2・#5 は実施不可） (5d) **契機の記録**（修正3周目 M-01）：(5c) の `rec()` で、`loopRoots(timerTicks)` が1件以上あり、`judgments(fileAccess)` のうち 55〜65 秒ごとに続く判定の記録の `triggerOf` がすべて `periodic`（1分ごとの処理の読み取りに `origin` が付く）。違えば、契機を記録で見分けられないので TC-AGT-10 の #5 (c) は実施不可（道具）。起動直後の1件目の `triggerOf` は参考に `notes` に書くだけにする（アプリの合否は TC-AGT-10 で判定し、自己確認では判定しない）。`idleQueries` は、朝の通知をまだ出していない日の tick でしか呼ばれない（日中は起動時の判定で通知が済む）ので、ここでは確かめず、TC-AGT-02 の手順4 の中で確かめる (6) **わざと失敗させる確認**：別の evidence フォルダで、(a) 2行の表で1行だけ記録して `saveResult` → 「不合格」と「欠けている：#2」 (b) 1行を `pass: false` で記録 → 「不合格」 (c) `verdict: '合格'` を渡す → 例外 (d) `pass` を渡し忘れる → 例外 (e) 2件目の `beginCase` の後、1件目の行が残っていない。どれも期待どおりなら合格 |
| TC-AGT-00c | S11 の前：00b と同じ | S11 の中：00b の後、TC-AGT-10 の前 | 記録用ラッパー | `copilot.enabled: true` にして夕を記録すると、`$EV\recorder\log\1\` に引数・ファイル一覧・プロンプト・`response.json`（当たった規則の `label`）が書かれ、settings.json の返す文で日次生成の結果が出る。`stderr` を指定した規則では、その文が標準エラーに出る（新ツールの app.log ではなく、ラッパーを手で起動した `2>` の出力で確かめる） |
| TC-AGT-00d | S15 の前：§3.8 の隔離環境の用意。β では S17 の前にも | S15 の中：一括インストーラを作り、TC-AGT-23 の「インストーラの操作」の欄を書き足し、`npm run test:alpha` が src に対して通った後、TC-AGT-23 の前。β では S17 の中：β 配布用のインストーラと TC-AGT-34 の欄ができた後、TC-AGT-34 の前 | 配布物・インストール版・隔離環境 | (1) インストール版の新ツールを `NODE_OPTIONS` つきで起動し、`rec()` が取れる（取れなければ TC-AGT-07・23・33・34 は実施不可） (2) §3.8 の隔離環境を作って中で PowerShell を実行でき、終わったら破棄できる (3) `canary.mjs selftest` が `ok: true`（§3.8 の探せる形すべての陽性対照が見つかり、陰性対照が0件）で、出力に合成値そのものが出ない。`canary.mjs scan` に存在しないパスを1つ混ぜると `ok: false`・終了コード 1 になり、`missing` にそのパスが出る (4) インストーラの操作（サイレント実行の引数か UI Automation）が、そのステップで書き足したとおりに動き、終了コードとインストールのログが取れる |

- β の版でも、S17 の中（β のトレイ項目と β 配布用のインストーラを作った後、TC-AGT-34 の前）に 00b と 00d を流し直す（β のトレイ項目は、β の版の 00b (1) で確かめる）。

### 3.8 隔離した検証用の環境と合成の識別値（Codex 指摘 M-04・M-09）

- **隔離環境**：Windows Sandbox（`.wsb` の `LogonCommand` でエージェントの PowerShell を動かす）か、検証用の VM。本人の環境とファイル・userData・JTT の設定を共有しない。終わったら破棄する（Windows Sandbox なら閉じれば消える）。
- 使う手順書：TC-AGT-08 の手順5（認証情報の複製）、TC-AGT-23 の手順6〜8（インストーラの認証情報の非生成）、TC-AGT-34（オプトインの配布）。
- **合成の識別値（カナリア）**：本人の認証情報は使わない。隔離環境の中で `node tools\canary.mjs new $AGT\canary.json` で合成値を作り、隔離環境の JTT の接続設定に、JTT の画面から「トークン」＝合成値 `token`、「接続先」＝`https://<合成値 urlPart>.example.invalid` として入れる（つながらない値。外には何も送られない）。
- その後の操作（新ツールの起動・インストール）の後に `node tools\canary.mjs scan $AGT\canary.json --list <調べるファイルの一覧.json> --out <file>` で、合成値が写っていないかを調べる。出力はファイルのパス・形・件数だけで、値は出さない。JTT 自身の設定ファイル（合成値を入れた場所）は一覧から外し、外したパスを `notes` に書く。
  - **探せる形**（修正2周目 M-04）：そのまま（UTF-8）、URL エンコード、UTF-16LE、Base64・URL-safe の Base64・UTF-16LE の Base64（値の前に任意の文字が付いた全体＝設定全体などを Base64 にした場合も、前置きの長さによらず見つける）。`new` が作るトークンの末尾には、URL エンコードと URL-safe の Base64 で必ず変わる文字（`~`×8・`?`×8・`+/=`）を付ける（修正3周目 M-04。前は英数字と `-_` だけで、URL エンコードしても変わらず、URL-safe の Base64 も通常の Base64 と同じになることがあり、その形を別に探せているかを確かめられなかった）。接続先の `urlPart` はホスト名に使うので英数字のままで、その URL エンコードの形は plain と同じ針で探す（`new` の出力の `distinctForms` に、形ごとに変わるかどうかが出る）。これ以外の形（暗号化・圧縮・ハッシュ・16進・値を分けて保存）は検出できない（test-design.md 1.1 の「現行の手順で検出できない条件」）。
  - **走査漏れは失敗**：一覧のファイルが1つでも見つからない・読めない場合、`scan` は `ok: false`（終了コード 1）を返し、`missing`・`unreadable` にパスを出す。手順書は `ok: true` を合格の条件に入れる（黙って飛ばした結果で合格にしない）。見つからなかった場合は、一覧を取り直してやり直し、続けて起きれば「実施不可」とする。
  - **陽性対照**：同じ環境・同じ `canary.json` で、`scan` の直前に `node tools\canary.mjs selftest $AGT\canary.json $AGT\canary-selftest --out <file>` を流す。次の2つが両方通ったとき `ok: true`。`ok: false` なら、その手順書の検査は「実施不可（道具）」。
    - (A) **固定の合成値**（`canary.mjs` の `FIXED`。どの変換でもバイト列が実際に変わる文字を含む）で、探せる形ごとの対照のファイルを作り、各ファイルが**その形の探し方でだけ**見つかること（URL エンコードのファイルは plain では見つからず url で見つかる、URL-safe の Base64 のファイルは通常の Base64 では見つからず base64url で見つかる、UTF-16LE・UTF-16LE の Base64 のファイルは plain・通常の Base64 では見つからない）、Base64 の3つの形で前置きの剰余 0・1・2 がすべて使われたこと、変換で値が変わらない形がないこと（`distinctForms`）、陰性対照が0件（修正3周目 M-04）。
    - (B) **渡した `canary.json` の値**で、探せる形のすべてで合成値を埋めた対照のファイル（設定全体の Base64 を前置きの長さ3通りで含む）と陰性対照を作り、すべて見つかって陰性対照が0件。
- 合成値は秘密ではないが、`canary.json` は証拠に入れない（SHA-256 だけを `hashes.json` に残す）。

### 3.9 人間が行う操作（OS の操作の例外。Codex 指摘 M-05）

会社環境で、エージェントに実行させられない・させてはいけない OS の操作は、その操作に限って人間が行う。エージェントは手順の中で人間に頼み、終わるまで待ち、`rec()` と画面で結果を観測して判定する。人間は判定しない。

| 操作 | 理由 | 使う手順書 |
|---|---|---|
| PC のロック解除（パスワード・PIN・生体認証の入力） | 認証情報の入力をエージェントにさせない | TC-AGT-02 の手順B、TC-AGT-00b の (5b)、TC-AGT-31 の手順6（平日の朝） |
| Windows の通知（トースト）のクリック | OS の通知の領域は Playwright の操作の外。UI Automation が会社環境で使えない場合がある | TC-AGT-02 の手順C、TC-AGT-00b の (3b) |
| 管理者権限の PowerShell の起動と、ファイアウォールの規則の作成・削除 | 管理者の権限をエージェントに渡さない | TC-AGT-18 の実行A |
| TimeTracker AX・テスト用ブラウザへのログイン | 認証情報の入力をエージェントにさせない | §3.4 |

- PC のロック（`rundll32.exe user32.dll,LockWorkStation`）は、エージェントが行ってよい（認証情報が要らない）。
- 人間が操作した時刻（ロック解除を押した時刻など）は、エージェントが人間に聞いて `timing.json` に書く。合否は `rec()` の時刻で判定し、人間の申告は照合の参考にだけ使う。

---

## 4. 証拠の置き場所と形式

- 置き場所：`agent-tests/evidence/<実施日 YYYY-MM-DD>/<TC-AGT-nn>/`（`$EV`）。このフォルダは Git に入れない（`.gitignore`）。テスト用チケットのキーや作業時間が写るため。
- 中身：
  - `result.json`：`{ "id": "TC-AGT-nn", "date": "YYYY-MM-DD", "startedAt": "...", "finishedAt": "...", "verdict": "合格|不合格|実施不可", "expectedRows": [ { "no": 1, "name": "..." } ], "complete": true, "checks": [ { "no": 1, "name": "...", "expected": "...", "actual": "...", "pass": true, "evidence": ["01-morning.png"] } ], "notes": "..." }`。合否基準の表の行ごとに1件。`complete` は表の行がそろっていたか。
  - スクリーンショット：`<手順の番号2桁>-<内容>.png`。
  - 記録フックの記録：`rec.json`（`gt.rec()` の内容）。
  - 記録用ラッパーのログ：`recorder\log\<連番>\`。
  - 生成・変更されたファイルの写し：`files\`（daily md・goals.draft.md・weekly md・reports など。テスト用 dataDir のものだけ）。
  - ハッシュ値：`hashes.json`（ファイルのパスと SHA-256 だけ。中身は書かない）。
  - 退避の記録：`backup.json`（§3.2 の 4）。
- 書かないもの：認証情報、トークン、JTT の設定ファイルの中身、本番 dataDir の内容、他人の名前。画面に写り込んだ場合はその画像を残さず、`notes` に「写り込みのため削除」と書いて「実施不可」とする。

## 5. 結果の記録方法

1. エージェントは1件終えるごとに `results/<実施日>.md` に1行追記する（なければ `results/TEMPLATE.md` を写して作る）。
2. 人間は、各行の証拠（`result.json` と画像）を開き、`complete` が true であること、`checks` の行が手順書の合否基準の表と同じ行数であること、各行の `actual` が証拠と合っていることを見て、「確認」の列に確認日と ○／× を書く。× のときはその理由を備考に書き、その手順書を「不合格」として扱う。
3. 全件の結果は、ステップの完了条件（implementation-guide-sonnet.md §2）の判定に使う。

## 6. 安全上の決まり

- 本番の dataDir・本番の goals.md・本番の daily md を使わない、開かない（人間テストの TC-MAN-25〜28 は別）。
- 実際の Copilot CLI を呼ばない（`copilot.command` は常に記録用ラッパー）。
- **外部への書き込みは、次の「書き込んでよい範囲」だけ**（Codex 指摘 M-09）。それ以外の外部に送る操作をしない。
  - 書き込んでよい範囲：次の表の手順書で、JTT が通常の計測として行う、テスト用チケット（§3.1。本人が担当し、テスト用だと分かる要約のもの）への本人の worklog の登録と、それに伴う TimeTracker AX の記録。件数は表の「上限」まで。新ツールは外部に書き込まない（要件 F6・F7）。
  - 表にない手順書では JTT で計測しない。前提に当日の worklog が要る手順書（TC-AGT-13・15・24 など）は、本人が事前にテスト用チケットで用意した worklog か、当日すでにある worklog を使う（エージェントは作らない）。
  - 上限を超えそうになったら（やり直しを含む）、その前に止めて人間に知らせ、本人が認めた件数だけを足して `notes` に書く（修正2周目 M-09。手順書と許可の範囲をそろえた）。

    | 手順書 | 計測の回数（＝worklog・AX の記録の件数の上限） | どこで |
    |---|---:|---|
    | TC-AGT-00a | 1（(6)） | テスト用プロファイル |
    | TC-AGT-05 | 3（手順2） | テスト用プロファイル |
    | TC-AGT-06 | 4（手順0〜3） | テスト用プロファイル |
    | TC-AGT-10 | 4（手順1〜4） | テスト用プロファイル |
    | TC-AGT-12 | 3（前提の worklog を JTT で作る場合だけ） | テスト用プロファイル |
    | TC-AGT-22 | 3（手順1〜3） | テスト用プロファイル |
    | TC-AGT-34 | 2（環境 A・B の各1） | 検証用の環境 A・B（テスト用の接続設定） |

  - 件数の記録：エージェントは、増やした worklog と TimeTracker AX の記録の件数（チケットのキー・開始時刻・秒数）を `notes` に書く。
  - 復元：エージェントは Jira と TimeTracker AX の記録を消さない（書き込み・削除の操作をさせない）。テスト用の記録を消すかどうかは本人が決め、消す場合は本人が Jira と TimeTracker AX の画面で `notes` の一覧を見て消す。
- JTT の設定ファイル・Jira の認証情報を表示・複製・編集しない。手順書が「つながらない値に変える」と指示した場合も、JTT の画面の操作で行い、元の値は JTT の画面で戻す（ファイルを直接書き換えない）。認証情報の複製の検査は、§3.8 の合成値で行う。
  - 例外は1つだけ（修正3周目 M-09）：§3.2 の 4b の「同じフォルダの中のバイト単位の控え」（`<設定ファイル>.agt-backup`）。JTT を終了した状態で `Copy-Item` で作り・戻し、開かない・表示しない・中身を読まない・userData の外へ写さない。戻した後に SHA-256 が `jtt-backup.json` と同じことを確かめ、控えを消して、消えたことを確かめる。
- 後片付け：起動したアプリをすべて終了し、テスト用の userData を消してから `<userData>.agt-backup` を元の名前に戻す（戻した後の `config.json`・`state.json` の SHA-256 が `backup.json` と同じことを確かめる）。`evening.showAfter` などの書き換えを戻す。後片付けの結果も `result.json` の `notes` に書く。
- JTT 側の後片付け（§3.2 の 4b を行った場合。修正2周目 M-09、修正3周目 M-09）：JTT を終了し（`Get-Process` で JTT がないことを確かめる。起動中に戻すと JTT が上書きするため）、次の順に戻す。
  1. 停止通知ファイルを `stop-events.jsonl.agt-backup` で置き換え（退避の前になかった場合は消し）、読み取り専用の属性も元に戻す。有無・SHA-256・行数・属性が `jtt-backup.json` と同じことを確かめてから `.agt-backup` を消す。
  2. 設定ファイルの控え（`<設定ファイル>.agt-backup`）を作っていれば、`Copy-Item -Force` で設定ファイルに戻し、SHA-256 が `jtt-backup.json` の元の値と同じこと、`jtt-setting-flag.mjs` の値が元の値（**`absent` を含む**。項目の有無まで戻る）と同じことを確かめてから、控えを消して消えたことを確かめる。
  3. 控えを作っていない場合（本人の了承が得られなかったなど）は、`goalLinkStopEvents` を JTT の画面で元の値に戻す。元が `absent` の場合は画面では戻せないので `false`（設計 3.1.1 の既定値で、振る舞いは同じ）にし、`notes` に「元は項目なし、`false` で残した」と書いて本人に知らせる。設定ファイルの SHA-256 は前後を `notes` に書く（変わっていれば、本人が JTT の画面で接続設定が元のままかを確かめる。エージェントはファイルを開かない）。
  - どれかが合わなければ、その手順書の判定とは別に `notes` に「JTT の復元が未了」と書いて人間に知らせ、次の手順書を始めない。続けて JTT 側を変える手順書を流す場合（00a の後の TC-AGT-06 など）も、手順書ごとにこの後片付けをして照合してから、次の手順書の 4b をやり直す（修正3周目 N3-1）。

---

## 7. 手順書の一覧

| ID | 元の TC-MAN | 内容 | 段階・ステップ | A 分（自動テストに移した部分） | ファイル |
|---|---|---|---|---|---|
| TC-AGT-01 | TC-MAN-01 | 朝の画面の表示順と「なぜ」 | α・S13 | TC-MOR-13 | TC-AGT-01_TC-MAN-01_morning-view.md |
| TC-AGT-02 | TC-MAN-02 | 朝の通知 | α・S13 | （なし。判定ロジックは既存の TC-SCH-01・02） | TC-AGT-02_TC-MAN-02_morning-notify.md |
| TC-AGT-03 | TC-MAN-03 | 前回の if-then の書き換え・取り下げと保存 | α・S13 | TC-MOR-14 | TC-AGT-03_TC-MAN-03_morning-rewrite.md |
| TC-AGT-04 | TC-MAN-04 | 止まっている目標の表示 | α・S13 | TC-STL-03 | TC-AGT-04_TC-MAN-04_stalled-goals.md |
| TC-AGT-05 | TC-MAN-05 | 日中に通知やポップアップを出さない | α・S13 | （なし。既存の TC-SCH-03） | TC-AGT-05_TC-MAN-05_daytime-quiet.md |
| TC-AGT-06 | TC-MAN-06 | JTT の計測の回帰確認と停止通知 | α・S3 | （なし） | TC-AGT-06_TC-MAN-06_jtt-regression.md |
| TC-AGT-07 | TC-MAN-07 | Jira クライアントの共有モジュール | α・S15 | TC-STA-10 | TC-AGT-07_TC-MAN-07_shared-jira-client.md |
| TC-AGT-08 | TC-MAN-08 | JTT の認証・接続設定の読み取り参照 | α・S15 | （なし。既存の TC-CON-01・TC-CFG-03） | TC-AGT-08_TC-MAN-08_jtt-connection.md |
| TC-AGT-09 | TC-MAN-09 | JTT 側の変更を feature ブランチだけに置く | α・S3 | （なし） | TC-AGT-09_TC-MAN-09_feature-branch-only.md |
| TC-AGT-10 | TC-MAN-10 | 夕の自動表示と追記 | α・S11 | TC-STP-06、TC-DGN-16 | TC-AGT-10_TC-MAN-10_evening-autoshow.md |
| TC-AGT-11 | TC-MAN-11 | 停止通知がないときのトレイからの手動表示 | α・S11 | （なし。既存の TC-STP-05） | TC-AGT-11_TC-MAN-11_evening-manual-open.md |
| TC-AGT-12 | TC-MAN-12 | 夕の3問の画面 | α・S13（朝の確定を前提にするため） | （なし。既存の TC-EVE-01〜04） | TC-AGT-12_TC-MAN-12_evening-questions.md |
| TC-AGT-13 | TC-MAN-13 | 仮案を裏で作り、待たせない | α・S11 | TC-STK-08 | TC-AGT-13_TC-MAN-13_stuck-draft-nowait.md |
| TC-AGT-14 | TC-MAN-14 | 全問スキップしても警告しない | α・S11 | TC-DGN-17（60秒の計測は TC-MAN-26 へ） | TC-AGT-14_TC-MAN-14_skip-all.md |
| TC-AGT-15 | TC-MAN-15 | 生成結果の画面 | α・S11 | TC-DGN-18 | TC-AGT-15_TC-MAN-15_result-view.md |
| TC-AGT-16 | TC-MAN-16 | 生成の失敗と無効化中の表示 | α・S14（F1 の画面を前提にするため） | TC-DGN-19 | TC-AGT-16_TC-MAN-16_generate-failure.md |
| TC-AGT-17 | TC-MAN-17 | 生成を待たずに閉じても後で結果を見られる | α・S11 | TC-DGN-20 | TC-AGT-17_TC-MAN-17_close-before-done.md |
| TC-AGT-18 | TC-MAN-18 | Jira の取得失敗と JTT の設定が読めないとき | α・S13（朝の画面を前提にするため） | （なし。既存の TC-MOR-10・TC-EVE-11・TC-CON-02） | TC-AGT-18_TC-MAN-18_jira-failure.md |
| TC-AGT-19 | TC-MAN-19 | goals.md がないとき | α・S13 | TC-DGN-21 | TC-AGT-19_TC-MAN-19_no-goals.md |
| TC-AGT-20 | TC-MAN-20 | 目標の取り込み（F1） | α・S14 | TC-GIM-06 | TC-AGT-20_TC-MAN-20_goals-import.md |
| TC-AGT-21 | TC-MAN-21 | 見積もりと実績を強調しない | α・S11 | TC-EVE-12 | TC-AGT-21_TC-MAN-21_no-overrun-emphasis.md |
| TC-AGT-22 | TC-MAN-22 | 新ツールの不具合が JTT の計測に及ばない | α・S11 | （なし） | TC-AGT-22_TC-MAN-22_jtt-isolation.md |
| TC-AGT-23 | TC-MAN-23 | 一括インストーラ | α・S15 | （なし） | TC-AGT-23_TC-MAN-23_installer.md |
| TC-AGT-24 | TC-MAN-24 | Copilot に渡す範囲の実地の確認 | α・S16 の最初（人間の試用の入口） | TC-CPL-08、TC-CPL-09 | TC-AGT-24_TC-MAN-24_copilot-scope.md |
| TC-AGT-29 | TC-MAN-29 | （β）F9 の導線 | β・S19 | TC-WAD-10（既存の TC-WAD-01） | TC-AGT-29_TC-MAN-29_beta-f9-entry.md |
| TC-AGT-30 | TC-MAN-30 | （β）F9 の画面と採否 | β・S19 | TC-WAD-09 | TC-AGT-30_TC-MAN-30_beta-f9-view.md |
| TC-AGT-31 | TC-MAN-31 | （β）F8 の期間レポート | β・S18 | TC-PRP-06（F9 の流れも通すので S19 の完了条件。既存の TC-PRP-01〜05） | TC-AGT-31_TC-MAN-31_beta-f8-report.md |
| TC-AGT-32 | TC-MAN-32 | 作らないものがないことの確認 | α・S15 | （なし。既存の TC-STA-08） | TC-AGT-32_TC-MAN-32_not-built.md |
| TC-AGT-33 | TC-MAN-33 | 別プロセスで動き、JTT 本体に同梱しない | α・S15 | （なし。既存の TC-STA-06） | TC-AGT-33_TC-MAN-33_separate-process.md |
| TC-AGT-34 | TC-MAN-34 | （β）他の利用者への配布はオプトイン | β・S17 | （なし） | TC-AGT-34_TC-MAN-34_beta-optin-installer.md |

- 合計 30件（α 26件、β 4件）。TC-MAN-25〜28 は人間テストとして test-design.md 2.3 に残した（理由は test-design.md 2.3 の各件）。
- 道具の自己確認 TC-AGT-00a〜00d（§3.7）は、手順書の件数には数えない（テストケースではなく、道具の入口の確認）。

## 8. 迷ったとき

- 手順書と画面が食い違う（ボタンの名前が違うなど）ときは、設計 5.0 の固定文言を正とし、画面のほうが違えば「不合格」にする。手順書の書き方の問題（設計にない操作を求めている等）なら「実施不可」にして `notes` に書く。
- 1つの手順で予想外のダイアログ・エラーが出たら、そこで止め、スクリーンショットと `rec.json` を残して「不合格」とする。続きは実行しない。
- 時間の条件が満たせなかった（PC がスリープした等）ときは「実施不可」とし、やり直す。
