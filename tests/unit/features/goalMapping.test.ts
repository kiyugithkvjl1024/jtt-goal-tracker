/**
 * features/goalMapping（テスト設計 2.2.5。TC-MAP-01・02）
 */
import { describe, expect, it } from 'vitest';
import { standardGoals } from '../../helpers/fixtures';
import { goalMapping } from '../../subjects';

describe('features/goalMapping', () => {
  const goals = standardGoals();

  // TC-MAP-01（REQ-F4-17, REQ-F2-04）
  it('TC-MAP-01: 関連のキー完全一致・キーワード部分一致で紐付け、どちらにも当たらなければ空', () => {
    expect(goalMapping.mapTicketToGoals({ key: 'PROJ-123', summary: '〇〇の実装' }, goals)).toEqual(['G1']); // (a)
    expect(goalMapping.mapTicketToGoals({ key: 'PROJ-900', summary: '設計レビューの準備' }, goals)).toEqual(['G1']); // (b)
    expect(goalMapping.mapTicketToGoals({ key: 'PROJ-456', summary: '問い合わせ対応' }, goals)).toEqual([]); // (c)
  });

  // TC-MAP-02（REQ-F4-19）
  it('TC-MAP-02: 自由入力で目標を選んだハイライトはその目標だけ、紐付かないものは空', () => {
    expect(goalMapping.goalsForHighlight({ text: '観点表を作った', goalId: 'G2' }, goals)).toEqual(['G2']); // (a)
    expect(goalMapping.goalsForHighlight({ text: '雑務', goalId: null }, goals)).toEqual([]); // (b)
  });
});
