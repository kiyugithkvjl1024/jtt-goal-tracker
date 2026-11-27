/**
 * 【モック実装】features/stalled（設計 5.1.4・D-40）
 * 本実装 src/features/stalled.js に置き換わる。Copilot を使わない（TC-STA-05）。
 */
import type { StalledModule } from '../../../targets/features';
import type { DailyDoc, Goal } from '../../../targets/types';
import { businessDaysBefore } from '../core/dateUtil';

export function findStalledGoals({
  today,
  goals,
  docsByDate,
  days,
}: {
  today: string;
  goals: Goal[];
  docsByDate: { [date: string]: DailyDoc };
  days: number;
}): { goalId: string; name: string }[] {
  const period = businessDaysBefore(today, days);
  const first = period[period.length - 1];
  const dates = Object.keys(docsByDate).filter((d) => d < today).sort();
  // 使い始めて間もない（最も古い daily md が期間の初日より後）なら判定しない
  if (!dates.length || dates[0] > first) return [];
  const docs = period.map((d) => docsByDate[d]).filter((d): d is DailyDoc => !!d);
  return goals
    .filter((g) => g.status === 'active') // paused は対象外（D-10）
    .filter((g) => !docs.some((doc) => doc.results.goals.some((r) => r.id === g.id)))
    .map((g) => ({ goalId: g.id, name: g.name }));
}

const _check: StalledModule = { findStalledGoals };
void _check;
