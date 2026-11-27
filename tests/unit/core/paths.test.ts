/**
 * core/paths（テスト設計 2.2.1。TC-PATH-01・02）
 */
import { describe, expect, it } from 'vitest';
import { makeConfig } from '../../helpers/fixtures';
import { norm } from '../../helpers/memFs';
import { paths } from '../../subjects';

describe('core/paths', () => {
  // TC-PATH-01（REQ-5.1-01, REQ-5.1-02）
  it('TC-PATH-01: dataDir の配下に goals・下書き・prompts・daily を置き、config.json は dataDir の外（userData）', () => {
    const p = paths.resolvePaths({ userData: '/ud', documents: '/docs', appData: '/ad', config: makeConfig({ dataDir: '/data/gt' }) });
    expect(norm(p.goalsFile)).toBe('/data/gt/goals.md');
    expect(norm(p.goalsDraftFile)).toBe('/data/gt/goals.draft.md');
    expect(norm(p.promptsDir)).toBe('/data/gt/prompts');
    expect(norm(paths.dailyFile(p, '2026-11-26'))).toBe('/data/gt/daily/2026-11-26.md');
    expect(norm(p.configFile)).toBe('/ud/config.json');
    expect(norm(p.configFile).startsWith('/data/gt/')).toBe(false);
  });

  // TC-PATH-02（REQ-5.4-09, REQ-5.1-03）
  it('TC-PATH-02: 停止通知ファイルは既定で <appData>/<JTT_APP_DIR_NAME>/stop-events.jsonl、指定があればそのパス', () => {
    const a = paths.resolvePaths({ userData: '/ud', documents: '/docs', appData: '/ad', config: makeConfig({ jtt: { stopEventsFile: null } }) });
    const b = paths.resolvePaths({
      userData: '/ud',
      documents: '/docs',
      appData: '/ad',
      config: makeConfig({ jtt: { stopEventsFile: '/x/stop.jsonl' } }),
    });
    expect(norm(a.stopEventsFile)).toBe(`/ad/${paths.JTT_APP_DIR_NAME}/stop-events.jsonl`);
    expect(norm(b.stopEventsFile)).toBe('/x/stop.jsonl');
  });
});
