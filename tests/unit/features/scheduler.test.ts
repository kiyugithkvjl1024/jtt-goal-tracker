/**
 * features/scheduler（テスト設計 2.2.7。TC-SCH-01〜03）
 * 朝の通知は時刻で打ち切らない（その日最初の操作が夕方以降でも1回出す。設計 5.1.1・D-37）。
 */
import { describe, expect, it } from 'vitest';
import { at, makeConfig, TODAY } from '../../helpers/fixtures';
import { evening, scheduler, stopEvents } from '../../subjects';
import type { AppState } from '../../targets/types';

const NO_STATE: AppState = { morningNotifiedDate: null, eveningAutoShownDate: null };

describe('features/scheduler', () => {
  // TC-SCH-01（REQ-F2-01）
  it('TC-SCH-01: その日最初の操作で朝の通知を1回だけ出す', () => {
    const now = at(TODAY, '08:30');
    const config = makeConfig({ morning: { notify: true } });
    expect(scheduler.shouldNotifyMorning({ now, config, state: NO_STATE, idleSec: 0, trigger: 'startup' })).toBe(true); // (a)
    expect(
      scheduler.shouldNotifyMorning({ now, config, state: { ...NO_STATE, morningNotifiedDate: TODAY }, idleSec: 0, trigger: 'unlock' }),
    ).toBe(false); // (b)
    // (c) その日最初の操作が夕方（showAfter 以降の 18:00）でも1回出す。出した後は出さない
    const evening18 = at(TODAY, '18:00');
    expect(scheduler.shouldNotifyMorning({ now: evening18, config, state: NO_STATE, idleSec: 0, trigger: 'unlock' })).toBe(true);
    expect(
      scheduler.shouldNotifyMorning({ now: evening18, config, state: { ...NO_STATE, morningNotifiedDate: TODAY }, idleSec: 0, trigger: 'unlock' }),
    ).toBe(false);
    // (d) PC を操作しないまま日付をまたぎ、日付が変わった時点はアイドルだった。その後の最初の操作の tick で1回出す（5.1.1）
    const prevDayState: AppState = { ...NO_STATE, morningNotifiedDate: '2026-11-25' };
    expect(scheduler.shouldNotifyMorning({ now: at(TODAY, '00:00'), config, state: prevDayState, idleSec: 3600, trigger: 'tick' })).toBe(false);
    expect(scheduler.shouldNotifyMorning({ now: at(TODAY, '07:40'), config, state: prevDayState, idleSec: 30000, trigger: 'tick' })).toBe(false);
    expect(scheduler.shouldNotifyMorning({ now: at(TODAY, '07:41'), config, state: prevDayState, idleSec: 5, trigger: 'tick' })).toBe(true);
  });

  // TC-SCH-02（REQ-F2-01, REQ-5.4-06）
  it('TC-SCH-02: morning.notify が false なら通知しない', () => {
    const config = makeConfig({ morning: { notify: false } });
    expect(scheduler.shouldNotifyMorning({ now: at(TODAY, '08:30'), config, state: NO_STATE, idleSec: 0, trigger: 'startup' })).toBe(false);
  });

  // TC-SCH-03（REQ-F3-02）
  it('TC-SCH-03: 日中（10:00〜16:59）は停止通知を読まず、夕も朝の通知も出さない', () => {
    const config = makeConfig();
    const state: AppState = { morningNotifiedDate: TODAY, eveningAutoShownDate: null };
    const events = [{ at: at(TODAY, '09:30') }, { at: at(TODAY, '12:00') }];
    for (let m = 10 * 60; m < 17 * 60; m++) {
      const now = at(TODAY, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
      expect(stopEvents.shouldCheckEvening({ now, config, state, todayDoc: null }), now.toString()).toBe(false);
      expect(evening.shouldAutoShow({ now, config, state, todayDoc: null, events })).toBe(false);
      expect(scheduler.shouldNotifyMorning({ now, config, state, idleSec: 0, trigger: 'tick' })).toBe(false);
    }
  });
});
