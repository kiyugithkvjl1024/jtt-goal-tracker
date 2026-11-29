/**
 * 【モック実装】features/weeklyAdvice（β。設計 4.9.2・2.7）
 * 本実装 src/features/weeklyAdvice.js に置き換わる。
 *
 * - validateWeeklyOutput の opts の `recordGoalIds`（記録がある目標）と `records`（日付ごとの記録）は設計 8.8 のとおり任意。
 *   records を渡すと、根拠の該当箇所がその日のその節の記録にあるかも確かめる（設計 4.9.2・D-56）。
 * - loadWeeklyCandidates・saveWeeklyDecision は設計 8.8 の関数（targets/proposed.ts）。保存先は開いた週（weekId）。
 * - loadWeeklyCandidates の showEntry は「曜日以外の導線の条件」（設計 8.8）。state.json の weeklyEntryShownDate が当日と同じ ISO 週なら false（TC-WAD-10）。
 */
import type { WeeklyAdviceModule } from '../../../targets/features';
import type { WeeklyAdviceAddition } from '../../../targets/proposed';
import type { DailyDoc, Deps, Goal } from '../../../targets/types';
import { isCopilotAllowed } from '../core/config';
import { addDays, formatHours, isoWeekId, isoWeekRange, prevWeekId, toDateStr } from '../core/dateUtil';
import { dailyFile, weeklyFile } from '../core/paths';
import { parseState } from '../core/state';
import { containsForbiddenFor, stripFences } from '../copilot/textRules';
import { parseDaily } from '../md/dailyMd';
import { parseGoals } from '../md/goalsMd';
import { appendDecision, parseWeekly } from '../md/weeklyMd';

export function pickWeeklyCandidateForMorning(
  today: string,
  weeklyTexts: { [weekId: string]: string },
): { goalId: string; text: string } | null {
  const cur = isoWeekId(today);
  const prev = prevWeekId(cur, 1);
  const { start, end } = isoWeekRange(prev);
  // 前週ファイル → 前々週ファイルの順、記載順で先頭1件。判定は「採用した日」で行い、ファイルの週は使わない
  for (const wid of [prev, prevWeekId(cur, 2)]) {
    const text = weeklyTexts[wid];
    if (!text) continue;
    for (const a of parseWeekly(text).adopted) {
      if (a.adoptedDate && a.adoptedDate >= start && a.adoptedDate <= end && a.text) {
        return { goalId: a.goalId, text: a.text };
      }
    }
  }
  return null;
}

export function countRecordDays(docs: DailyDoc[]): number {
  return docs.filter((d) => d.results.goals.some((g) => g.progress) || d.learnings.length > 0).length;
}

const hasDraftAsIs = (d: DailyDoc) => d.raw.stuck.some((s) => s.origin === 'draftAsIs');

export function buildWeeklyInput({ goals, docs }: { goals: Goal[]; docs: DailyDoc[] }): string {
  const lines: string[] = ['## 目標'];
  for (const g of goals) {
    // 渡すのは ID・目標名・前進の目印・メモ。「なぜ」は渡さない（4.4）
    lines.push(`### ${g.id}: ${g.name}`, `- 前進の目印: ${g.mark || 'なし'}`, `- メモ: ${g.memo || 'なし'}`);
  }
  lines.push('', '## 直近1週間の記録');
  for (const d of [...docs].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    lines.push(`### ${d.date}`);
    for (const r of d.results.goals) {
      if (r.progress) lines.push(`- ${r.id} 前進: ${r.progress}`);
      if (r.work.length) lines.push(`- ${r.id} 関連作業: ${r.work.map((w) => `${w.key}（${formatHours(w.hours)}）`).join(', ')}`);
    }
    // 詰まりの出所に「仮案そのまま」がある日は、その日の「今日分かったこと」を全行送らない（D-28）
    if (!hasDraftAsIs(d)) for (const l of d.learnings) lines.push(`- 今日分かったこと: ${l}`);
    // 詰まりの原文・ハイライトの原文は送らない
  }
  return lines.join('\n');
}

