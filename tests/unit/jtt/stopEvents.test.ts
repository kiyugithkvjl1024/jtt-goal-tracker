/**
 * jtt/stopEvents と features/evening.shouldAutoShow（テスト設計 2.2.3。TC-STP-01〜05）
 * 時刻はローカル（TZ=Asia/Tokyo）。
 */
import { describe, expect, it } from 'vitest';
import { at, fixture, makeConfig, TODAY } from '../../helpers/fixtures';
import { MemFs } from '../../helpers/memFs';
import { dateUtil, evening, stopEvents } from '../../subjects';
import type { AppState, StopEvent } from '../../targets/types';

const ev = (d: Date): StopEvent => ({ at: d });
const NO_STATE: AppState = { morningNotifiedDate: null, eveningAutoShownDate: null };

describe('jtt/stopEvents', () => {
  // TC-STP-01（REQ-F4-01）
  it('TC-STP-01: 設計 2.5 の形式の2行を2件の StopEvent として読む', () => {
    const { events, skipped } = stopEvents.parseStopEvents(fixture('stop-events/stop-events.jsonl'));
    expect(events).toHaveLength(2);
    expect(skipped).toBe(0);
    expect(events[0].at.toISOString()).toBe('2026-11-26T08:42:10.123Z');
  });

  // TC-STP-02（REQ-F4-01, REQ-5.4-07）
  it('TC-STP-02: 当日・showAfter 以降（ちょうどを含む）の停止だけが夕の契機になる', () => {
    const min = (s: string) => dateUtil.parseHHMM(s, '17:00');
    expect(stopEvents.hasEveningTrigger([ev(at(TODAY, '16:59'))], TODAY, min('17:00'))).toBe(false); // (a)
    expect(stopEvents.hasEveningTrigger([ev(at(TODAY, '17:00', 0))], TODAY, min('17:00'))).toBe(true); // (b)
    expect(stopEvents.hasEveningTrigger([ev(at('2026-11-25', '18:00'))], TODAY, min('17:00'))).toBe(false); // (c)
    expect(stopEvents.hasEveningTrigger([ev(at(TODAY, '18:00'))], TODAY, min('18:30'))).toBe(false); // (d)
    expect(stopEvents.hasEveningTrigger([ev(at(TODAY, '18:00')), ev(at(TODAY, '18:31'))], TODAY, min('18:30'))).toBe(true); // (e)
  });

  // TC-STP-03（REQ-F4-04）
  it('TC-STP-03: 夕の自動表示は1日1回', () => {
    const base = { now: at(TODAY, '17:30'), config: makeConfig(), todayDoc: null, events: [ev(at(TODAY, '17:05'))] };
    expect(evening.shouldAutoShow({ ...base, state: { ...NO_STATE, eveningAutoShownDate: null } })).toBe(true); // (a)
    expect(evening.shouldAutoShow({ ...base, state: { ...NO_STATE, eveningAutoShownDate: TODAY } })).toBe(false); // (b)
  });

  // TC-STP-04（REQ-F4-02）
  it('TC-STP-04: 新ツールが止まっていた間に JTT が書いた当日 17:10 の停止で、起動直後に自動表示する（JTT のプロセスに問い合わせない）', () => {
    const { events } = stopEvents.parseStopEvents(fixture('stop-events/stop-events-while-down.jsonl'));
    // 入力は停止通知ファイルの中身だけ。JTT のプロセスに関わる引数はない
    expect(evening.shouldAutoShow({ now: at(TODAY, '18:00'), config: makeConfig(), state: NO_STATE, todayDoc: null, events })).toBe(true);
  });

  // TC-STP-05（REQ-6.2-06）
  it('TC-STP-05: 停止通知ファイルがない・読めないときは、例外を出さず、自動表示もエラー表示もしない', async () => {
    const path = '/ad/jtt-app/stop-events.jsonl';
    const missing = new MemFs(); // stat・readText が null を返す
    const unreadable = new MemFs({ [path]: '{"v":1,"type":"stop","at":"2026-11-26T08:10:00.000Z"}\n' });
    unreadable.failRead = () => true; // 例外を投げる

    for (const fs of [missing, unreadable]) {
      const result = await stopEvents.readStopEvents(path, fs);
      expect(result.events).toEqual([]);
      // 戻り値は events・skipped だけ（エラー表示用の値がない）
      expect(Object.keys(result).sort()).toEqual(['events', 'skipped']);
      const show = evening.shouldAutoShow({ now: at(TODAY, '18:00'), config: makeConfig(), state: NO_STATE, todayDoc: null, events: result.events });
      expect(show).toBe(false);
    }
  });
});
