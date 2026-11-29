# TC-AGT-23 一括インストーラ

| 項目 | 内容 |
|---|---|
| 元の手動テスト | TC-MAN-23（全部） |
| 自動テストに移した部分 | なし（実際のインストーラとインストール後の状態が対象。config に認証情報を持たないことは既存の TC-CFG-03） |
| 要件ID | REQ-2-03, REQ-5.4-11 |
| 段階 | α・S15 の中（インストーラを作り、下の「インストーラの操作」を書き足し、TC-AGT-00d が合格した後。S15 の TC-AGT の最初に流す） |
| 証拠 | `evidence/<実施日>/TC-AGT-23/` |

## 前提

- 本人の環境（テスト用プロファイル。README §3.2 の手順0）に本線版の JTT と、その設定（Jira の接続設定）がある。新ツールは入っていない。
- α の一括インストーラ（`<インストーラのパス>`）。
- **インストーラの操作（S15 で確定して、この欄に書き足す。Codex 指摘 M-07）**：S15 で配布の手段（J-12）が決まった時点で、次の3つをこの欄に書く。書かれていなければ、この手順書は「実施不可」とする。
  1. 起動のしかた：サイレント実行のコマンドと引数（例：`<インストーラ> /S`）か、UI Automation で押すボタンの名前の順番（既定の選択のまま進める）。
  2. 終わりの判定：終了コード（サイレント実行）か、完了の画面の文言（UI Automation）。
  3. 証拠の取り方：インストールのログの場所（インストーラがログを出せる場合はその引数）と、`$EV` に写すファイル。
- 隔離環境（README §3.8）を作れること（手順6〜8）。TC-AGT-00d が合格していること。

## 手順

1. JTT の userData 配下のファイル一覧（パス・サイズ・更新日時）を `01-before-list.json`、JTT の設定ファイルの SHA-256 を `01-before-hash.json` に記録する。新ツールの userData の有無も記録する。
2. 一括インストーラを、前提の「インストーラの操作」の方法で1回だけ実行し、終了コード（または完了の画面の文言）とインストールのログを記録する（`02-install.json`、`files\02-install.log`）。
3. インストール先（スタートメニューのショートカット・`Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*` と `HKLM:` の同じ場所）で、JTT と新ツールの両方が入ったか、JTT の版（feature ブランチ版の版番号）を `03-installed.json` に書く。
4. インストールした新ツールの実行ファイルを、環境変数 `NODE_OPTIONS=--require <tools\agt-hook.cjs の絶対パス>` をつけて Playwright の `_electron.launch({ executablePath: <実行ファイル> })` で起動する（README §3.3 の注記。フックが読み込まれなければ「実施不可」）。`gt.tray('朝のブリーフィング')` で朝の画面を開き、文字 `04-morning.txt`、スクリーンショット `04-morning.png`、`rec()` を残す。
5. もう一度 1 の一覧とハッシュ値を取る（`05-after-list.json`・`05-after-hash.json`）。新ツールの userData の全ファイルの一覧も取る。

**隔離環境での、認証情報の非生成の確認**（README §3.8。本人の認証情報は使わない。Codex 指摘 M-04）

6. 隔離環境に本線版の JTT を入れ、`node tools\canary.mjs new $AGT\canary.json` で合成値を作り、JTT の画面で接続先を `https://<urlPart>.example.invalid`、トークンを合成値 `token` にして保存する。インストール前のファイルの一覧（`%APPDATA%`・`%LOCALAPPDATA%`・`%ProgramFiles%`・`%ProgramFiles(x86)%`・`%USERPROFILE%` の下。パス・サイズ・更新日時）を `06-before-list.json` に取る。
7. 一括インストーラを手順2 と同じ方法で実行し、インストールした新ツールを1回起動して朝の画面を開き、終了する（初回起動で作るファイルも含めるため）。インストール後の一覧を `07-after-list.json` に取り、増えた・変わったファイルを `07-new-files.json` にまとめる（`{ "files": [ { "path": "…", "size": …, "mtime": "…" } ] }` の形。`canary.mjs scan --list` にそのまま渡す）。
8. `node tools\canary.mjs selftest $AGT\canary.json $AGT\canary-selftest --out 08-selftest.json`（陽性対照。README §3.8）を流し、続けて `node tools\canary.mjs scan $AGT\canary.json --list 07-new-files.json --out 08-canary.json`（JTT 自身の設定ファイルは一覧から外し、外したパスを `notes` に書く。一覧のファイルが1つでも見つからない・読めなければ `ok: false`。修正2周目 M-04）。新ツールの config.json のキーの名前だけを `08-config-keys.json` に書く（値は書かない）。`canary.json` の SHA-256 を `hashes.json` に書く。隔離環境を破棄する。

## 合否基準

| # | 確かめること | 判定方法 | 期待値 |
|---|---|---|---|
| 1 | 1回で両方入る | `02-install.json`、`03-installed.json` | 前提の「終わりの判定」で成功（終了コード 0 か完了の文言）。JTT（feature ブランチ版の版番号）と新ツールの両方がある |
| 2 | 認証情報の入力なしに Jira のチケットが出る | `04-morning.txt`、`rec()` の `windows`・`dialogs` | ③に Jira のチケットのキーがある。認証の入力画面・ダイアログが出ていない |
| 3 | JTT の設定を変えない | `01-before-hash.json` と `05-after-hash.json` | 同じ |
| 4 | 認証情報らしい名前のファイルが増えない | `01-before-list.json` と `05-after-list.json` の差、新ツールの userData の一覧 | 増えたファイルの名前に `token`・`credential`・`secret`・`auth` を含むものがない |
| 5 | インストーラと初回起動が認証情報を写さない | `07-new-files.json`、`08-selftest.json`、`08-canary.json` | `08-selftest.json` が `ok: true`。`08-canary.json` が `ok: true`（一覧の全ファイルを調べた。`missing`・`unreadable` が0件）で、`scannedFiles` が一覧の件数と同じ（1以上）、合成値の `hits` が0件（README §3.8 の探せる形のどれでも） |
| 6 | 新ツールの config に接続設定を持たない | `08-config-keys.json` | キーに Jira の URL・トークン・認証に当たるもの（`url`・`baseUrl`・`token`・`auth`・`password`・`credential` を含む名前）がない |

## 証拠

上の JSON・画像・`files\`、`hashes.json`、`result.json`。`canary.json` は証拠に入れない。

## 後片付け

本人の環境のインストールした状態はそのまま残す（後続の TC-AGT-07・33 で使う）。隔離環境は破棄する。`notes` にインストールした版を書く。
