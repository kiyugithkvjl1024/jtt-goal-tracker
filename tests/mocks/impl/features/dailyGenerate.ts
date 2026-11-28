/**
 * 【モック実装】features/dailyGenerate（設計 4.5・5.2.5）
 * 本実装 src/features/dailyGenerate.js に置き換わる。
 *
 * 設計の改訂（R-02・R-03・R-04・R-14）に合わせた点：
 * - D-11：`generated` は Copilot の生成に成功したときだけ true。AI に書かせる内容がないセッションは前の値のまま。→ TC-DGN-10
 * - D-16（2.4.4）：夕の2回目は、既存の「前進」「今日分かったこと」とチケットの置き場所を残し、このセッションの分だけを足す。
 *   前回までの生成が済んでいない日も既存の行は消さず、言い換えの範囲を生データの詰まり全部に広げて足す（再確認 R-03）。
 *   再生成（sessionStuck なし）は、前進のない目標の前進と「今日分かったこと」全体を作り直す。→ TC-DGN-11・14
 * - E15・D-49：保存に失敗しても dataDir の外に書かない。ログに種別だけ書き、savedTo を null・needsAi を false で返す（生成に進まない）。→ TC-DGN-15 (b)
 * - D-27（再確認 R-15）：「仮案そのまま」の詰まりも回答として日次生成に渡す（言い換えない回答として分けて置く）。→ TC-DGN-04
 * - D-55：2行の「仮案そのまま」は1行ずつ「今日分かったこと」に写す。→ TC-DGN-04
 */
import type { DailyGenerateModule } from '../../../targets/features';
import type { DailyGenerateAddition } from '../../../targets/proposed';
import type { Config, DailyDoc, DailyResults, Deps, EveningAnswers, Goal, Stuck, WorkItem, Worklog } from '../../../targets/types';
import { isCopilotAllowed } from '../core/config';
import { formatHours, toDateStr } from '../core/dateUtil';
import { dailyFile } from '../core/paths';
import { containsForbidden, extractTicketKeys, stripFences } from '../copilot/textRules';
import { hasRawSection, parseDaily, serializeDaily } from '../md/dailyMd';
import { parseGoals } from '../md/goalsMd';
import { buildResults, mergeSession } from './evening';
import { goalsForHighlight, mapTicketToGoals } from './goalMapping';
import { clone } from './util';

type DailyInput = { inputText: string; targetGoalIds: string[]; aiStuck: Stuck[]; allowedKeys: string[] };

export function buildDailyInput({
  raw,
  goals,
  worklogs,
}: {
  raw: DailyDoc['raw'];
  goals: Goal[] | null;
  worklogs: Worklog[] | null;
}): DailyInput | null {
  const gs = goals ?? [];
  const linked = new Set(raw.highlights.flatMap((h) => goalsForHighlight(h, gs)));
  const targets = gs.filter((g) => linked.has(g.id)); // goals.md の順
  // 言い換えさせるのは「本人」「仮案を修正」だけ。「仮案そのまま」も回答として渡すが、言い換えない回答として分けて置く（設計 4.4・4.5.2・D-27）
  const aiStuck = raw.stuck.filter((s) => s.origin !== 'draftAsIs').map((s) => ({ ...s }));
  const asIs = asIsLines(raw.stuck);
  if (!targets.length && !aiStuck.length) return null; // AI 不要（4.5.1。「仮案そのまま」だけの日も呼ばない）

  // 再生成で Jira から取れないときはキーと時間だけ（D-29）
  const items = worklogs
    ? worklogs.map((w) => ({ key: w.key, summary: w.summary, hours: w.hours }))
    : raw.worklog.map((w) => ({ key: w.key, summary: '', hours: w.hours }));

  const lines: string[] = ['## 前進を書く目標'];
  if (!targets.length) lines.push('- なし');
  for (const g of targets) {
    // 渡すのは ID・目標名・前進の目印だけ。「なぜ」は渡さない（4.4）
    lines.push(`### ${g.id}: ${g.name}`);
    lines.push(`- 前進の目印: ${g.mark || 'なし'}`);
    for (const h of raw.highlights) {
      if (goalsForHighlight(h, gs).includes(g.id)) lines.push(`- ハイライト: ${h.text}`);
    }
    const work = items.filter((it) => mapTicketToGoals(it, gs).includes(g.id));
    if (work.length) {
      // 見積もり・チケット全体の累計・他人の時間は渡さない（4.4）
      lines.push(`- 関連作業: ${work.map((w) => `${w.key}${w.summary ? ` ${w.summary}` : ''}（${formatHours(w.hours)}）`).join(', ')}`);
    }
  }
  lines.push('', '## 詰まりの回答');
  if (!aiStuck.length) lines.push('- なし');
  for (const s of aiStuck) lines.push(`- ${s.text}`); // 文中の数値はそのまま
  if (asIs.length) {
    lines.push('', '## 詰まりの回答（仮案をそのまま使用。言い換えない）');
    for (const l of asIs) lines.push(`- ${l}`); // 文中の数値はそのまま
  }
  const inputText = lines.join('\n');
  return { inputText, targetGoalIds: targets.map((g) => g.id), aiStuck, allowedKeys: extractTicketKeys(inputText) };
}

