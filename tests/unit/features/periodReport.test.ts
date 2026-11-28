/**
 * features/periodReport（β。テスト設計 2.2.8。TC-PRP-01〜05）
 * TC-PRP-04 は設計 4.8（D-33）の β の追加語で確かめる。評価語は弾き、事実の記述は通す（テスト設計 3章 #5 は解消済み）。
 */
import { expect, it } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { makeDoc, standardGoals } from '../../helpers/fixtures';
import { periodReport, reportMd } from '../../subjects';
import type { DailyDoc } from '../../targets/types';

const G1 = (progress: string | null, hours: number) => ({ id: 'G1', name: '設計レビューの質を上げる', progress, work: [{ key: 'PROJ-123', hours }] });
const G2 = { id: 'G2', name: 'テスト自動化を広げる', progress: null, work: [{ key: 'PROJ-200', hours: 1.0 }] };

function docs(): DailyDoc[] {
  return [
    makeDoc('2026-11-24', {
      goals: [G1('観点表を作った', 1.5)],
      learnings: ['L1'],
      ifThens: ['もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く'],
      raw: { highlights: [{ text: 'PROJ-123 〇〇の実装', goalId: null }], stuck: [{ text: '詰まりの原文S1', origin: 'self' }] },
    }),
    makeDoc('2026-11-25', {
      goals: [G1('指摘が修正に反映された', 2.0), G2],
      outside: [{ key: 'PROJ-456', hours: 0.5 }],
      learnings: ['L2'],
      raw: { highlights: [{ text: '雑務の整理', goalId: null }], stuck: [{ text: '詰まりの原文S2', origin: 'draftAsIs' }] },
    }),
    makeDoc('2026-11-26', { goals: [G2] }),
  ];
}

