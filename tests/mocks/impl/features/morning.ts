/**
 * 【モック実装】features/morning（設計 5.1）
 * 本実装 src/features/morning.js に置き換わる。copilot/ を require しない（TC-STA-05）。
 *
 * 設計からの読み替え
 * - buildMorningView の引数に stalledGoalDays がない（設計 8.6）。モックは DEFAULT_CONFIG.stalledGoalDays（5）を使う。
 *   本実装では引数に days を足すか、recentDocs の渡し方で期間を決めるかを決めること。
 * - goals.md がない（goals が null）ときの ③ は、Jira の進行中チケットを目標で絞らずに出す（TC-MOR-11「Jira の候補は出る」）。
 *   設計 5.1.3 の 3 は「active の目標に紐付くもの」だけなので、goals.md がない日は Jira の候補が0件になる。
 */
import type { MorningModule } from '../../../targets/features';
import type { Candidate, DailyDoc, Deps, Goal, GoalsDoc, MorningView, Ticket } from '../../../targets/types';
import { DEFAULT_CONFIG } from '../core/config';
import { addDays, toDateStr } from '../core/dateUtil';
import { dailyFile } from '../core/paths';
import { emptyDaily, parseDaily, serializeDaily } from '../md/dailyMd';
import { mapTextToGoals, mapTicketToGoals } from './goalMapping';
import { findStalledGoals } from './stalled';
import { clone, dedupeBy } from './util';

/** 前日の daily md だけを使う。なければさかのぼらない（要件 F2・D-38） */
export function findPreviousDaily(today: string, dailyDates: string[]): string | null {
  const prev = addDays(today, -1);
  return dailyDates.includes(prev) ? prev : null;
}

export function buildMorningView({
  today,
  prevDoc,
  goalsDoc,
  recentDocs,
}: {
  today: string;
  prevDoc: DailyDoc | null;
  goalsDoc: GoalsDoc | null;
  recentDocs: DailyDoc[];
}): MorningView {
  const goals = goalsDoc?.goals ?? [];
  const progress = (prevDoc?.results.goals ?? [])
    .filter((g) => g.progress)
    .map((g) => {
      const goal = goals.find((x) => x.id === g.id);
      return { goalId: g.id, name: goal?.name ?? g.name, why: goal?.why ?? '', text: g.progress as string };
    });
  const docsByDate: { [d: string]: DailyDoc } = {};
  for (const d of recentDocs) docsByDate[d.date] = d;
  if (prevDoc) docsByDate[prevDoc.date] = prevDoc;
  return {
    prevDate: prevDoc?.date ?? null,
    progress,
    highlights: progress.length ? [] : (prevDoc?.raw.highlights ?? []).map((h) => h.text),
    ifThens: [...(prevDoc?.ifThens ?? [])],
    stalled: goalsDoc
      ? findStalledGoals({ today, goals, docsByDate, days: DEFAULT_CONFIG.stalledGoalDays })
      : [],
    goalsMissing: goalsDoc === null,
  };
}

export function buildTodayCandidates({
  ifThens,
  weeklyCandidate,
  inProgress,
  goals,
}: {
  ifThens: string[];
  weeklyCandidate: { goalId: string; text: string } | null;
  inProgress: Ticket[] | null;
  goals: Goal[] | null;
}): Candidate[] {
  const all = goals ?? [];
  const active = all.filter((g) => g.status === 'active');
  const list: Candidate[] = [];
  // 1. if-then（取り下げたものは渡されない。書き換えたものは書き換え後の文だけ）
  for (const t of ifThens) list.push({ text: t, source: 'ifThen', goalIds: mapTextToGoals(t, all) });
  // 2. （β）F9 の候補1件
  if (weeklyCandidate) list.push({ text: weeklyCandidate.text, source: 'weekly', goalIds: [weeklyCandidate.goalId] });
  // 3. 進行中チケットのうち active の目標に紐付くもの（目標の順 → Jira の返却順）
  const covered = new Set<string>();
  if (inProgress) {
    if (goals) {
      for (const g of active) {
        for (const t of inProgress) {
          const ids = mapTicketToGoals(t, active);
          if (ids.includes(g.id)) {
            list.push({ text: `${t.key} ${t.summary}`, source: 'ticket', goalIds: ids });
            ids.forEach((i) => covered.add(i));
          }
        }
      }
    } else {
      for (const t of inProgress) list.push({ text: `${t.key} ${t.summary}`, source: 'ticket', goalIds: [] });
    }
  }
  // 4. 3 で候補にならなかった active の目標
  for (const g of active) {
    if (!covered.has(g.id)) list.push({ text: `${g.id} ${g.name}`, source: 'goal', goalIds: [g.id] });
  }
  return dedupeBy(list, (c) => c.text).slice(0, 3);
}

export function applyMorningCommit(
  doc: DailyDoc | null,
  { date, selected, rewrites }: { date: string; selected: string[]; rewrites: { original: string; text: string }[] },
): DailyDoc | null {
  // 選択0件かつ書き換え0件なら何も書かない（D-41）
  if (!selected.length && !rewrites.length) return null;
  const d = doc ? clone(doc) : emptyDaily(date);
  d.morning = {
    candidates: selected.map((s) => s.replace(/,/g, '、')),
    ifThenRewrites: rewrites.map((r) => r.text), // 取り下げは記録しない（D-14）
  };
  return d;
}

/** IPC morning:commit の本体（設計 5.1.6）。保存に失敗しても dataDir の外に書かない（E15） */
export async function commitMorning(
  { selected, rewrites }: { selected: string[]; rewrites: { original: string; text: string }[] },
  deps: Deps,
): Promise<{ ok: true } | { ok: false }> {
  const date = toDateStr(deps.clock.now());
  const file = dailyFile(deps.paths, date);
  try {
    const text = await deps.fs.readText(file);
    const doc = applyMorningCommit(text === null ? null : parseDaily(text, date), { date, selected, rewrites });
    if (doc) await deps.fs.writeText(file, serializeDaily(doc)); // 書く内容がなければファイルも作らない
    return { ok: true };
  } catch {
    deps.log.write('saveFailed', { target: 'morning' }); // 種別だけ（D-52）
    return { ok: false };
  }
}

const _check: MorningModule = { findPreviousDaily, buildMorningView, buildTodayCandidates, applyMorningCommit, commitMorning };
void _check;
