/**
 * features/stalled（テスト設計 2.2.5。TC-STL-01・02）
 * 使い始めの時期も同じ判定で、paused の目標は対象にしない（設計 5.1.4・D-40）。
 */
import { describe, expect, it } from 'vitest';
import { makeDoc, standardGoals } from '../../helpers/fixtures';
import { dateUtil, stalled } from '../../subjects';
import type { DailyDoc } from '../../targets/types';

/** 11-16 から 11-27 までの毎営業日に daily md がある。G1 は 11-23、G2 は 11-20 にだけ見出しがある */
function records(): { [date: string]: DailyDoc } {
  const out: { [date: string]: DailyDoc } = {};
  for (let d = '2026-11-16'; d <= '2026-11-27'; d = dateUtil.addDays(d, 1)) {
    if (!dateUtil.isBusinessDay(d)) continue;
    const goals: DailyDoc['results']['goals'] = [];
    if (d === '2026-11-23') goals.push({ id: 'G1', name: '設計レビューの質を上げる', progress: null, work: [{ key: 'PROJ-123', hours: 1.0 }] });
    if (d === '2026-11-20') goals.push({ id: 'G2', name: 'テスト自動化を広げる', progress: null, work: [{ key: 'PROJ-200', hours: 1.0 }] });
    out[d] = makeDoc(d, { goals, outside: [{ key: 'PROJ-456', hours: 0.5 }] });
  }
  return out;
}

describe('features/stalled', () => {
  // TC-STL-01（REQ-F2-06）
  it('TC-STL-01: 直近5営業日（11-23〜11-27）に記録のない active の目標を返す。期間の初日の記録は「止まっていない」。使い始めでも同じ判定で、paused は返さない', () => {
    // (a) 期間より前から記録がある
    expect(stalled.findStalledGoals({ today: '2026-11-30', goals: standardGoals(), docsByDate: records(), days: 5 })).toEqual([
      { goalId: 'G2', name: 'テスト自動化を広げる' },
    ]);
    // (b) 使い始めて2日（daily md は 11-26・11-27 だけ）。期間内に記録のない G2 を返す（使い始めの時期を除かない）
    const fresh = {
      '2026-11-26': makeDoc('2026-11-26', { outside: [{ key: 'PROJ-456', hours: 0.5 }] }),
      '2026-11-27': makeDoc('2026-11-27', { goals: [{ id: 'G1', name: '設計レビューの質を上げる', progress: null, work: [{ key: 'PROJ-123', hours: 1.0 }] }] }),
    };
    expect(stalled.findStalledGoals({ today: '2026-11-30', goals: standardGoals(), docsByDate: fresh, days: 5 }).map((x) => x.goalId)).toEqual(['G2']);
    // (c) G2 が paused なら返さない
    const goals = standardGoals().map((g) => (g.id === 'G2' ? { ...g, status: 'paused' as const } : g));
    expect(stalled.findStalledGoals({ today: '2026-11-30', goals, docsByDate: records(), days: 5 })).toEqual([]);
  });

  // TC-STL-02（REQ-F2-06, REQ-5.4-08）
  it('TC-STL-02: stalledGoalDays: 3 なら期間は 11-25〜11-27 で、G1・G2 の両方を返す', () => {
    const r = stalled.findStalledGoals({ today: '2026-11-30', goals: standardGoals(), docsByDate: records(), days: 3 });
    expect(r.map((x) => x.goalId)).toEqual(['G1', 'G2']);
  });
});