describeBeta('features/periodReport（β）', () => {
  // TC-PRP-01（REQ-F8-11）
  it('TC-PRP-01: 期間は当日以前で、終了日から maxMonths か月まで', () => {
    const base = { today: '2026-11-27', maxMonths: 6 };
    expect(periodReport.validateRange({ ...base, from: '2026-05-27', to: '2026-11-27' })).toBe(true); // (a)
    expect(periodReport.validateRange({ ...base, from: '2026-05-26', to: '2026-11-27' })).toBe(false); // (b)
    expect(periodReport.validateRange({ ...base, from: '2026-11-01', to: '2026-11-28' })).toBe(false); // (c)
  });

  // TC-PRP-02（REQ-F8-02, 03, 04, 05）
  it('TC-PRP-02: 目標ごとに日付つきの前進・ハイライト原文・関連作業の合計を並べ、分かったことは共通に置く', () => {
    const r = periodReport.collectReport({ from: '2026-11-24', to: '2026-11-26', goals: standardGoals(), docs: docs() });
    const g1 = r.goals.find((g) => g.id === 'G1')!;
    expect(g1.progress).toEqual([
      { date: '2026-11-24', text: '観点表を作った' },
      { date: '2026-11-25', text: '指摘が修正に反映された' },
    ]);
    expect(g1.highlights).toEqual([{ date: '2026-11-24', text: 'PROJ-123 〇〇の実装' }]);
    expect(g1.work).toEqual([{ key: 'PROJ-123', hours: 3.5 }]);
    const text = reportMd.serializeReport(r);
    expect(text).toContain('- PROJ-123（3.5h）');
    const g2part = text.split('## G2: テスト自動化を広げる')[1].split('\n## ')[0];
    expect(g2part).toContain('この期間は前進の記録がありません');
    expect(r.commonLearnings.items).toEqual([
      { date: '2026-11-24', text: 'L1' },
      { date: '2026-11-25', text: 'L2' },
    ]);
    expect(text.split('## 分かったこと（共通）')[0]).not.toMatch(/L1|L2/); // 目標別には入らない
    expect(r.outside.highlights).toEqual([{ date: '2026-11-25', text: '雑務の整理' }]);
  });

  // TC-PRP-03（REQ-F8-10）
  it('TC-PRP-03: 入力は ID・名前・目印、前進・関連作業・分かったこと・ハイライトだけ（なぜ・詰まり・if-then・仮案そのままの日の分かったことは除く）', () => {
    const d = docs();
    const r = periodReport.collectReport({ from: '2026-11-24', to: '2026-11-26', goals: standardGoals(), docs: d });
    const text = periodReport.buildReportInput(r, standardGoals(), d);
    for (const s of ['G1', '設計レビューの質を上げる', 'レビュー指摘が採用され修正につながった', '観点表を作った', 'PROJ-123（3.5h）', 'L1', 'PROJ-123 〇〇の実装']) {
      expect(text, s).toContain(s);
    }
    for (const s of ['手戻りを減らしたいから', '詰まりの原文S1', '詰まりの原文S2', 'もし朝', 'L2']) expect(text, s).not.toContain(s);
  });

  // TC-PRP-04（REQ-F8-06, REQ-F8-07）
  it('TC-PRP-04: 前進のない目標の要約、評価語（達成した・不足している）、達成率の表記を含む出力は不合格', () => {
    const opts = { goalIds: ['G1', 'G2'], goalsWithProgress: ['G1'], allowedKeys: ['PROJ-123', 'PROJ-200', 'PROJ-456'] };
    const ok = '### G1\n- 前進の要約: 観点表ができ、指摘が修正に反映された\n## 分かったこと（共通）\n- 要約: 環境差分の確認を先にすると進めやすい';
    expect(periodReport.validateReportOutput(ok, opts).ok).toBe(true); // (a)
    expect(periodReport.validateReportOutput(`${ok}\n### G2\n- 前進の要約: CI を整えた`, opts).ok).toBe(false); // (b)
    expect(periodReport.validateReportOutput(ok.replace('観点表ができ、指摘が修正に反映された', 'G1 を達成した'), opts).ok).toBe(false); // (c)
    expect(periodReport.validateReportOutput(ok.replace('環境差分の確認を先にすると進めやすい', 'レビューが不足している'), opts).ok).toBe(false); // (d)
    expect(periodReport.validateReportOutput(ok.replace('観点表ができ、指摘が修正に反映された', '達成率 80%'), opts).ok).toBe(false); // (e)
    // (f) 事実の記述（％・「不足分」）は評価語として弾かない（設計 4.8・D-33）
    expect(periodReport.validateReportOutput(ok.replace('観点表ができ、指摘が修正に反映された', 'カバレッジを 80% にし、不足分のテストを足した'), opts).ok).toBe(true);
  });

  // TC-PRP-05（REQ-F8-09）
  it('TC-PRP-05: AI の要約の有無で見出しの並びは同じで、要約なしでも日別の記録はそろう', () => {
    const base = periodReport.collectReport({ from: '2026-11-24', to: '2026-11-26', goals: standardGoals(), docs: docs() });
    const withAi = {
      ...base,
      generated: true,
      goals: base.goals.map((g) => (g.id === 'G1' ? { ...g, summary: '観点表ができた' } : g)),
      commonLearnings: { ...base.commonLearnings, summary: '確認を先にする' },
    };
    const a = reportMd.serializeReport(base);
    const b = reportMd.serializeReport(withAi);
    const heads = (t: string) => t.split('\n').filter((l) => /^#{1,3} /.test(l));
    expect(heads(a)).toEqual(heads(b));
    expect(a.split('\n')).toContain('- 要約:');
    for (const s of ['- 2026-11-24: 観点表を作った', '- 2026-11-25: 指摘が修正に反映された', '- 2026-11-24: PROJ-123 〇〇の実装', '- PROJ-123（3.5h）', '- 2026-11-24: L1']) {
      expect(a, s).toContain(s);
    }
  });
});
