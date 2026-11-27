/**
 * core/config（テスト設計 2.2.1。TC-CFG-01〜06）
 */
import { describe, expect, it } from 'vitest';
import { fixtureJson, BASE } from '../../helpers/fixtures';
import { describeBeta } from '../../helpers/beta';
import { norm } from '../../helpers/memFs';
import { config, paths } from '../../subjects';
import type { CopilotPurpose } from '../../targets/types';

const PURPOSES: CopilotPurpose[] = ['goalsExtract', 'stuckDraft', 'daily', 'periodReport', 'weeklyAdvice'];

/** オブジェクトのキーを入れ子まで列挙する（`copilot.enabled` の形） */
function allKeys(o: unknown, prefix = ''): string[] {
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return [];
  return Object.entries(o).flatMap(([k, v]) => [prefix + k, ...allKeys(v, `${prefix}${k}.`)]);
}

describe('core/config', () => {
  // TC-CFG-01（REQ-F5-02, REQ-5.4-02〜10）
  it('TC-CFG-01: normalizeConfig({}) は要件 5.4 の既定値を返す', () => {
    const { config: c } = config.normalizeConfig({});
    expect(c.copilot.enabled).toBe(false);
    expect(c.copilot.command).toBe('copilot');
    expect(c.copilot.model).toBeNull();
    expect(c.copilot.timeoutSec).toBe(60);
    expect(c.morning.notify).toBe(true);
    expect(c.evening.showAfter).toBe('17:00');
    expect(c.stalledGoalDays).toBe(5);
    expect(c.jtt.stopEventsFile).toBeNull();
    expect(c.jtt.sharedSettings).toBeNull();
  });

  // TC-CFG-02（REQ-5.4-01, REQ-5.1-01）
  it('TC-CFG-02: dataDir が null なら <documents>/goal-tracker、指定があればその場所', () => {
    const a = config.normalizeConfig({ dataDir: null }).config;
    const b = config.normalizeConfig({ dataDir: '/data/gt' }).config;
    expect(norm(paths.resolvePaths({ ...BASE, documents: '/docs', config: a }).dataDir)).toBe('/docs/goal-tracker');
    expect(norm(paths.resolvePaths({ ...BASE, documents: '/docs', config: b }).dataDir)).toBe('/data/gt');
  });

  // TC-CFG-03（REQ-5.4-11, REQ-5.1-02, REQ-2-02, REQ-7-07）
  it('TC-CFG-03: 未知のキー（Jira の接続情報・別製品の項目。値はダミー）は捨て、既定値にも認証・接続設定のキーがない', () => {
    const raw = fixtureJson<Record<string, unknown>>('config/config-with-unknown-keys.json');
    const { config: c } = config.normalizeConfig(raw);
    const keys = allKeys(c);
    for (const added of ['jira', 'jiraToken', 'timeTrackerAx', 'ttaxProjectCode']) {
      expect(keys).not.toContain(added);
    }
    const text = JSON.stringify(c);
    expect(text).not.toContain('dummy-token-not-real');
    expect(text).not.toContain('example.invalid');
    const defaultKeys = allKeys(config.DEFAULT_CONFIG).join(' ');
    expect(defaultKeys).not.toMatch(/token|password|apiKey|auth|baseUrl|url|email|ttax|timeTracker/i);
  });

  // TC-CFG-04（REQ-F5-02, REQ-6.1-04）
  it('TC-CFG-04: 既定の config では5用途すべて Copilot を呼べない', () => {
    for (const p of PURPOSES) expect(config.isCopilotAllowed(config.DEFAULT_CONFIG, p)).toBe(false);
  });

  // TC-CFG-05（REQ-F5-13, REQ-6.1-05）
  it('TC-CFG-05: enabled だけ true なら α の3用途は true、β の2用途は false', () => {
    const c = config.normalizeConfig({ copilot: { enabled: true } }).config;
    expect(config.isCopilotAllowed(c, 'goalsExtract')).toBe(true);
    expect(config.isCopilotAllowed(c, 'stuckDraft')).toBe(true);
    expect(config.isCopilotAllowed(c, 'daily')).toBe(true);
    expect(config.isCopilotAllowed(c, 'periodReport')).toBe(false);
    expect(config.isCopilotAllowed(c, 'weeklyAdvice')).toBe(false);
  });
});

describeBeta('core/config（β）', () => {
  // TC-CFG-06（REQ-F5-13, REQ-F8-09, REQ-F9-12）
  it('TC-CFG-06: β の確認は用途ごとに効く（periodReport だけ承認）', () => {
    const c = config.normalizeConfig(fixtureJson('config/config-beta-period-only.json')).config;
    expect(config.isCopilotAllowed(c, 'periodReport')).toBe(true);
    expect(config.isCopilotAllowed(c, 'weeklyAdvice')).toBe(false);
  });
});
