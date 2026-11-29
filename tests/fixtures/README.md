# fixtures（テスト用のサンプルデータ）

すべてダミーの値。認証情報・個人情報・実在の URL は含めない（URL は `.invalid` ドメイン、トークンは `dummy-…`）。
時刻は日本時間（テストは TZ=Asia/Tokyo で動く。`setup/vitest.setup.ts`）。

| フォルダ / ファイル | 中身 | 使うテスト |
|---|---|---|
| goals/goals.md | 標準データ（テスト設計 0.4）の goals.md。G1・G2、行末の注記なし | GMD-01・04、MAP、MOR、EVE、DGN ほか |
| goals/goals-g2-empty-fields.md | G2 の「前進の目印」「関連」が空 | GMD-02 |
| goals/goals-status-variants.md | G1 が paused、G2 に「状態」の行がない | GMD-03 |
| daily/example-5.3.md | 要件 5.3 の例（行末の `#` 注記を除き、〈〉を具体的な値にしたもの） | DMD-01・04 |
| daily/example-5.3-user-edited.md | 上に、本人が足した `## メモ` 節と書き換えた「今日の候補」を加えたもの | DMD-05 |
| daily/2026-11-25.md | 前日の daily md（G1 の前進 `X`、明日の一手1件、PROJ-123 のハイライト） | MOR-01・EVE-05 |
| stop-events/stop-events.jsonl | 設計 2.5 の形式の2行 | STP-01 |
| stop-events/stop-events-while-down.jsonl | 前日・当日の昼・当日 17:10 の停止、版違いの行、書き込み途中の最終行 | STP-04 |
| jira/*.json | 共有モジュールの偽物が返すレスポンス（接続設定 A/B、myself、検索結果、worklog） | CON・JIRA |
| worklogs/standard.json | 標準データの当日 worklog（PROJ-123 3.0h・PROJ-200 1.0h・PROJ-456 0.5h） | EVE・STK・DGN |
| config/*.json | 未知のキー（ダミーの接続情報）を足した config、β の承認を変えた config | CFG |
| copilot/*.md | Copilot の偽の出力（合格するもの・不合格になるもの） | DGN・GIM・STK・WAD・PRP |
| copilot/daily-output-g2.md | G2 の前進だけを書いた日次生成の出力（チケットキーを含まない） | 自動テストでは使わない。agent-tests の TC-AGT-29 手順6 の記録用ラッパーが返す（修正3周目 M-02） |
| weekly/2026-W48.md | 要件 F9 の weekly md の例（〈〉を具体的な値にしたもの） | WMD-01 |
