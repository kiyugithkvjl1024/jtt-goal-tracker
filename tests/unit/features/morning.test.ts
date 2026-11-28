/**
 * features/morning（テスト設計 2.2.5。TC-MOR-01〜12）
 * 朝の①②は前日の daily md だけを使う（設計 5.1.2・D-38）。
 */
import { describe, expect, it } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { makeDeps } from '../../helpers/deps';
import { at, dailyPath, fixture, GOALS_MD, makeDoc, standardGoals, standardWorklogs, TODAY } from '../../helpers/fixtures';
import { dailyMd, evening, goalsMd, morning } from '../../subjects';
import type { Ticket } from '../../targets/types';

const goalsDoc = () => goalsMd.parseGoals(GOALS_MD);
const prevDoc = () => dailyMd.parseDaily(fixture('daily/2026-11-25.md'), '2026-11-25');
const T123: Ticket = { key: 'PROJ-123', summary: '〇〇の実装', estimateHours: 2.0, spentHours: 10.0 };
const T777: Ticket = { key: 'PROJ-777', summary: '社内勉強会の準備', estimateHours: null, spentHours: null };
const T200: Ticket = { key: 'PROJ-200', summary: 'CI 設定', estimateHours: null, spentHours: 1.0 };

describe('features/morning', () => {
  // TC-MOR-01（REQ-F2-02, REQ-3.1-P2, P3, P7）
  it('TC-MOR-01: 前日の前進を「なぜ」と一緒に先頭に出し、前日の if-then を出す', () => {
    const v = morning.buildMorningView({ today: TODAY, prevDoc: prevDoc(), goalsDoc: goalsDoc(), recentDocs: [] });
    expect(v.progress[0]).toEqual({ goalId: 'G1', name: '設計レビューの質を上げる', why: '手戻りを減らしたいから', text: 'X' });
    expect(v.ifThens).toEqual(['もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く']);
    expect(v.prevDate).toBe('2026-11-25');
  });

  // TC-MOR-02（REQ-F2-02）
  it('TC-MOR-02: 朝に使う daily md は前日のもので、前日がなければさかのぼらない', () => {
    expect(morning.findPreviousDaily(TODAY, ['2026-11-24', '2026-11-25'])).toBe('2026-11-25'); // (a)
    expect(morning.findPreviousDaily(TODAY, ['2026-11-20', '2026-11-24'])).toBeNull(); // (b) 前日なし
    expect(morning.findPreviousDaily(TODAY, ['2026-11-25', TODAY])).toBe('2026-11-25'); // (c) 当日のファイルは使わない
  });

  // TC-MOR-03（REQ-F2-03, REQ-F2-04, REQ-3.1-P3）
  it('TC-MOR-03: 書き換えた if-then は書き換え後の文だけが先頭に出る', () => {
    const c = morning.buildTodayCandidates({ ifThens: ['もしC なら、D'], weeklyCandidate: null, inProgress: [T123], goals: standardGoals() });
    expect(c[0]).toMatchObject({ text: 'もしC なら、D', source: 'ifThen' });
    expect(JSON.stringify(c)).not.toContain('もしA なら、B');
  });

  // TC-MOR-04（REQ-F2-04）
  it('TC-MOR-04: 取り下げた if-then は候補に出ない', () => {
    const c = morning.buildTodayCandidates({ ifThens: [], weeklyCandidate: null, inProgress: [T123], goals: standardGoals() });
    expect(c.some((x) => x.source === 'ifThen')).toBe(false);
  });

  // TC-MOR-05（REQ-F2-04）
  it('TC-MOR-05: if-then → 目標に紐付く進行中チケット → 候補にならなかった目標 の順で最大3件。紐付かないチケットは入らない', () => {
    const c = morning.buildTodayCandidates({
      ifThens: ['もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く'],
      weeklyCandidate: null,
      inProgress: [T123, T777],
      goals: standardGoals(),
    });
    expect(c.map((x) => [x.source, x.text])).toEqual([
      ['ifThen', 'もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く'],
      ['ticket', 'PROJ-123 〇〇の実装'],
      ['goal', 'G2 テスト自動化を広げる'],
    ]);
    expect(JSON.stringify(c)).not.toContain('PROJ-777');
    expect(c.length).toBeLessThanOrEqual(3);
  });

  // TC-MOR-06（REQ-F2-03, REQ-F2-04, REQ-5.3-04, REQ-5.3-05）
  it('TC-MOR-06: 「これで始める」で、選んだ候補と if-then の書き換えを当日の daily md の「朝」に書く（候補0件でも書き換えは書く）', async () => {
    const d = morning.applyMorningCommit(null, {
      date: TODAY,
      selected: ['PROJ-123 〇〇の実装', '自由入力の候補'],
      rewrites: [{ original: 'もしA なら、B', text: 'もしC なら、D' }],
    });
    expect(d).not.toBeNull();
    const text = dailyMd.serializeDaily(d!);
    const lines = text.split('\n');
    const i = lines.indexOf('## 朝');
    expect(i).toBeGreaterThan(-1);
    expect(lines[i + 1]).toBe('- 今日の候補: PROJ-123 〇〇の実装, 自由入力の候補');
    expect(lines[i + 2]).toBe('- if-then の書き換え: もしC なら、D');

    // (b) 候補0件・書き換え1件：確定した書き換えは保存する（commitMorning が当日の daily md に書く）
    const t = makeDeps({ now: at(TODAY, '08:40') });
    expect(await morning.commitMorning({ selected: [], rewrites: [{ original: 'もしA なら、B', text: 'もしC なら、D' }] }, t.deps)).toEqual({ ok: true });
    const saved = t.fs.get(dailyPath(TODAY))!;
    expect(saved).toContain('- if-then の書き換え: もしC なら、D');
    expect(saved).not.toContain('- 今日の候補:');
  });

  // TC-MOR-07（REQ-F2-04）
  it('TC-MOR-07: 0件を選んでもエラーにならず、書く内容がないので null', () => {
    expect(morning.applyMorningCommit(null, { date: TODAY, selected: [], rewrites: [] })).toBeNull();
  });

  // TC-MOR-10（REQ-F6-08, REQ-6.2-04）
  it('TC-MOR-10: Jira の取得に失敗しても、①②④はローカルの md から作り、③は if-then と目標の候補だけで出す', () => {
    const v = morning.buildMorningView({ today: TODAY, prevDoc: prevDoc(), goalsDoc: goalsDoc(), recentDocs: [] });
    expect(v.progress).toHaveLength(1);
    expect(v.ifThens).toHaveLength(1);
    expect(Array.isArray(v.stalled)).toBe(true);
    const c = morning.buildTodayCandidates({ ifThens: v.ifThens, weeklyCandidate: null, inProgress: null, goals: standardGoals() });
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((x) => x.source === 'ifThen' || x.source === 'goal')).toBe(true);
  });

  // TC-MOR-11（REQ-F1-05, REQ-6.2-07）
  it('TC-MOR-11: goals.md がなくても朝が動く（目標由来の候補と止まっている目標は出さない）', () => {
    const v = morning.buildMorningView({ today: TODAY, prevDoc: prevDoc(), goalsDoc: null, recentDocs: [] });
    expect(v.goalsMissing).toBe(true);
    expect(v.stalled).toEqual([]);
    const c = morning.buildTodayCandidates({ ifThens: v.ifThens, weeklyCandidate: null, inProgress: [T200], goals: null });
    expect(c.some((x) => x.source === 'goal')).toBe(false);
    expect(c.some((x) => x.source === 'ifThen')).toBe(true);
    expect(c.some((x) => x.source === 'ticket')).toBe(true);
  });

  // TC-MOR-12（REQ-3.1-P5, REQ-6.2-08）
  it('TC-MOR-12: 記録がない日があっても、朝の表示データに抜けについての言及がない', () => {
    const d1120 = makeDoc('2026-11-20', {
      goals: [{ id: 'G1', name: '設計レビューの質を上げる', progress: '観点表を作った', work: [{ key: 'PROJ-123', hours: 1.0 }] }],
      ifThens: ['もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く'],
    });
    // 11-23〜11-25 は daily md がない。前回の daily md は 11-20
    const prev = morning.findPreviousDaily(TODAY, ['2026-11-20']);
    const v = morning.buildMorningView({ today: TODAY, prevDoc: prev ? d1120 : null, goalsDoc: goalsDoc(), recentDocs: [d1120] });
    const json = JSON.stringify(v);
    for (const w of ['未記録', '連続', '抜け', '記録がない日', '日ぶり']) expect(json).not.toContain(w);
    expect(Object.keys(v).some((k) => /gap|missing(Days|Count)|streak|skip/i.test(k))).toBe(false);
  });
});

