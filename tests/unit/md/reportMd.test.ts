/**
 * md/reportMd（β。テスト設計 2.2.2。TC-RMD-01）
 */
import { expect, it } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { reportMd } from '../../subjects';
import type { Report } from '../../targets/md';

describeBeta('md/reportMd（β）', () => {
  // TC-RMD-01（REQ-F8-02, REQ-F8-06, REQ-7-09）
  it('TC-RMD-01: 見出しの順が要件 F8 の構成どおりで、達成率などの表記がない', () => {
    const report: Report = {
      from: '2026-11-01',
      to: '2026-11-27',
      generated: true,
      goals: [
        {
          id: 'G1',
          name: '設計レビューの質を上げる',
          mark: 'レビュー指摘が採用され修正につながった',
          summary: '観点表ができ、レビューで使われた',
          progress: [{ date: '2026-11-24', text: '観点表を作った' }],
          highlights: [{ date: '2026-11-24', text: 'レビュー観点を一覧にした' }],
          work: [{ key: 'PROJ-123', hours: 3.5 }],
        },
        { id: 'G2', name: 'テスト自動化を広げる', mark: '', summary: null, progress: [], highlights: [], work: [{ key: 'PROJ-200', hours: 1.0 }] },
      ],
      outside: { highlights: [], work: [{ key: 'PROJ-456', hours: 0.5 }] },
      commonLearnings: { summary: '環境差分の確認を先にする', items: [{ date: '2026-11-25', text: 'L1' }] },
    };
    const text = reportMd.serializeReport(report);
    const heads = text.split('\n').filter((l) => /^#{2,3} /.test(l));
    expect(heads).toEqual([
      '## G1: 設計レビューの質を上げる',
      '### 前進',
      '### 本人の記録（原文）',
      '### 関連作業',
      '## G2: テスト自動化を広げる',
      '### 前進',
      '### 関連作業',
      '## 目標外',
      '### 関連作業',
      '## 分かったこと（共通）',
    ]);
    const lines = text.split('\n');
    expect(lines[lines.indexOf('## G1: 設計レビューの質を上げる') + 1]).toBe('（前進の目印: レビュー指摘が採用され修正につながった）');
    expect(text).not.toMatch(/達成率|達成|未達|%|％/);
  });
});