type DayRecords = { [date: string]: { progress: string[]; learnings: string[] } };

/** 根拠の各項目（`<日付>「前進|今日分かったこと」<該当箇所>`）が、その日のその節の記録に含まれるか */
function basisInRecords(basis: string, records: DayRecords): boolean {
  const items = basis.split('／').map((s) => s.trim()).filter(Boolean);
  if (!items.length) return false;
  return items.every((it) => {
    const m = /^(\d{4}-\d{2}-\d{2})「(前進|今日分かったこと)」(.+)$/.exec(it);
    if (!m) return false;
    const day = records[m[1]];
    const pool = !day ? [] : m[2] === '前進' ? day.progress : day.learnings;
    return pool.some((t) => t.includes(m[3].trim()));
  });
}

export function validateWeeklyOutput(
  text: string,
  {
    goalIds,
    dates,
    recordGoalIds,
    records,
  }: { goalIds: string[]; dates: string[]; recordGoalIds?: string[]; records?: DayRecords },
): { ok: true; candidates: { goalId: string; text: string; basis: string }[] } | { ok: false } {
  const body = stripFences(text);
  if (containsForbiddenFor(body, 'weeklyAdvice')) return { ok: false };
  const withRecord = recordGoalIds ?? goalIds;
  const raw: { goalId: string; text: string; basis: string }[] = [];
  let cur: string | null = null;
  for (const line of body.split('\n').map((l) => l.replace(/\s+$/, ''))) {
    const g = /^### (G\d+)\b/.exec(line);
    if (g) {
      cur = g[1];
      continue;
    }
    if (!cur) continue;
    let m = /^- 候補:\s*(.+)$/.exec(line);
    if (m) {
      raw.push({ goalId: cur, text: m[1].trim(), basis: '' });
      continue;
    }
    m = /^- 根拠:\s*(.+)$/.exec(line);
    if (m && raw.length && raw[raw.length - 1].goalId === cur && !raw[raw.length - 1].basis) raw[raw.length - 1].basis = m[1].trim();
  }
  if (raw.some((c) => !goalIds.includes(c.goalId))) return { ok: false }; // 入力にない目標 ID
  for (const c of raw) {
    const ds = c.basis.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
    if (ds.some((d) => !dates.includes(d))) return { ok: false }; // 入力にない日付
  }
  const perGoal = new Map<string, number>();
  const out: typeof raw = [];
  for (const c of raw) {
    if (!c.basis || !/\d{4}-\d{2}-\d{2}/.test(c.basis)) continue; // 根拠のない候補は捨てる
    if (records && !basisInRecords(c.basis, records)) continue; // 該当箇所が元の記録にない候補は捨てる（D-56）
    if (!withRecord.includes(c.goalId)) continue; // 記録がない目標の候補は捨てる
    const n = perGoal.get(c.goalId) ?? 0;
    if (n >= 2) continue; // 目標ごと最大2件（後ろから捨てる）
    perGoal.set(c.goalId, n + 1);
    out.push(c);
  }
  const candidates = out.slice(0, 5); // 全体で最大5件
  return candidates.length ? { ok: true, candidates } : { ok: false };
}

// ---------------------------------------------------------------------------
// 設計 8.8 の関数（型は targets/proposed.ts）
// ---------------------------------------------------------------------------

async function readWeeklyEntryShownDate(deps: Deps): Promise<string | null> {
  const t = await deps.fs.readText(deps.paths.stateFile);
  return t === null ? null : (parseState(t).weeklyEntryShownDate ?? null);
}

async function loadGoals(deps: Deps): Promise<Goal[] | null> {
  const t = await deps.fs.readText(deps.paths.goalsFile);
  return t === null ? null : parseGoals(t).goals;
}

