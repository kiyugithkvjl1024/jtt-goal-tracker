/**
 * β の自動テスト（テスト設計の種別「自動（β）」）をまとめる describe。
 * β の着手前に α だけを流したいときは、環境変数 GT_SKIP_BETA=1 で飛ばせる（`npm run test:alpha`）。
 */
import { describe } from 'vitest';

export const describeBeta: typeof describe = process.env.GT_SKIP_BETA ? describe.skip : describe;
