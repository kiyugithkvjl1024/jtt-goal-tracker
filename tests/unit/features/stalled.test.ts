/**
 * features/stalled（テスト設計 2.2.5。TC-STL-01・02）
 * 期間より前から daily md がある active の目標だけで確かめる（テスト設計 3章 #8）。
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
  it('TC-STL-01: 直近5営業日（11-23〜11-27）に記録のない G2 だけを返す。期間の初日の記録は「止まっていない」', () => {
    expect(stalled.findStalledGoals({ today: '2026-11-30', goals: standardGoals(), docsByDate: records(), days: 5 })).toEqual([
      { goalId: 'G2', name: 'テスト自動化を広げる' },
    ]);
  });

  // TC-STL-02（REQ-F2-06, REQ-5.4-08）
  it('TC-STL-02: stalledGoalDays: 3 なら期間は 11-25〜11-27 で、G1・G2 の両方を返す', () => {
    const r = stalled.findStalledGoals({ today: '2026-11-30', goals: standardGoals(), docsByDate: records(), days: 3 });
    expect(r.map((x) => x.goalId)).toEqual(['G1', 'G2']);
  });
});