describeBeta('features/morning（β）', () => {
  // TC-MOR-08（REQ-F2-05, REQ-F9-08, REQ-6.3-02）
  it('TC-MOR-08: F9 の候補は1件だけ混ざり、全体で3件以下。if-then が先頭のまま', () => {
    const c = morning.buildTodayCandidates({
      ifThens: ['もしA なら、B', 'もしC なら、D'],
      weeklyCandidate: { goalId: 'G1', text: 'W' },
      inProgress: [T123, T200],
      goals: standardGoals(),
    });
    expect(c.length).toBeLessThanOrEqual(3);
    expect(c.filter((x) => x.source === 'weekly')).toEqual([{ text: 'W', source: 'weekly', goalIds: ['G1'] }]); // 画面のラベルは「今週の候補（F9）」
    expect(c[0].source).toBe('ifThen');
    expect(c[1].source).toBe('ifThen');
  });

  // TC-MOR-09（REQ-F2-05, REQ-F9-08）
  it('TC-MOR-09: 朝に F9 の候補を選ぶと daily md の今日の候補に入り、夕の明日の一手の候補にも使える', () => {
    const d = morning.applyMorningCommit(null, { date: TODAY, selected: ['W'], rewrites: [] });
    const text = dailyMd.serializeDaily(d!);
    expect(text).toContain('- 今日の候補: W');
    const reread = dailyMd.parseDaily(text, TODAY);
    expect(evening.buildActionCandidates(reread.morning.candidates, standardWorklogs())).toContain('W');
  });
});
