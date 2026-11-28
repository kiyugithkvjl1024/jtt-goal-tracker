/**
 * md/goalsMd（テスト設計 2.2.2。TC-GMD-01〜04）
 * 要件 5.2 の例の行末 `#` 注記は書式の説明と読み、goals.md には書かない（設計 2.3・D-09。テスト設計 3章 #13）。
 */
import { describe, expect, it } from 'vitest';
import { fixture, GOALS_MD } from '../../helpers/fixtures';
import { goalsMd } from '../../subjects';

describe('md/goalsMd', () => {
  // TC-GMD-01（REQ-5.2-01, 02, 03, 05, 06, 07）
  it('TC-GMD-01: 標準データの goals.md を解析できる', () => {
    const doc = goalsMd.parseGoals(GOALS_MD);
    expect(doc.version).toBe(1);
    expect(doc.updated).toBe('2026-11-26');
    expect(doc.goals[0]).toEqual({
      id: 'G1',
      name: '設計レビューの質を上げる',
      why: '手戻りを減らしたいから',
      mark: 'レビュー指摘が採用され修正につながった',
      status: 'active',
      related: ['PROJ-123', '設計レビュー'],
      memo: '週次メモ',
    });
  });

  // TC-GMD-02（REQ-5.2-04, REQ-5.2-06）
  it('TC-GMD-02: 前進の目印・関連が空でもエラーにならない', () => {
    const doc = goalsMd.parseGoals(fixture('goals/goals-g2-empty-fields.md'));
    const g2 = doc.goals.find((g) => g.id === 'G2');
    expect(g2?.mark).toBe('');
    expect(g2?.related).toEqual([]);
    expect(doc.warnings).toEqual([]);
  });

  // TC-GMD-03（REQ-5.2-05）
  it('TC-GMD-03: 状態 paused を読み、状態の行がなければ active', () => {
    const doc = goalsMd.parseGoals(fixture('goals/goals-status-variants.md'));
    expect(doc.goals.find((g) => g.id === 'G1')?.status).toBe('paused'); // (a)
    expect(doc.goals.find((g) => g.id === 'G2')?.status).toBe('active'); // (b)
  });

  // TC-GMD-04（REQ-5.2-02）
  it('TC-GMD-04: 解析してから文字列に戻すと同じテキストになり、見出しは G1 → G2 の順', () => {
    const out = goalsMd.serializeGoals(goalsMd.parseGoals(GOALS_MD));
    expect(out).toBe(GOALS_MD);
    const headings = out.split('\n').filter((l) => l.startsWith('## '));
    expect(headings).toEqual(['## G1: 設計レビューの質を上げる', '## G2: テスト自動化を広げる']);

    // (b) コピー用の見本（設計 2.3）と同じく、paused と空欄（前進の目印・関連・メモ）を含む goals.md もそのまま読み戻せる
    const sample = fixture('goals/goals-g2-empty-fields.md').replace('- 状態: active\n- 関連:\n', '- 状態: paused\n- 関連:\n');
    expect(sample).toContain('- 状態: paused');
    const doc = goalsMd.parseGoals(sample);
    expect(doc.goals.find((g) => g.id === 'G2')).toMatchObject({ status: 'paused', mark: '', related: [], memo: '' });
    expect(goalsMd.serializeGoals(doc)).toBe(sample);
  });
});
