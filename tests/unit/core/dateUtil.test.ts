/**
 * core/dateUtil（テスト設計 2.2.1。TC-DATE-01・02）
 */
import { describe, expect, it } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { dateUtil } from '../../subjects';

describe('core/dateUtil', () => {
  // TC-DATE-01（REQ-F2-06）
  it('TC-DATE-01: businessDaysBefore は当日を含まず、土日を飛ばして新しい順に返す', () => {
    expect(dateUtil.businessDaysBefore('2026-11-30', 5)).toEqual([
      '2026-11-27',
      '2026-11-26',
      '2026-11-25',
      '2026-11-24',
      '2026-11-23',
    ]);
  });
});

describeBeta('core/dateUtil（β）', () => {
  // TC-DATE-02（REQ-F9-09）
  it('TC-DATE-02: ISO 週（日曜は同じ週）と前週', () => {
    expect(dateUtil.isoWeekId('2026-11-27')).toBe('2026-W48');
    expect(dateUtil.isoWeekId('2026-11-29')).toBe('2026-W48');
    expect(dateUtil.prevWeekId('2026-W49', 1)).toBe('2026-W48');
  });
});
