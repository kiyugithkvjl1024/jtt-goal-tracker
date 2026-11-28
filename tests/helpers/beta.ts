/**
 * β の自動テスト（テスト設計の種別「自動（β）」）をまとめる describe。
 * β の着手前に α だけを流したいときは、環境変数 GT_SKIP_BETA=1 で飛ばせる（`npm run test:alpha`）。
 *
 * `describe.skip` を `typeof describe` の変数に入れると Vitest 3.2 の型で合わないため、`describe.skipIf` を使う。
 */
import { describe } from 'vitest';

/** β を含めて流すか（GT_SKIP_BETA が付いていなければ true） */
export const BETA_ENABLED = !process.env.GT_SKIP_BETA;

export const describeBeta = describe.skipIf(!BETA_ENABLED);
