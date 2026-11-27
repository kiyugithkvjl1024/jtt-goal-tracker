/**
 * 【モック実装】features/evening（設計 5.2・2.4.4）
 * 本実装 src/features/evening.js に置き換わる。
 */
import type { EveningModule, StuckAction } from '../../../targets/features';
import type {
  AppState,
  Config,
  DailyDoc,
  EveningAnswers,
  Goal,
  HighlightCandidate,
  StopEvent,
  Stuck,
  WorkItem,
  Worklog,
} from '../../../targets/types';
import { parseHHMM, toDateStr } from '../core/dateUtil';
import { hasEveningTrigger, shouldCheckEvening } from '../jtt/stopEvents';
import { emptyDaily } from '../md/dailyMd';
import { goalsForHighlight, mapTicketToGoals } from './goalMapping';
import { clone, dedupeBy } from './util';

export const IF_THEN_SITUATIONS = Object.freeze([
  '朝、最初に計測を始めたとき',
  '昼休みから戻ったとき',
  '夕方、最後の作業に入るとき',
]);

const byHoursDesc = (a: Worklog, b: Worklog) => b.hours - a.hours || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export function buildHighlightCandidates(worklogs: Worklog[] | null, goals: Goal[] | null): HighlightCandidate[] {
  if (!worklogs) return []; // Jira 失敗時は自由入力だけ
  return [...worklogs]
    .sort(byHoursDesc)
    .slice(0, 5)
    .map((w) => ({
      key: w.key,
      summary: w.summary,
      hours: w.hours,
      marks: goals
        ? mapTicketToGoals(w, goals)
            .map((id) => goals.find((g) => g.id === id) as Goal)
            .filter((g) => g.mark)
            .map((g) => ({ goalId: g.id, mark: g.mark }))
        : [],
    }));
}

export function buildActionCandidates(morningCandidates: string[], worklogs: Worklog[] | null): string[] {
  const list = [...morningCandidates, ...[...(worklogs ?? [])].sort(byHoursDesc).map((w) => `${w.key} ${w.summary}`)];
  // 前日と同じ内容でも隠さない（要件 F4）。当日の中の重複だけを除く
  return dedupeBy(list, (s) => s).slice(0, 3);
}

export function formatIfThen(situation: string, action: string): string {
  return `もし${situation}なら、${action}`;
}

export function resolveStuckAnswer({
  draftText,
  action,
  editedText,
  freeText,
}: {
  draftText: string | null;
  action: StuckAction;
  editedText?: string;
  freeText?: string;
}): Stuck | null {
  switch (action) {
    case 'asIs':
      return draftText ? { text: draftText, origin: 'draftAsIs' } : null;
    case 'edit': {
      const t = (editedText ?? '').trim();
      if (!t) return null;
      if (t === draftText) return { text: t, origin: 'draftAsIs' }; // D-44
      return { text: t, origin: 'draftEdited' };
    }
    case 'free': {
      const t = (freeText ?? '').trim();
      return t ? { text: t, origin: 'self' } : null;
    }
    default:
      return null; // delete・skip：仮案を自動で採用しない
  }
}

export function mergeSession(
  doc: DailyDoc | null,
  answers: EveningAnswers,
  { date, worklogs }: { date: string; worklogs: Worklog[] | null },
): DailyDoc | null {
  const ifThen =
    answers.ifThen && answers.ifThen.situation.trim() && answers.ifThen.action.trim()
      ? formatIfThen(answers.ifThen.situation.trim(), answers.ifThen.action.trim())
      : null;
  const hasAnswers = answers.highlights.length > 0 || answers.stuck !== null || ifThen !== null;
  // 回答0件で worklog もないセッションは何も書かない（D-48）
  if (!hasAnswers && (worklogs === null || (worklogs.length === 0 && !doc))) return null;

  const d = doc ? clone(doc) : emptyDaily(date);
  d.raw.highlights.push(...answers.highlights.map((h) => ({ ...h })));
  if (answers.stuck) d.raw.stuck.push({ ...answers.stuck });
  if (ifThen) d.ifThens.push(ifThen);
  // worklog 行は最新の取得結果で置き換える。取得失敗なら触らない（設計 2.4.3）
  if (worklogs) d.raw.worklog = worklogs.map((w) => ({ key: w.key, hours: w.hours }));
  for (const k of answers.shownDraftKeys) if (!d.stuckDraftKeys.includes(k)) d.stuckDraftKeys.push(k);
  return d;
}

export function buildResults(
  raw: DailyDoc['raw'],
  goals: Goal[] | null,
  worklogs: Worklog[] | null,
): DailyDoc['results'] {
  const items = worklogs
    ? worklogs.map((w) => ({ key: w.key, hours: w.hours, summary: w.summary }))
    : raw.worklog.map((w) => ({ key: w.key, hours: w.hours, summary: '' })); // 再生成時は要約なし（D-29）
  if (!goals) return { goals: [], outside: items.map(({ key, hours }) => ({ key, hours })) };

  const work = new Map<string, WorkItem[]>();
  const outside: WorkItem[] = [];
  for (const it of items) {
    const ids = mapTicketToGoals(it, goals);
    if (!ids.length) outside.push({ key: it.key, hours: it.hours });
    for (const id of ids) work.set(id, [...(work.get(id) ?? []), { key: it.key, hours: it.hours }]);
  }
  const hl = new Set(raw.highlights.flatMap((h) => goalsForHighlight(h, goals)));
  return {
    goals: goals
      .filter((g) => (work.get(g.id)?.length ?? 0) > 0 || hl.has(g.id))
      .map((g) => ({ id: g.id, name: g.name, progress: null, work: work.get(g.id) ?? [] })),
    outside,
  };
}

export function shouldAutoShow({
  now,
  config,
  state,
  todayDoc,
  events,
}: {
  now: Date;
  config: Config;
  state: AppState;
  todayDoc: DailyDoc | null;
  events: StopEvent[];
}): boolean {
  if (!shouldCheckEvening({ now, config, state, todayDoc })) return false;
  return hasEveningTrigger(events, toDateStr(now), parseHHMM(config.evening.showAfter, '17:00'));
}

const _check: EveningModule = {
  IF_THEN_SITUATIONS,
  buildHighlightCandidates,
  buildActionCandidates,
  formatIfThen,
  resolveStuckAnswer,
  mergeSession,
  buildResults,
  shouldAutoShow,
};
void _check;
