/**
 * 全テスト共通の前処理。
 * - TZ を日本時間に固定する（フィクスチャの停止通知・worklog の時刻は日本時間を前提に書いている）。
 * - 各テストの後で偽のタイマーを元に戻す（TC-CPL-04 で使う）。
 */
import { afterEach, vi } from 'vitest';

process.env.TZ = process.env.TZ || 'Asia/Tokyo';

afterEach(() => {
  vi.useRealTimers();
});
