/**
 * features/stuckDraft（テスト設計 2.2.6。TC-STK-01〜07）
 * 「直近2日分」は前日と前々日の daily md がある場合だけで確かめる（テスト設計 3章 #7）。
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deferredCopilot, makeDeps, useRealRunner } from '../../helpers/deps';
import { at, fixture, makeConfig, makeDoc, standardWorklogs, TODAY } from '../../helpers/fixtures';
import { dailyGenerate, stuckDraft } from '../../subjects';
import type { Worklog } from '../../targets/types';

const wl = (key: string, hours: number, estimateHours: number | null): Worklog => ({ key, summary: `${key} の作業`, estimateHours, hours });
const A = wl('PROJ-1', 2.0, null);
const B = wl('PROJ-2', 1.5, 1.0);
const C = wl('PROJ-3', 1.9, 2.0);
const D = wl('PROJ-4', 1.9, null);

describe('features/stuckDraft', () => {
  // TC-STK-01（REQ-F4-10）
  it('TC-STK-01: 2時間以上（2.0h を含む）か見積もり超えのチケットだけが対象', () => {
    expect(stuckDraft.selectEligibleTickets([A, B, C, D], [], null).map((w) => w.key).sort()).toEqual(['PROJ-1', 'PROJ-2']);
  });

  // TC-STK-02（REQ-F4-10）
  it('TC-STK-02: 対象が0件なら Copilot を呼ばず、null で解決する', async () => {
    const t = makeDeps({ now: at(TODAY, '17:30'), copilot: () => ({ ok: true, text: fixture('copilot/stuck-draft-ok.txt') }) });
    const eligible = stuckDraft.selectEligibleTickets([C, D], [], null);
    expect(eligible).toEqual([]);
    const { promise } = stuckDraft.startStuckDraft(eligible, t.deps);
    expect(await promise).toBeNull();
    expect(t.copilotCalls).toHaveLength(0);
  });

  // TC-STK-03（REQ-F4-10, REQ-F5-12）
  it('TC-STK-03: 直近2日分の daily md で根拠にしたキーは除き、過去の daily md を Copilot に渡さない', async () => {
    const a = wl('PROJ-11', 2.5, null);
    const b = wl('PROJ-12', 2.5, null);
    const e = wl('PROJ-15', 2.5, null);
    const prev1 = makeDoc('2026-11-25', { stuckDraftKeys: ['PROJ-11'], learnings: ['前日の分かったこと'] });
    const prev2 = makeDoc('2026-11-24', { stuckDraftKeys: ['PROJ-12'] });
    // 3日前（stuckDraft: PROJ-15）は「新しい2つ」に入らないので渡さない
    const eligible = stuckDraft.selectEligibleTickets([a, b, e], [prev1, prev2], null);
    expect(eligible.map((w) => w.key)).toEqual(['PROJ-15']);

    const t = makeDeps({ now: at(TODAY, '17:30'), copilot: () => ({ ok: true, text: 'PROJ-15 に当日 2.5h の作業時間を記録（見積もり なし）' }) });
    await stuckDraft.startStuckDraft(eligible, t.deps).promise;
    expect(t.copilotCalls).toHaveLength(1);
    const input = t.copilotCalls[0].input;
    for (const s of ['PROJ-11', 'PROJ-12', '前日の分かったこと', 'stuckDraft', '2026-11-2']) expect(input).not.toContain(s);
  });

  // TC-STK-04（REQ-F5-08, REQ-F5-09, REQ-F5-12, REQ-F7-04, REQ-6.1-04）
  it('TC-STK-04: 入力はキー・要約・当日の作業時間・見積もりだけ（累計・他人の時間・目標・回答を含まない）', () => {
    const w = { ...standardWorklogs()[0], spentHours: 40, otherHours: 5 } as Worklog;
    const out = stuckDraft.buildStuckInput([w]);
    expect(out).toBe('- PROJ-123 | 要約: 〇〇の実装 | 当日の作業時間: 3.0h | 見積もり: 2.0h');
    for (const s of ['40', '5', '設計レビュー', '手戻り', 'レビュー指摘', 'ハイライト', 'G1']) expect(out).not.toContain(s);
  });

  // TC-STK-05（REQ-F4-09〜12, REQ-3.3-04, REQ-3.1-P4）
  it('TC-STK-05: 対象キーを含む1〜2行の事実だけを合格にする', () => {
    const keys = ['PROJ-123'];
    expect(stuckDraft.validateStuckDraft('PROJ-123 に当日 3.0h の作業時間を記録（見積もり 2.0h）', keys)).toMatchObject({
      ok: true,
      keys: ['PROJ-123'],
    }); // (a)
    expect(stuckDraft.validateStuckDraft('当日 3.0h の作業時間を記録', keys).ok).toBe(false); // (b) キーなし
    expect(stuckDraft.validateStuckDraft('PROJ-999 に当日 3.0h の作業時間を記録', keys).ok).toBe(false); // (c) 対象外のキー
    expect(stuckDraft.validateStuckDraft('PROJ-123 に 1h\nPROJ-123 に 1h\nPROJ-123 に 1h', keys).ok).toBe(false); // (d) 3行
    expect(stuckDraft.validateStuckDraft('PROJ-123 で難航', keys).ok).toBe(false); // (e)
    expect(stuckDraft.validateStuckDraft('PROJ-123 が遅れている', keys).ok).toBe(false); // (f)
  });

  // TC-STK-06（REQ-F4-09, REQ-F4-13, REQ-6.2-03, REQ-6.3-05）
  it('TC-STK-06: 待たずに {promise, cancel} を返し、打ち切った後に届いた仮案は使わない', async () => {
    const t = makeDeps({ now: at(TODAY, '17:30') });
    const d = deferredCopilot();
    t.setCopilot(d.stub);
    const handle = stuckDraft.startStuckDraft([standardWorklogs()[0]], t.deps);
    expect(typeof handle.cancel).toBe('function');
    expect(handle.promise).toBeInstanceOf(Promise);
    handle.cancel();
    d.resolve({ ok: true, text: fixture('copilot/stuck-draft-ok.txt') });
    expect(await handle.promise).toBeNull();
  });

  // TC-STK-07（REQ-6.2-03）
  it('TC-STK-07: 無効化中は仮案なし（子プロセスを起動しない）で、夕の保存は通常どおり動く', async () => {
    const tmpRoot = await mkdtemp(join(tmpdir(), 'gt-stk-'));
    try {
      const t = makeDeps({ now: at(TODAY, '17:30'), config: makeConfig() });
      // runCopilot を本物（偽の spawn つき）にして、無効化の判定まで通す
      const fake = useRealRunner(t, { kind: 'exit', code: 0, stdout: 'PROJ-123 に当日 3.0h の作業時間を記録' }, tmpRoot);
      expect(await stuckDraft.startStuckDraft([standardWorklogs()[0]], t.deps).promise).toBeNull();
      expect(fake.calls).toHaveLength(0);
      const r = await dailyGenerate.submitEvening(
        { highlights: [{ text: 'PROJ-123 〇〇の実装', goalId: null }], stuck: null, ifThen: null, shownDraftKeys: [] },
        standardWorklogs(),
        t.deps,
      );
      expect(r.savedTo).not.toBeNull();
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
