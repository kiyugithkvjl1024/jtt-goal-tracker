import { defineConfig } from 'vitest/config';

// 日付はローカル時刻で扱う（設計 D-02）。フィクスチャの UTC 時刻は日本時間で書いているので、TZ を固定する。
process.env.TZ ??= 'Asia/Tokyo';

export default defineConfig({
  test: {
    include: ['unit/**/*.test.ts', 'static/**/*.test.ts', 'coverage/**/*.test.ts'],
    setupFiles: ['./setup/vitest.setup.ts'],
    environment: 'node',
    // 子プロセスで動かす（TZ を確実に引き継ぐため。worker_threads では TZ の変更が効かないことがある）
    pool: 'forks',
    globals: false,
    restoreMocks: true,
    env: { TZ: process.env.TZ },
  },
});
