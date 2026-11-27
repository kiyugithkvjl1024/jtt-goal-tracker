/**
 * copilot/textRules（テスト設計 2.2.4。TC-TXT-01・02）
 */
import { describe, expect, it } from 'vitest';
import { textRules } from '../../subjects';

describe('copilot/textRules', () => {
  // TC-TXT-01（REQ-3.3-01, REQ-3.3-02, REQ-3.1-P4）
  it('TC-TXT-01: 評価語・否定語・「あなた」を含む文を検出し、事実だけの文は通す', () => {
    for (const t of ['未達です', '遅れている', 'サボり', 'あなたは']) {
      expect(textRules.containsForbidden(t, { stuckDraft: false }), t).toBe(true);
    }
    expect(textRules.containsForbidden('PROJ-123 に 3.0h を記録', { stuckDraft: false })).toBe(false);
  });

  // TC-TXT-02（REQ-F4-12）
  it('TC-TXT-02: 「詰まった」「難航した」は仮案のときだけ禁止語', () => {
    for (const t of ['詰まった', '難航した']) {
      expect(textRules.containsForbidden(t, { stuckDraft: true }), t).toBe(true); // (a)
      expect(textRules.containsForbidden(t, { stuckDraft: false }), t).toBe(false); // (b)
    }
  });
});
