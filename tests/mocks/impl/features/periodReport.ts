/**
 * 【モック実装】features/periodReport（β。設計 4.9.1）
 * 本実装 src/features/periodReport.js に置き換わる。
 *
 * 要件を正として設計から変えた点：validateReportOutput は、設計 4.8 の禁止語に加えて
 * 評価・指示の言い回し（設計 4.8 の β の追加語：達成し・達成率・不足して など）を含む出力を不合格にする。
 * 「80%」「不足分」のような事実の記述は通す（要件 F8・D-33。TC-PRP-04）。
 */
import type { PeriodReportModule } from '../../../targets/features';
import type { DatedText, Report, ReportGoal } from '../../../targets/md';
import type { DailyDoc, Goal, WorkItem } from '../../../targets/types';
import { formatHours } from '../core/dateUtil';
import { containsForbiddenFor, extractTicketKeys, stripFences } from '../copilot/textRules';
import { goalsForHighlight } from './goalMapping';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, '0');

/** n か月前の同じ日（その月にない日は月末） */
function addMonths(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1 + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(Math.min(d, last))}`;
}

export function validateRange({ from, to, today, maxMonths }: { from: string; to: string; today: string; maxMonths: number }): boolean {
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return false;
  if (to > today) return false; // 終了日は当日以前
  if (from > to) return false;
  return from >= addMonths(to, -maxMonths); // 開始日は終了日の maxMonths か月前の日以降
}

function addWork(list: WorkItem[], items: WorkItem[]) {
  for (const w of items) {
    const e = list.find((x) => x.key === w.key);
    // 合計はアプリが計算する（AI に計算させない）
    if (e) e.hours = Math.round((e.hours + w.hours) * 10) / 10;
    else list.push({ key: w.key, hours: w.hours });
  }
}

export function collectReport({ from, to, goals, docs }: { from: string; to: string; goals: Goal[]; docs: DailyDoc[] }): Report {
  const inRange = docs.filter((d) => d.date >= from && d.date <= to).sort((a, b) => (a.date < b.date ? -1 : 1));
  const rgoals: ReportGoal[] = goals.map((g) => ({ id: g.id, name: g.name, mark: g.mark, summary: null, progress: [], highlights: [], work: [] }));
  const outside: Report['outside'] = { highlights: [], work: [] };
  const items: DatedText[] = [];
  for (const d of inRange) {
    // 目標への紐付けは daily md の `### <ID>:` 見出しにある記録だけ（D-34）
    for (const r of d.results.goals) {
      const rg = rgoals.find((x) => x.id === r.id);
      if (!rg) continue;
      if (r.progress) rg.progress.push({ date: d.date, text: r.progress });
      addWork(rg.work, r.work);
    }
    addWork(outside.work, d.results.outside);
    // ハイライト原文は 5.3 の規則で紐付ける。紐付かないものは目標外へ
    for (const h of d.raw.highlights) {
      const ids = goalsForHighlight(h, goals);
      if (!ids.length) outside.highlights.push({ date: d.date, text: h.text });
      for (const id of ids) rgoals.find((x) => x.id === id)?.highlights.push({ date: d.date, text: h.text });
    }
    // 「今日分かったこと」は目標 ID がないので全件「分かったこと（共通）」へ
    for (const l of d.learnings) items.push({ date: d.date, text: l });
  }
  return { from, to, generated: false, goals: rgoals, outside, commonLearnings: { summary: null, items } };
}

export function buildReportInput(report: Report, goals: Goal[], docs: DailyDoc[]): string {
  const asIsDays = new Set(
    docs.filter((d) => d.raw.stuck.some((s) => s.origin === 'draftAsIs')).map((d) => d.date),
  );
  const lines: string[] = [`期間: ${report.from}〜${report.to}`, '', '## 目標'];
  for (const rg of report.goals) {
    const g = goals.find((x) => x.id === rg.id);
    // 渡すのは ID・目標名・前進の目印。「なぜ」は渡さない（4.4）
    lines.push(`### ${rg.id}: ${rg.name}`, `- 前進の目印: ${(g?.mark ?? rg.mark) || 'なし'}`);
    for (const p of rg.progress) lines.push(`- ${p.date} 前進: ${p.text}`);
    for (const h of rg.highlights) lines.push(`- ${h.date} ハイライト: ${h.text}`);
    if (rg.work.length) lines.push(`- 関連作業: ${rg.work.map((w) => `${w.key}（${formatHours(w.hours)}）`).join(', ')}`);
  }
  if (report.outside.highlights.length || report.outside.work.length) {
    lines.push('', '## 目標外');
    for (const h of report.outside.highlights) lines.push(`- ${h.date} ハイライト: ${h.text}`);
    if (report.outside.work.length) lines.push(`- 関連作業: ${report.outside.work.map((w) => `${w.key}（${formatHours(w.hours)}）`).join(', ')}`);
  }
  lines.push('', '## 今日分かったこと');
  // 「仮案そのまま」の日の「今日分かったこと」は送らない（D-28）。詰まりの原文・if-then も送らない
  for (const l of report.commonLearnings.items) if (!asIsDays.has(l.date)) lines.push(`- ${l.date}: ${l.text}`);
  return lines.join('\n');
}

export function validateReportOutput(
  text: string,
  { goalIds, goalsWithProgress, allowedKeys }: { goalIds: string[]; goalsWithProgress: string[]; allowedKeys: string[] },
): { ok: true; progressSummary: { [id: string]: string }; commonSummary: string } | { ok: false } {
  const body = stripFences(text);
  if (containsForbiddenFor(body, 'periodReport')) return { ok: false };
  if (extractTicketKeys(body).some((k) => !allowedKeys.includes(k))) return { ok: false };
  const progressSummary: { [id: string]: string } = {};
  let commonSummary = '';
  let cur: string | null = null;
  let inCommon = false;
  for (const line of body.split('\n').map((l) => l.replace(/\s+$/, ''))) {
    const g = /^### (G\d+)\b/.exec(line);
    if (g) {
      cur = g[1];
      inCommon = false;
      if (!goalIds.includes(cur) || !goalsWithProgress.includes(cur)) return { ok: false }; // 前進のない目標を書いた
      continue;
    }
    if (/^## 分かったこと（共通）/.test(line)) {
      cur = null;
      inCommon = true;
      continue;
    }
    let m = /^- 前進の要約:\s*(.+)$/.exec(line);
    if (m && cur) progressSummary[cur] = m[1].trim();
    m = /^- 要約:\s*(.+)$/.exec(line);
    if (m && inCommon) commonSummary = m[1].trim();
  }
  if (!Object.keys(progressSummary).length && !commonSummary) return { ok: false };
  return { ok: true, progressSummary, commonSummary };
}

const _check: PeriodReportModule = { validateRange, collectReport, buildReportInput, validateReportOutput };
void _check;
