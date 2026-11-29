# goal-tracker 仕様テスト（Vitest）

test-design.md の「自動」ケース 144件（うち β 24件。手動テストの削減で移した 17件と、Codex のレビューの修正1周目で足した 2件（TC-WAD-10・TC-PRP-06）を含む。../manual-reduction-log.md）を、1件ずつ `it('TC-…: …')` に対応させたテスト一式。
実装本体はまだないため、`mocks/impl/` のモック実装（「正しい実装の最小形」）に対して動く。

## 実行

```sh
npm install
npm test               # 全件（β を含む）
npm run test:alpha     # β（種別「自動（β）」）を飛ばす
npm run typecheck      # tsc --noEmit
```

Node 20 以上。TZ は Asia/Tokyo に固定して動く（`vitest.config.ts`・`setup/vitest.setup.ts`）。

## 構成

| 場所 | 中身 |
|---|---|
| `targets/` | 詳細設計 8 章のインターフェース（型と関数シグネチャだけ）。`proposed.ts` は 8 章に後から足した関数・引数（設計 8.10） |
| `mocks/impl/` | モック実装（src/ と同じ並び）。`main/`・`renderer/` は静的検査用の代役 |
| `mocks/app/package.json` | 静的検査（TC-STA-01）用の、アプリの package.json の代役 |
| `subjects.ts` | テスト対象の差し替え口。本実装ができたら、この1ファイルの import を src/ に向け直す |
| `helpers/` | メモリ上の fs、deps、偽の spawn・共有 Jira モジュール、静的検査の字句分け |
| `fixtures/` | サンプルデータ（すべてダミー値。`fixtures/README.md`） |
| `unit/`・`static/` | テスト本体（test-design.md 2.1 の表のファイル割り） |
| `coverage/` | 144件の ID がちょうど1回ずつテストになっているかの確認 |

## 本実装に向けるとき

1. `subjects.ts` の import を src/ のモジュールに向ける。
2. 静的検査は `GT_SRC_ROOT=<src のパス> GT_APP_ROOT=<アプリのフォルダ>` を付けて流す。
3. test-design.md 3章の要件と設計の不整合（#1〜#13）は、設計の改訂ですべて解消済み。テストとモックは改訂後の設計に合わせてある。
4. β のテストは `GT_SKIP_BETA` を付けなければ流れる。α の段階（β の既定プロンプトがまだない）では `npm run test:alpha` を使う。
   TC-PRM-02・03 は、α の4ファイルだけで通り、β の2ファイルは β を流すときだけ確かめる。

## この版の確認状況

- 手動テストの削減（../manual-reduction-log.md）で、自動ケースを 125件 → 142件にした（`describe('…（TC-MAN から移した分）')` のブロック）。
- Codex のレビュー（../codex-manual-review.md）の修正1周目で、142件 → 144件にした（TC-WAD-10：F9 の記録日数と週1回の判定、TC-PRP-06：週をまたぐ7日間に期間レポートを自動で作らない）。
- 再確認（../codex-manual-recheck.md）への修正2周目では、テストコード・件数を変えていない。TC-PRP-06 は F9 の `loadWeeklyCandidates` も呼ぶため、実装ガイドで S18 から S19 の完了条件に移した（S18 の時点では F9 がモックのまま残るため）。
  あわせて `mocks/impl/core/state.ts`（β の `weeklyEntryShownDate` の読み書き）と `mocks/impl/features/weeklyAdvice.ts`（`showEntry` に週1回の条件）を直した。
  この修正でも `npm install`・`node` の実行は承認されず、未実行（静的確認のみ。../manual-review-decisions.md §3）。
  このセッションでは `npm install`・`node` の実行が許可されなかったため、追加分は未実行（静的確認のみ）。依存を入れた環境で `npm test` を流すこと。
- `.verify/mini-vitest/` は、依存を入れられない環境で `*.test.ts` を Node 24 の型除去で流すための検証用の一時物（Vitest の最小互換）。
  成果物のテスト本体ではなく、`npm test` の代わりにもならない。`node .verify/mini-vitest/run-all.mjs [--alpha]` で使う。不要になったら消してよい。

- 設計レビュー（R-01〜R-23）と再確認（codex-recheck-raw.txt）の残件を反映した版。`npm test`・`npm run test:alpha`・`npm run typecheck` は、再確認への対応の後にはまだ実行していない
  （改訂した環境で依存のインストールとスクリプトの実行が許可されなかったため。確認した範囲は design-review-decisions.md の 4.3）。依存を入れた環境で、まず3つとも流すこと。
