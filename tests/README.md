# goal-tracker 仕様テスト（Vitest）

test-design.md の「自動」ケース 125件（うち β 21件）を、1件ずつ `it('TC-…: …')` に対応させたテスト一式。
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
| `targets/` | 詳細設計 8 章のインターフェース（型と関数シグネチャだけ）。`proposed.ts` は設計にない関数・引数の提案 |
| `mocks/impl/` | モック実装（src/ と同じ並び）。`main/`・`renderer/` は静的検査用の代役 |
| `mocks/app/package.json` | 静的検査（TC-STA-01）用の、アプリの package.json の代役 |
| `subjects.ts` | テスト対象の差し替え口。本実装ができたら、この1ファイルの import を src/ に向け直す |
| `helpers/` | メモリ上の fs、deps、偽の spawn・共有 Jira モジュール、静的検査の字句分け |
| `fixtures/` | サンプルデータ（すべてダミー値。`fixtures/README.md`） |
| `unit/`・`static/` | テスト本体（test-design.md 2.1 の表のファイル割り） |
| `coverage/` | 125件の ID がちょうど1回ずつテストになっているかの確認 |

## 本実装に向けるとき

1. `subjects.ts` の import を src/ のモジュールに向ける。
2. 静的検査は `GT_SRC_ROOT=<src のパス> GT_APP_ROOT=<アプリのフォルダ>` を付けて流す。
3. 設計どおりに作ると不合格になる見込みのテスト（要件を正としたもの。test-design.md 3章）：
   TC-PRM-02（#1）、TC-DGN-10 (b)（#2）、TC-DGN-14（#3）、TC-DGN-15 (b)（#4）、TC-PRP-04 (c)〜(e)（#5）。
   モックはこれらを要件どおりに実装している（各モックの先頭コメント）。どちらに寄せるかは設計の改訂で決める。
