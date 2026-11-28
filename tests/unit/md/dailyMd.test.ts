/**
 * md/dailyMd（テスト設計 2.2.2。TC-DMD-01〜05）
 */
import { describe, expect, it } from 'vitest';
import { fixture, makeDoc } from '../../helpers/fixtures';
import { dailyMd } from '../../subjects';

const EXAMPLE = fixture('daily/example-5.3.md');

/** `## ` の見出しを順に返す */
const h2 = (text: string) => text.split('\n').filter((l) => /^## /.test(l));

describe('md/dailyMd', () => {
  // TC-DMD-01（REQ-5.3-01, 02, 04, 05, 06, 07, 09, 10, 12, REQ-3.1-P2）
  it('TC-DMD-01: 要件 5.3 の例を往復して同じテキストになり、各値と節の順が正しい', () => {
    const doc = dailyMd.parseDaily(EXAMPLE, '2026-11-26');
    expect(dailyMd.serializeDaily(doc)).toBe(EXAMPLE);

    expect(doc.date).toBe('2026-11-26');
    expect(doc.generated).toBe(true);
    expect(doc.morning.candidates).toEqual(['PROJ-123 〇〇の実装', 'G2 の調査']);
    expect(doc.morning.ifThenRewrites).toHaveLength(1);
    const g1 = doc.results.goals.find((g) => g.id === 'G1');
    expect(g1?.progress).toBe('PROJ-123 のレビュー指摘を反映し、修正方針が決まった');
    expect(g1?.work).toEqual([{ key: 'PROJ-123', hours: 1.5 }]);
    expect(doc.results.outside).toEqual([{ key: 'PROJ-456', hours: 0.5 }]);
    expect(doc.ifThens).toHaveLength(1);
    expect(doc.raw.highlights).toEqual([{ text: 'PROJ-123 〇〇の実装', goalId: null }]);
    expect(doc.raw.worklog).toEqual([
      { key: 'PROJ-123', hours: 1.5 },
      { key: 'PROJ-456', hours: 0.5 },
    ]);

    expect(h2(EXAMPLE)).toEqual(['## 朝', '## 実績（目標別）', '## 今日分かったこと', '## 明日の一手', '## 生データ']);
    // 目標の節の中で「前進」が「関連作業」より前（P2）
    const lines = EXAMPLE.split('\n');
    expect(lines.findIndex((l) => l.startsWith('- 前進:'))).toBeLessThan(lines.findIndex((l) => l.startsWith('- 関連作業:')));
  });

  // TC-DMD-02（REQ-5.3-03）
  it('TC-DMD-02: 仮案を表示しなかった日は stuckDraft の行を書かない', () => {
    const a = dailyMd.serializeDaily(makeDoc('2026-11-26', { stuckDraftKeys: [] }));
    const b = dailyMd.serializeDaily(makeDoc('2026-11-26', { stuckDraftKeys: ['PROJ-123'] }));
    expect(a).not.toMatch(/^stuckDraft:/m);
    expect(b).toMatch(/^stuckDraft: PROJ-123$/m);
  });

  // TC-DMD-03（REQ-5.3-08）
  it('TC-DMD-03: 今日分かったことが0件なら見出しごと書かない', () => {
    const text = dailyMd.serializeDaily(
      makeDoc('2026-11-26', { learnings: [], raw: { highlights: [{ text: 'H', goalId: null }], stuck: [], worklog: [] } }),
    );
    expect(text).not.toContain('## 今日分かったこと');
  });

  // TC-DMD-04（REQ-5.3-11）
  it('TC-DMD-04: 詰まりの出所の3種を書き分け、読み直すと元に戻る', () => {
    const doc = makeDoc('2026-11-26', {
      raw: {
        stuck: [
          { text: 'S1', origin: 'self' },
          { text: 'S2', origin: 'draftAsIs' },
          { text: 'S3', origin: 'draftEdited' },
        ],
      },
    });
    const text = dailyMd.serializeDaily(doc);
    expect(text).toContain('- 詰まり: S1 （出所: 本人）');
    expect(text).toContain('- 詰まり: S2 （出所: 仮案そのまま）');
    expect(text).toContain('- 詰まり: S3 （出所: 仮案を修正）');
    expect(dailyMd.parseDaily(text, '2026-11-26').raw.stuck.map((s) => s.origin)).toEqual(['self', 'draftAsIs', 'draftEdited']);

    // (b) 2行の仮案を「そのまま使う」で採用した詰まり：保存して読み直しても、2行の原文と出所が元に戻る（D-55）
    const two = 'PROJ-123 に当日 3.0h の作業時間を記録（見積もり 2.0h）\nPROJ-130 に当日 2.5h の作業時間を記録（見積もり なし）';
    const doc2 = makeDoc('2026-11-26', { raw: { stuck: [{ text: two, origin: 'draftAsIs' }, { text: 'S4', origin: 'self' }] } });
    const text2 = dailyMd.serializeDaily(doc2);
    expect(text2).toContain(
      '- 詰まり: PROJ-123 に当日 3.0h の作業時間を記録（見積もり 2.0h）\n  PROJ-130 に当日 2.5h の作業時間を記録（見積もり なし） （出所: 仮案そのまま）\n- 詰まり: S4 （出所: 本人）',
    );
    const reread = dailyMd.parseDaily(text2, '2026-11-26');
    expect(reread.raw.stuck).toEqual([
      { text: two, origin: 'draftAsIs' },
      { text: 'S4', origin: 'self' },
    ]);
    expect(dailyMd.serializeDaily(reread)).toBe(text2);
  });

  // TC-DMD-05（REQ-5.3-14）
  it('TC-DMD-05: 本人が書き換えた候補を読み込みに反映し、本人が足した節は内容を変えずに残す', () => {
    const edited = fixture('daily/example-5.3-user-edited.md');
    const doc = dailyMd.parseDaily(edited, '2026-11-26');
    expect(doc.morning.candidates).toEqual(['PROJ-123 〇〇の実装', 'G1 レビュー観点の整理']);
    const out = dailyMd.serializeDaily(doc);
    const memo = edited.slice(edited.indexOf('## メモ'));
    expect(out).toContain(memo);
    expect(out).toBe(edited);
  });
});
