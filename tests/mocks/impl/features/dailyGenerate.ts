/**
 * 【モック実装】features/dailyGenerate（設計 4.5・5.2.5）
 * 本実装 src/features/dailyGenerate.js に置き換わる。
 *
 * 要件を正として設計から変えた点（テスト設計 3章）。本実装の前に、設計をどちらに寄せるかを決めること。
 * - #2（D-11）：AI に書かせる内容がない日でも、Copilot が無効化中なら `generated: false` にする
 *   （要件 5.3「Copilot 生成に成功したか」）。有効なら設計どおり true。→ TC-DGN-10 (b)
 * - #3（D-16）：夕の2回目のセッションで「実績（目標別）」を作り直すとき、ファイルにある `- 前進:` の文
 *   （本人が直接直した文を含む）を残し、その目標は AI に書き直させない（要件 5.3「次回の読み込み時に従う」）。
 *   「今日分かったこと」は設計どおり作り直す（要件で決まっていないため、テストしていない）。→ TC-DGN-14
 * - #4（E15）：保存に失敗しても userData/unsaved に退避しない（要件 6.1「dataDir のローカル md にだけ保存」）。
 *   失敗はログに種別だけ書き、savedTo を null で返す。→ TC-DGN-15 (b)
 */
import type { DailyGenerateModule } from '../../../targets/features';
import type { DailyGenerateAddition } from '../../../targets/proposed';
import type { Config, DailyDoc, Deps, EveningAnswers, Goal, Stuck, Worklog } from '../../../targets/types';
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
  // 「仮案そのまま」はアプリが写すので AI に渡さない（設計 4.4・D-27）
  const aiStuck = raw.stuck.filter((s) => s.origin !== 'draftAsIs').map((s) => ({ ...s }));
  if (!targets.length && !aiStuck.length) return null; // AI 不要（4.5.1）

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
  // 「仮案そのまま」の原文を先に（生データの順）、続けて AI の行（4.5.5）
  const asIs = d.raw.stuck.filter((s) => s.origin === 'draftAsIs').map((s) => s.text);
  d.learnings = [...asIs, ...(generatedParts?.learnings ?? [])];
  d.generated = generatedParts !== null;
  return d;
}

// ---------------------------------------------------------------------------
// 保存と生成（5.2.5）
// ---------------------------------------------------------------------------

async function loadGoals(deps: Deps): Promise<Goal[] | null> {
  const text = await deps.fs.readText(deps.paths.goalsFile);
  return text === null ? null : parseGoals(text).goals;
}

/** 手順3：実績を作り直し、「今日分かったこと」に仮案そのままの原文を置く。前進が既にある目標は残す（3章 #3） */
function prepare(doc: DailyDoc, goals: Goal[] | null, worklogs: Worklog[] | null): { doc: DailyDoc; input: DailyInput | null } {
  const kept = new Map<string, string>(doc.results.goals.filter((g) => g.progress).map((g) => [g.id, g.progress as string] as const));
  const d = clone(doc);
  d.results = buildResults(d.raw, goals, worklogs);
  for (const g of d.results.goals) if (kept.has(g.id)) g.progress = kept.get(g.id) as string;
  const prepared = composeDaily(d, null);
  prepared.generated = doc.generated;
  const pendingGoals = goals ? goals.filter((g) => !kept.has(g.id)) : null;
  return { doc: prepared, input: buildDailyInput({ raw: prepared.raw, goals: pendingGoals, worklogs }) };
}

async function save(deps: Deps, path: string, doc: DailyDoc): Promise<boolean> {
  try {
    await deps.fs.writeText(path, serializeDaily(doc));
    return true;
  } catch {
    // dataDir の外へ退避しない（3章 #4）。ログには種別だけを書く（D-52）
    deps.log.write('saveFailed', { target: 'daily' });
    return false;
  }
}

export async function submitEvening(
  answers: EveningAnswers,
  worklogs: Worklog[] | null,
  deps: Deps,
): Promise<{ doc: DailyDoc | null; savedTo: string | null; needsAi: boolean }> {
  const config = deps.getConfig();
  const date = toDateStr(deps.clock.now());
  const file = dailyFile(deps.paths, date);
  const prevText = await deps.fs.readText(file);
  const prev = prevText === null ? null : parseDaily(prevText, date);
  const merged = mergeSession(prev, answers, { date, worklogs });
  if (!merged) return { doc: null, savedTo: null, needsAi: false }; // D-48

  const goals = await loadGoals(deps);
  const { doc, input } = prepare(merged, goals, worklogs);
  const allowed = isCopilotAllowed(config, 'daily');
  if (input === null) {
    // AI に書かせる内容がない日：有効なら設計 D-11 のとおり true。無効化中は false（3章 #2）
    doc.generated = allowed || (prev?.generated ?? false);
  } else {
    doc.generated = false;
  }
  // 手順4：生成を待たずにここで一度保存する
  const ok = await save(deps, file, doc);
  return { doc, savedTo: ok ? file : null, needsAi: input !== null && allowed };
}

export async function generateDaily(
  date: string,
  worklogs: Worklog[] | null,
  deps: Deps,
): Promise<{ generated: boolean; markdown: string }> {
  const file = dailyFile(deps.paths, date);
  const text = await deps.fs.readText(file);
  if (text === null) return { generated: false, markdown: '' };
  const current = parseDaily(text, date);
  const goals = await loadGoals(deps);
  // 再生成はファイルの「生データ」を入力にする（5.2.5 手順5）
  const { doc, input } = prepare(current, goals, worklogs);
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
  const final = composeDaily(doc, { progressByGoal: v.progressByGoal, learnings: v.learnings });
  const markdown = serializeDaily(final);
  if (!(await save(deps, file, final))) return { generated: false, markdown: text };
  return { generated: true, markdown };
}

/** 【設計にない関数】targets/proposed.ts を参照。設計 5.2.4 の「再生成」ボタンの表示条件 */
export function shouldShowRetry({ doc, config }: { doc: DailyDoc; config: Config }): boolean {
  return !doc.generated && hasRawSection(doc) && isCopilotAllowed(config, 'daily');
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
