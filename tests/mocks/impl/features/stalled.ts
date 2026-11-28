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
  // 当日より前の直近 N 営業日（初日を含む）。使い始めの時期を除く扱いはしない（要件 F2・D-40）
  const period = businessDaysBefore(today, days);
  const docs = period.map((d) => docsByDate[d]).filter((d): d is DailyDoc => !!d);
  return goals
    .filter((g) => g.status === 'active') // paused は対象外（D-10）
    .filter((g) => !docs.some((doc) => doc.results.goals.some((r) => r.id === g.id)))
    .map((g) => ({ goalId: g.id, name: g.name }));
}

const _check: StalledModule = { findStalledGoals };
void _check;