export async function loadWeeklyCandidates(deps: Deps): Promise<{
  weekId: string;
  candidates: { goalId: string; text: string; basis: string }[];
  noRecordGoals: string[];
  showEntry: boolean;
}> {
  const today = toDateStr(deps.clock.now());
  // 画面を開いた日の週。採否の保存先はこの週のファイル（要件 F9・設計 2.7）
  const weekId = isoWeekId(today);
  const none = { weekId, candidates: [], noRecordGoals: [] as string[], showEntry: false };
  // 無効化中・未承認なら生成しない。ルールベースの代替候補も作らない（要件 F9）
  if (!isCopilotAllowed(deps.getConfig(), 'weeklyAdvice')) return none;
  const goals = await loadGoals(deps);
  if (!goals) return none;
  const docs: DailyDoc[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(today, -i); // 当日を含む7日
    const t = await deps.fs.readText(dailyFile(deps.paths, date));
    if (t !== null) docs.push(parseDaily(t, date));
  }
  const recordGoalIds = goals.filter((g) => docs.some((d) => d.results.goals.some((r) => r.id === g.id))).map((g) => g.id);
  const noRecordGoals = goals.filter((g) => g.status === 'active' && !recordGoalIds.includes(g.id)).map((g) => g.id);
  if (countRecordDays(docs) < 3) return { ...none, noRecordGoals };

  const res = await deps.runCopilot({
    purpose: 'weeklyAdvice',
    templateName: 'weekly-advice',
    input: buildWeeklyInput({ goals, docs }),
  });
  if (!res.ok) return { ...none, noRecordGoals };
  // 根拠の該当箇所を確かめる記録（Copilot に渡した範囲と同じ。仮案そのままの日の今日分かったことは入れない）
  const records: DayRecords = {};
  for (const d of docs) {
    records[d.date] = {
      progress: d.results.goals.map((r) => r.progress).filter((p): p is string => !!p),
      learnings: hasDraftAsIs(d) ? [] : [...d.learnings],
    };
  }
  const v = validateWeeklyOutput(res.text, {
    goalIds: goals.map((g) => g.id),
    dates: docs.map((d) => d.date),
    recordGoalIds,
    records,
  });
  if (!v.ok) return { ...none, noRecordGoals };
  // 週1回：state.json の weeklyEntryShownDate と当日が同じ ISO 週なら導線を出さない（設計 4.9.2・D-56。日付の一致ではなく週で比べる）。
  // 画面を開いたとき（トレイ・導線のクリック）は候補を返す。裏の生成を起こさないのは main の役目（TC-AGT-29）
  const shown = await readWeeklyEntryShownDate(deps);
  const shownThisWeek = !!shown && isoWeekId(shown) === weekId;
  return { weekId, candidates: v.candidates, noRecordGoals, showEntry: v.candidates.length > 0 && !shownThisWeek };
}

export async function saveWeeklyDecision(
  decision: { weekId: string; goalId: string; text: string; basis: string; decision: 'adopt' | 'skip' },
  deps: Deps,
): Promise<{ ok: true }> {
  // ファイルは画面を開いた週（weekly:load が返した weekId）。採用した日は押した日（要件 F9・設計 2.7）
  const today = toDateStr(deps.clock.now());
  const { weekId, ...rest } = decision;
  const file = weeklyFile(deps.paths, weekId);
  const cur = await deps.fs.readText(file);
  // weekly md にだけ追記する。daily md・goals.md・明日の一手は変えない（要件 F9）
  await deps.fs.writeText(file, appendDecision(cur, weekId, { ...rest, date: today }));
  return { ok: true };
}

const _check: WeeklyAdviceModule & WeeklyAdviceAddition = {
  pickWeeklyCandidateForMorning,
  countRecordDays,
  buildWeeklyInput,
  validateWeeklyOutput,
  loadWeeklyCandidates,
  saveWeeklyDecision,
};
void _check;
