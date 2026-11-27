/**
 * md/weeklyMd（β。テスト設計 2.2.2。TC-WMD-01・02）
 */
import { expect, it } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { fixture } from '../../helpers/fixtures';
import { weeklyMd } from '../../subjects';

describeBeta('md/weeklyMd（β）', () => {
  // TC-WMD-01（REQ-F9-09）
  it('TC-WMD-01: 要件 F9 の weekly md の例を解析できる', () => {
    const doc = weeklyMd.parseWeekly(fixture('weekly/2026-W48.md'));
    expect(doc.weekId).toBe('2026-W48');
    expect(doc.adopted).toHaveLength(1);
    expect(doc.adopted[0].goalId).toBe('G1');
    expect(doc.adopted[0].text).toContain('近づく可能性がある');
    expect(doc.adopted[0].basis).toContain('2026-11-24「前進」');
    expect(doc.adopted[0].adoptedDate).toBe('2026-11-27');
    expect(doc.skipped.map((s) => s.goalId)).toEqual(['G2']);
  });

  // TC-WMD-02（REQ-F9-07, REQ-F9-09）
  it('TC-WMD-02: ファイルがなければ作って採用を書き、見送りは理由の欄なしで追記する', () => {
    const a = weeklyMd.appendDecision(null, '2026-W48', {
      goalId: 'G1',
      text: '候補A',
      basis: '2026-11-24「前進」X',
      decision: 'adopt',
      date: '2026-11-27',
    });
    const al = a.split('\n');
    expect(al[0]).toBe('# 2026-W48');
    expect(al).toContain('## 採用');
    expect(al).toContain('- 目標: G1');
    expect(al).toContain('  - 候補: 候補A');
    expect(al).toContain('  - 根拠: 2026-11-24「前進」X');
    expect(al).toContain('  - 採用した日: 2026-11-27');

    const b = weeklyMd.appendDecision(a, '2026-W48', { goalId: 'G2', text: '候補B', basis: 'Y', decision: 'skip', date: '2026-11-27' });
    const bl = b.split('\n');
    const i = bl.indexOf('## 見送り');
    expect(i).toBeGreaterThan(-1);
    expect(bl[i + 1]).toBe('- 目標: G2 / 候補: 候補B');
    expect(b).not.toContain('理由');
    expect(b.startsWith(a.trimEnd())).toBe(true); // 採用の記録は残る
  });
});