export function validateDailyOutput(
  text: string,
  { targetGoalIds, aiStuckCount, allowedKeys }: { targetGoalIds: string[]; aiStuckCount: number; allowedKeys: string[] },
): { ok: true; progressByGoal: { [id: string]: string }; learnings: string[] } | { ok: false } {
  const all = stripFences(text).split('\n').map((l) => l.replace(/\s+$/, ''));
  const start = all.findIndex((l) => /^### G/.test(l) || /^## 今日分かったこと/.test(l));
  if (start < 0) return { ok: false };
  const lines = all.slice(start);

  const progressByGoal: { [id: string]: string } = {};
  const seenIds: string[] = [];
  const learnings: string[] = [];
  let cur: string | null = null;
  let inLearn = false;
  for (const l of lines) {
    const g = /^### (G\d+)\b/.exec(l);
    if (g) {
      cur = g[1];
      inLearn = false;
      seenIds.push(cur);
      continue;
    }
    if (/^## 今日分かったこと/.test(l)) {
      cur = null;
      inLearn = true;
      continue;
    }
    if (cur) {
      const p = /^- 前進:\s*(.+)$/.exec(l);
      if (p && !(cur in progressByGoal)) progressByGoal[cur] = p[1].trim();
    } else if (inLearn) {
      const m = /^- (.+)$/.exec(l);
      if (m) learnings.push(m[1].trim());
    }
  }
  if (seenIds.some((id) => !targetGoalIds.includes(id))) return { ok: false }; // 入力にない目標 ID
  if (targetGoalIds.some((id) => !progressByGoal[id])) return { ok: false }; // 前進の抜け
  if (aiStuckCount > 0 && (learnings.length < 1 || learnings.length > aiStuckCount * 2)) return { ok: false };
  if (extractTicketKeys(lines.join('\n')).some((k) => !allowedKeys.includes(k))) return { ok: false };
  if (containsForbidden(lines.join('\n'), { stuckDraft: false })) return { ok: false };
  const progress: { [id: string]: string } = {};
  for (const id of targetGoalIds) progress[id] = progressByGoal[id];
  return { ok: true, progressByGoal: progress, learnings: aiStuckCount > 0 ? learnings : [] };
}

export function composeDaily(
  doc: DailyDoc,
  generatedParts: { progressByGoal: { [id: string]: string }; learnings: string[] } | null,
): DailyDoc {
  const d = clone(doc);
  if (generatedParts) {
    for (const g of d.results.goals) {
      const p = generatedParts.progressByGoal[g.id];
      if (p) g.progress = p;
    }
  }
  // 「仮案そのまま」の原文を先に（生データの順。2行の仮案は1行ずつ）、続けて AI の行（4.5.5）
  d.learnings = [...asIsLines(d.raw.stuck), ...(generatedParts?.learnings ?? [])];
  d.generated = generatedParts !== null;
  return d;
}

/** 「仮案そのまま」の原文を、今日分かったことの行に分ける（D-55） */
function asIsLines(stuck: Stuck[]): string[] {
  return stuck
    .filter((s) => s.origin === 'draftAsIs')
    .flatMap((s) => s.text.split('\n'))
    .map((l) => l.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// 保存と生成（5.2.5）
// ---------------------------------------------------------------------------

async function loadGoals(deps: Deps): Promise<Goal[] | null> {
  const text = await deps.fs.readText(deps.paths.goalsFile);
  return text === null ? null : parseGoals(text).goals;
}

/** 生成の範囲（2.4.4）。session：そのセッションの詰まりだけ。rebuild：再生成（「今日分かったこと」を生データ全体から作り直す） */
type Scope = { mode: 'session'; stuck: Stuck[] } | { mode: 'rebuild' };

/** まだ `- 前進:` の行がない目標（AI に前進を書かせてよい目標） */
function goalsWithoutProgress(results: DailyResults, goals: Goal[] | null): Goal[] | null {
  return goals ? goals.filter((g) => !results.goals.some((r) => r.id === g.id && r.progress)) : null;
}

/**
 * 既存の「実績（目標別）」を残して、新しい worklog を足す（2.4.4）。
 * 既存の目標の節・前進・チケットの置き場所はそのまま。時間だけ最新にし、まだどこにもないチケットを紐付け規則で足す。
 */
function mergeResults(prev: DailyResults, fresh: DailyResults): DailyResults {
  if (!prev.goals.length && !prev.outside.length) return fresh;
  const hours = new Map<string, number>();
  for (const w of [...fresh.goals.flatMap((g) => g.work), ...fresh.outside]) hours.set(w.key, w.hours);
  const upd = (w: WorkItem): WorkItem => ({ key: w.key, hours: hours.get(w.key) ?? w.hours });
  const placed = new Set([...prev.goals.flatMap((g) => g.work.map((w) => w.key)), ...prev.outside.map((w) => w.key)]);
  const goals = prev.goals.map((g) => ({ ...g, work: g.work.map(upd) }));
  for (const fg of fresh.goals) {
    const add = fg.work.filter((w) => !placed.has(w.key));
    const cur = goals.find((g) => g.id === fg.id);
    if (cur) cur.work.push(...add);
    else if (add.length || !fg.work.length) goals.push({ ...fg, work: add }); // 新しい節は既存の後ろに goals.md の順
  }
  return { goals, outside: [...prev.outside.map(upd), ...fresh.outside.filter((w) => !placed.has(w.key))] };
}

/** 手順3：実績に新しい分を足し、AI に渡す入力を作る。rebuild なら「今日分かったこと」を仮案そのままの原文から作り直す */
function prepare(
  doc: DailyDoc,
  goals: Goal[] | null,
  worklogs: Worklog[] | null,
  scope: Scope,
): { doc: DailyDoc; input: DailyInput | null } {
  const d = clone(doc);
  d.results = mergeResults(doc.results, buildResults(d.raw, goals, worklogs));
  if (scope.mode === 'rebuild') d.learnings = asIsLines(d.raw.stuck);
  const stuck = scope.mode === 'session' ? scope.stuck : d.raw.stuck;
  const input = buildDailyInput({ raw: { ...d.raw, stuck }, goals: goalsWithoutProgress(d.results, goals), worklogs });
  return { doc: d, input };
}

async function save(deps: Deps, path: string, doc: DailyDoc): Promise<boolean> {
  try {
    await deps.fs.writeText(path, serializeDaily(doc));
    return true;
  } catch {
    // dataDir の外へ退避しない（設計 E15）。ログには種別だけを書く（D-52）
    deps.log.write('saveFailed', { target: 'daily' });
    return false;
  }
}

export async function submitEvening(
  answers: EveningAnswers,
  worklogs: Worklog[] | null,
  deps: Deps,
): Promise<{ doc: DailyDoc | null; savedTo: string | null; needsAi: boolean; sessionStuck: Stuck[] }> {
  const config = deps.getConfig();
  const date = toDateStr(deps.clock.now());
  const file = dailyFile(deps.paths, date);
  const prevText = await deps.fs.readText(file);
  const prev = prevText === null ? null : parseDaily(prevText, date);
  const merged = mergeSession(prev, answers, { date, worklogs });
  if (!merged) return { doc: null, savedTo: null, needsAi: false, sessionStuck: [] }; // D-48

  const goals = await loadGoals(deps);
  const thisSession: Stuck[] = answers.stuck ? [{ ...answers.stuck }] : [];
  // 前回までの生成が済んでいない日（generated: false で AI に書かせる内容が残っている）は、
  // 既存の行を消さずに、言い換えの範囲を生データの詰まり全部に広げる（2.4.4・D-16）
  const pendingBefore =
    prev !== null &&
    !prev.generated &&
    buildDailyInput({ raw: prev.raw, goals: goalsWithoutProgress(prev.results, goals), worklogs }) !== null;
  const sessionStuck: Stuck[] = pendingBefore ? merged.raw.stuck.map((s) => ({ ...s })) : thisSession;
  const { doc, input } = prepare(merged, goals, worklogs, { mode: 'session', stuck: sessionStuck });
  // 既存の「今日分かったこと」（本人が直した行を含む）は残し、このセッションの「仮案そのまま」の原文を後ろに足す
  doc.learnings = [...merged.learnings, ...asIsLines(thisSession)];
  // AI に書かせる内容がないセッションは前の値のまま（新しいファイルなら false）。AI を呼ぶならいったん false（D-11）
  doc.generated = input === null ? (prev?.generated ?? false) : false;
  // 手順4：生成を待たずにここで一度保存する。保存に失敗したら生成に進まない（5.2.5・D-49）
  const ok = await save(deps, file, doc);
  const allowed = isCopilotAllowed(config, 'daily');
  return { doc, savedTo: ok ? file : null, needsAi: ok && input !== null && allowed, sessionStuck };
}

export async function generateDaily(
  date: string,
  worklogs: Worklog[] | null,
  deps: Deps,
  sessionStuck?: Stuck[],
): Promise<{ generated: boolean; markdown: string }> {
  const file = dailyFile(deps.paths, date);
  const text = await deps.fs.readText(file);
  if (text === null) return { generated: false, markdown: '' };
  const current = parseDaily(text, date);
  const goals = await loadGoals(deps);
  // sessionStuck があればそのセッションの分だけ。なければ再生成（ファイルの「生データ」を入力にする。5.2.5 手順5・2.4.4）
  const scope: Scope = sessionStuck ? { mode: 'session', stuck: sessionStuck } : { mode: 'rebuild' };
  const { doc, input } = prepare(current, goals, worklogs, scope);
  if (input === null) return { generated: current.generated, markdown: text };
  if (!isCopilotAllowed(deps.getConfig(), 'daily')) return { generated: false, markdown: text };

  const res = await deps.runCopilot({ purpose: 'daily', templateName: 'daily', input: input.inputText });
  if (!res.ok) return { generated: false, markdown: text }; // 手順4のファイルのまま
  const v = validateDailyOutput(res.text, {
    targetGoalIds: input.targetGoalIds,
    aiStuckCount: input.aiStuck.length,
    allowedKeys: input.allowedKeys,
  });
  if (!v.ok) return { generated: false, markdown: text };
  // 前進のない目標にだけ前進を差し込み、「今日分かったこと」は範囲の行（既存・仮案そのまま）の後ろに AI の行を足す
  const final = clone(doc);
  for (const g of final.results.goals) if (!g.progress && v.progressByGoal[g.id]) g.progress = v.progressByGoal[g.id];
  final.learnings = [...doc.learnings, ...v.learnings];
  final.generated = true;
  const markdown = serializeDaily(final);
  if (!(await save(deps, file, final))) return { generated: false, markdown: text };
  return { generated: true, markdown };
}

/** 設計 5.2.4・8.7 の「再生成」ボタンの表示条件（4つ） */
export function shouldShowRetry({ doc, goals, config }: { doc: DailyDoc; goals: Goal[] | null; config: Config }): boolean {
  if (doc.generated || !hasRawSection(doc) || !isCopilotAllowed(config, 'daily')) return false;
  // AI に書かせる内容が残っている（再生成の範囲で Copilot を呼ぶ側に当たる）
  return buildDailyInput({ raw: doc.raw, goals: goalsWithoutProgress(doc.results, goals), worklogs: null }) !== null;
}

const _check: DailyGenerateModule & DailyGenerateAddition = {
  buildDailyInput,
  validateDailyOutput,
  composeDaily,
  submitEvening,
  generateDaily,
  shouldShowRetry,
};
void _check;
