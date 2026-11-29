/**
 * jtt/stopEvents と features/evening.shouldAutoShow（テスト設計 2.2.3。TC-STP-01〜06。06 は手動テストから移した分）
 * 時刻はローカル（TZ=Asia/Tokyo）。
 */
import { describe, expect, it } from 'vitest';
import { at, fixture, makeConfig, makeDoc, TODAY } from '../../helpers/fixtures';
import { MemFs } from '../../helpers/memFs';
import { dateUtil, evening, state, stopEvents } from '../../subjects';
import type { AppState, DailyDoc, StopEvent } from '../../targets/types';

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

// ---------------------------------------------------------------------------
// 手動テストから移した分（manual-reduction-log.md。TC-MAN-10 の「いつ出るか・何回出るか」の条件判定）
// 設計 3.1.2・7.4 の判定の順（読む条件 → 停止通知の読み取り → 自動表示の判定）を、60秒間隔・起動時1回の判定を
// 前提として、時刻を1分ずつ進めて流す。60秒ごとの呼び出し・表示後の state の保存はテストの simulate が行う。
// したがってここで固定するのは、その前提での判定関数（shouldCheckEvening・readStopEvents・shouldAutoShow・parseState）の結果まで。
// main が実際に60秒ごと・起動直後に判定すること、state.json を実際に保存すること、画面が開くことは TC-AGT-10 で確かめる（Codex 指摘 M-01）。
// ---------------------------------------------------------------------------

describe('jtt/stopEvents・features/evening.shouldAutoShow（TC-MAN から移した分）', () => {
  const PATH = '/ad/jtt-app/stop-events.jsonl';
  const line = (d: Date) => JSON.stringify({ v: 1, type: 'stop', at: d.toISOString() });

  /**
   * from から to まで、60秒ごとに判定する。stops は JTT が停止通知を書く時刻（その時刻を過ぎたらファイルに1行増える）。
   * 自動表示したら state.json に当日を書き、以降の判定は保存した state を読み直して行う。戻り値は自動表示した時刻の一覧。
   */
  async function simulate(opts: {
    from: Date;
    to: Date;
    stops: Date[];
    showAfter: string;
    stateText: string;
    todayDoc?: DailyDoc | null;
  }): Promise<{ shownAt: Date[]; stateText: string }> {
    const fs = new MemFs();
    const config = makeConfig({ evening: { showAfter: opts.showAfter } });
    let stateText = opts.stateText;
    const shownAt: Date[] = [];
    for (let t = opts.from.getTime(); t <= opts.to.getTime(); t += 60_000) {
      const now = new Date(t);
      const written = opts.stops.filter((s) => s.getTime() <= t);
      if (written.length) fs.put(PATH, written.map(line).join('\n') + '\n');
      const st = state.parseState(stateText);
      const todayDoc = opts.todayDoc ?? null;
      if (!stopEvents.shouldCheckEvening({ now, config, state: st, todayDoc })) continue;
      const { events } = await stopEvents.readStopEvents(PATH, fs);
      if (evening.shouldAutoShow({ now, config, state: st, todayDoc, events })) {
        shownAt.push(now);
        stateText = state.serializeState({ ...st, eveningAutoShownDate: dateUtil.toDateStr(now) });
      }
    }
    return { shownAt, stateText };
  }

  const EMPTY_STATE = state.serializeState({ morningNotifiedDate: null, eveningAutoShownDate: null });

  // TC-STP-06（REQ-F4-01, REQ-F4-02, REQ-F4-04）
  it('TC-STP-06: showAfter 前の停止では出ず、showAfter 後の停止から60秒以内に1回だけ出る。2回目の停止・再起動・夕の記録後は出ない。止まっていた日は起動時に出る', async () => {
    // (a)〜(c) showAfter を 17:05 にした日（手動の手順の「現在時刻＋5分」に当たる）。判定は 16:58:17 から1分ごと
    const run = await simulate({
      from: at(TODAY, '16:58', 17),
      to: at(TODAY, '19:00', 17),
      stops: [at(TODAY, '17:02'), at(TODAY, '17:20', 30), at(TODAY, '17:40')],
      showAfter: '17:05',
      stateText: EMPTY_STATE,
    });
    // (a) 17:02 の停止（showAfter 前）では出ない (b) 17:20:30 の停止の後、最初の判定（17:21:17）で出る
    expect(run.shownAt.map((d) => d.getTime())).toEqual([at(TODAY, '17:21', 17).getTime()]);
    const latencySec = (run.shownAt[0].getTime() - at(TODAY, '17:20', 30).getTime()) / 1000;
    expect(latencySec).toBeGreaterThan(0);
    expect(latencySec).toBeLessThanOrEqual(60);
    // (c) 17:40 の2回目の停止では出ない（1日1回）。保存した state を読み直しても同じ（アプリを再起動しても出ない）
    expect(state.parseState(run.stateText).eveningAutoShownDate).toBe(TODAY);
    const restarted = await simulate({ from: at(TODAY, '19:05'), to: at(TODAY, '19:05'), stops: [at(TODAY, '17:20', 30)], showAfter: '17:05', stateText: run.stateText });
    expect(restarted.shownAt).toEqual([]);

    // 停止の秒がどこでも、判定の間隔（60秒）を超えて遅れない
    for (const sec of [0, 1, 29, 59]) {
      const r = await simulate({ from: at(TODAY, '17:10', 17), to: at(TODAY, '17:40', 17), stops: [at(TODAY, '17:20', sec)], showAfter: '17:05', stateText: EMPTY_STATE });
      expect(r.shownAt).toHaveLength(1);
      expect((r.shownAt[0].getTime() - at(TODAY, '17:20', sec).getTime()) / 1000, `stop at 17:20:${sec}`).toBeLessThanOrEqual(60);
    }

    // (d) 新ツールが止まっていた日：JTT が 17:20:30 に書いた停止通知を、19:00 の起動時の1回の判定で拾う（JTT の起動は不要）
    const startup = await simulate({ from: at(TODAY, '19:00'), to: at(TODAY, '19:00'), stops: [at(TODAY, '17:20', 30)], showAfter: '17:05', stateText: '' });
    expect(startup.shownAt).toHaveLength(1);

    // (e) トレイから先に夕を記録した日（当日の daily md に「生データ」がある）は、後の停止でも自動では出さない
    const recorded = makeDoc(TODAY, { raw: { highlights: [], stuck: [], worklog: [{ key: 'PROJ-123', hours: 1.0 }] } });
    const afterManual = await simulate({
      from: at(TODAY, '17:10', 17),
      to: at(TODAY, '18:00', 17),
      stops: [at(TODAY, '17:20', 30)],
      showAfter: '17:05',
      stateText: EMPTY_STATE,
      todayDoc: recorded,
    });
    expect(afterManual.shownAt).toEqual([]);
  });
});
