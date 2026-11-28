/**
 * features/evening（テスト設計 2.2.6。TC-EVE-01〜11）
 */
import { describe, expect, it } from 'vitest';
import { fixture, makeDoc, standardGoals, standardWorklogs, TODAY } from '../../helpers/fixtures';
import { dailyMd, evening, stuckDraft } from '../../subjects';
import type { EveningAnswers } from '../../targets/types';

const NO_ANSWERS: EveningAnswers = { highlights: [], stuck: null, ifThen: null, shownDraftKeys: [] };

describe('features/evening', () => {
  // TC-EVE-01（REQ-F4-06, REQ-3.1-P8）
  it('TC-EVE-01: ハイライト候補は hours の降順で、紐付く目標の前進の目印を添える（目印が空なら添えない）', () => {
    const c = evening.buildHighlightCandidates(standardWorklogs(), standardGoals());
    expect(c.map((x) => x.key)).toEqual(['PROJ-123', 'PROJ-200', 'PROJ-456']);
    expect(c[0].marks).toEqual([{ goalId: 'G1', mark: 'レビュー指摘が採用され修正につながった' }]);
    expect(c[1].marks).toEqual([]);
  });

  // TC-EVE-02（REQ-F4-05, REQ-F4-07, REQ-F4-14, REQ-3.1-P6）
  it('TC-EVE-02: 仮案は本人が選んだときだけ回答になり、出所を付ける', () => {
    expect(evening.resolveStuckAnswer({ draftText: 'D', action: 'asIs' })).toEqual({ text: 'D', origin: 'draftAsIs' }); // (a)
    expect(evening.resolveStuckAnswer({ draftText: 'D', action: 'edit', editedText: 'D2' })).toEqual({ text: 'D2', origin: 'draftEdited' }); // (b)
    expect(evening.resolveStuckAnswer({ draftText: 'D', action: 'free', freeText: 'F' })).toEqual({ text: 'F', origin: 'self' }); // (c)
    expect(evening.resolveStuckAnswer({ draftText: 'D', action: 'delete' })).toBeNull(); // (d)
    expect(evening.resolveStuckAnswer({ draftText: 'D', action: 'skip' })).toBeNull(); // (e)
    // (f)「直す」で仮案と同じ文を確定しても、本人が直す操作をしたので「仮案を修正」（D-44）。空なら回答なし
    expect(evening.resolveStuckAnswer({ draftText: 'D', action: 'edit', editedText: 'D' })).toEqual({ text: 'D', origin: 'draftEdited' });
    expect(evening.resolveStuckAnswer({ draftText: 'D', action: 'edit', editedText: '  ' })).toBeNull();
  });

  // TC-EVE-03（REQ-F4-08）
  it('TC-EVE-03: 明日の一手の候補は 朝の候補 → 当日の worklog（hours 降順）で3件', () => {
    expect(evening.buildActionCandidates(['G2 テスト自動化を広げる'], standardWorklogs())).toEqual([
      'G2 テスト自動化を広げる',
      'PROJ-123 〇〇の実装',
      'PROJ-200 CI 設定',
    ]);
  });

  // TC-EVE-04（REQ-F4-08, REQ-3.1-P3）
  it('TC-EVE-04: if-then は「もし<状況>なら、<一手>」の形。状況の選択肢は3件', () => {
    expect(evening.formatIfThen(evening.IF_THEN_SITUATIONS[0], 'PROJ-123 のテストを書く')).toBe(
      'もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く',
    );
    expect(evening.IF_THEN_SITUATIONS).toHaveLength(3);
  });

  // TC-EVE-05（REQ-F4-15）
  it('TC-EVE-05: 前日と同じチケット・if-then でも候補から隠さない', () => {
    const prev = dailyMd.parseDaily(fixture('daily/2026-11-25.md'), '2026-11-25');
    expect(prev.raw.highlights[0].text).toContain('PROJ-123');
    expect(prev.ifThens[0]).toContain('PROJ-123');
    expect(evening.buildHighlightCandidates(standardWorklogs(), standardGoals()).map((c) => c.key)).toContain('PROJ-123');
    expect(evening.buildActionCandidates([], standardWorklogs()).some((s) => s.startsWith('PROJ-123'))).toBe(true);
  });

  // TC-EVE-06（REQ-F4-04, REQ-5.3-12）
  it('TC-EVE-06: 夕を再度開いた日は、ハイライト・明日の一手を追記し、worklog の行は置き換える', () => {
    const doc = makeDoc(TODAY, {
      ifThens: ['T1'],
      raw: { highlights: [{ text: 'H1', goalId: null }], worklog: [{ key: 'PROJ-123', hours: 1.5 }] },
    });
    const ifThen = { situation: evening.IF_THEN_SITUATIONS[1], action: 'PROJ-200 の設定を見直す' };
    const out = evening.mergeSession(doc, { ...NO_ANSWERS, highlights: [{ text: 'H2', goalId: null }], ifThen }, {
      date: TODAY,
      worklogs: [{ key: 'PROJ-123', summary: '〇〇の実装', estimateHours: 2.0, hours: 3.0 }],
    });
    expect(out!.raw.highlights.map((h) => h.text)).toEqual(['H1', 'H2']);
    expect(out!.ifThens).toEqual(['T1', evening.formatIfThen(ifThen.situation, ifThen.action)]);
    expect(out!.raw.worklog).toEqual([{ key: 'PROJ-123', hours: 3.0 }]);
  });

  // TC-EVE-07（REQ-F4-16, REQ-3.1-P1）
  it('TC-EVE-07: 全問スキップでも保存でき、worklog 行だけを持つ。警告やエラーの値がない', () => {
    const out = evening.mergeSession(null, NO_ANSWERS, { date: TODAY, worklogs: standardWorklogs() });
    expect(out).not.toBeNull();
    expect(out!.raw.worklog).toHaveLength(3);
    expect(out!.raw.highlights).toEqual([]);
    expect(out!.raw.stuck).toEqual([]);
    expect(out!.ifThens).toEqual([]);
    expect(Object.keys(out!).sort()).toEqual(Object.keys(dailyMd.emptyDaily(TODAY)).sort());
    expect(JSON.stringify(out)).not.toMatch(/warn|error|警告/i);
  });

  // TC-EVE-08（REQ-F4-18, REQ-5.3-09, 10, 11, 13）
  it('TC-EVE-08: 生データに回答の原文（数値を含む）と出所を書き、採用されなかった仮案の文はどこにもない', () => {
    const draft = 'PROJ-123 に当日 3.0h の作業時間を記録（見積もり 2.0h）';
    const stuck = evening.resolveStuckAnswer({ draftText: draft, action: 'edit', editedText: 'PROJ-123 の環境差分を確認した（3.0h）' });
    const ifThen = { situation: evening.IF_THEN_SITUATIONS[0], action: 'PROJ-123 のテストを書く' };
    const doc = evening.mergeSession(
      null,
      { highlights: [{ text: 'レビュー観点を一覧にした', goalId: 'G1' }], stuck, ifThen, shownDraftKeys: ['PROJ-123'] },
      { date: TODAY, worklogs: standardWorklogs() },
    );
    const text = dailyMd.serializeDaily(doc!);
    expect(text).toContain('- ハイライト: レビュー観点を一覧にした （目標: G1）');
    expect(text).toContain('- 詰まり: PROJ-123 の環境差分を確認した（3.0h） （出所: 仮案を修正）');
    const lines = text.split('\n');
    expect(lines[lines.indexOf('## 明日の一手') + 1]).toBe(`- ${evening.formatIfThen(ifThen.situation, ifThen.action)}`);
    expect(text).not.toContain(draft);
  });

  // TC-EVE-09（REQ-6.2-07）
  it('TC-EVE-09: goals.md がないときは、worklog をすべて目標外に書く', () => {
    const r = evening.buildResults({ highlights: [{ text: 'H', goalId: null }], stuck: [], worklog: [] }, null, standardWorklogs());
    expect(r.goals).toEqual([]);
    expect(r.outside.map((w) => w.key)).toEqual(['PROJ-123', 'PROJ-200', 'PROJ-456']);
  });

  // TC-EVE-10（REQ-F4-17, REQ-5.3-06, REQ-5.3-07）
  it('TC-EVE-10: worklog を目標別に整理し、時間はアプリが入れる。前進は空のまま', () => {
    const r = evening.buildResults({ highlights: [], stuck: [], worklog: [] }, standardGoals(), standardWorklogs());
    expect(r.goals).toEqual([
      { id: 'G1', name: '設計レビューの質を上げる', progress: null, work: [{ key: 'PROJ-123', hours: 3.0 }] },
      { id: 'G2', name: 'テスト自動化を広げる', progress: null, work: [{ key: 'PROJ-200', hours: 1.0 }] },
    ]);
    expect(r.outside).toEqual([{ key: 'PROJ-456', hours: 0.5 }]);
  });

  // TC-EVE-11（REQ-F6-08, REQ-6.2-04）
  it('TC-EVE-11: Jira の取得に失敗した日は、ハイライト候補・仮案の対象がなく、既存の worklog 行を残す', () => {
    expect(evening.buildHighlightCandidates(null, standardGoals())).toEqual([]);
    expect(stuckDraft.selectEligibleTickets(null, [], null, TODAY)).toEqual([]);
    const existing = makeDoc(TODAY, { raw: { worklog: [{ key: 'PROJ-123', hours: 1.5 }] } });
    const out = evening.mergeSession(existing, { ...NO_ANSWERS, highlights: [{ text: '自由入力のハイライト', goalId: null }] }, { date: TODAY, worklogs: null });
    expect(out!.raw.worklog).toEqual([{ key: 'PROJ-123', hours: 1.5 }]);
    expect(dailyMd.serializeDaily(out!)).toContain('- worklog: PROJ-123 1.5h');
  });
});
