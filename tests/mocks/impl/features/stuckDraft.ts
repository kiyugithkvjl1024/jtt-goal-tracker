/**
 * 【モック実装】features/stuckDraft（設計 4.6）
 * 本実装 src/features/stuckDraft.js に置き換わる。
 * 打ち切り時に子プロセスも終了させるため、deps.startCopilot（設計 8.1。copilotRunner.startCopilot を包む）を使う。
 */
import type { StuckDraftModule } from '../../../targets/features';
import type { DailyDoc, Deps, Worklog } from '../../../targets/types';
import { addDays, formatHours } from '../core/dateUtil';
import { containsForbidden, extractTicketKeys, stripFences } from '../copilot/textRules';

export function selectEligibleTickets(
  worklogs: Worklog[] | null,
  recentDocs: DailyDoc[],
  todayDoc: DailyDoc | null,
  today: string,
): Worklog[] {
  if (!worklogs) return [];
  // 条件B：前日・前々日の2日分だけ（ない日はさかのぼらない。D-30）。条件C：当日の stuckDraft
  const window = new Set([addDays(today, -1), addDays(today, -2)]);
  const shown = new Set(
    [...recentDocs.filter((d) => window.has(d.date)), ...(todayDoc ? [todayDoc] : [])].flatMap((d) => d.stuckDraftKeys),
  );
  return worklogs
    .filter((w) => w.hours >= 2.0 || (w.estimateHours !== null && w.hours > w.estimateHours)) // 条件A
    .filter((w) => !shown.has(w.key)) // 条件B・C（D-30）
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 3); // D-31
}

export function buildStuckInput(eligible: Worklog[]): string {
  // 渡すのはキー・要約・本人の当日作業時間・見積もりだけ（設計 4.4）
  return eligible
    .map(
      (w) =>
        `- ${w.key} | 要約: ${w.summary} | 当日の作業時間: ${formatHours(w.hours)} | 見積もり: ${
          w.estimateHours === null ? 'なし' : formatHours(w.estimateHours)
        }`,
    )
    .join('\n');
}

export function validateStuckDraft(
  text: string,
  eligibleKeys: string[],
): { ok: true; text: string; keys: string[] } | { ok: false } {
  const lines = stripFences(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^(- |・)/, ''));
  if (lines.length < 1 || lines.length > 2) return { ok: false };
  const keys: string[] = [];
  for (const l of lines) {
    const ks = extractTicketKeys(l);
    if (!ks.length || ks.some((k) => !eligibleKeys.includes(k))) return { ok: false };
    if (containsForbidden(l, { stuckDraft: true })) return { ok: false };
    for (const k of ks) if (!keys.includes(k)) keys.push(k);
  }
  return { ok: true, text: lines.join('\n'), keys };
}

export function startStuckDraft(
  eligible: Worklog[],
  deps: Deps,
): { promise: Promise<{ text: string; keys: string[] } | null>; cancel(): void } {
  if (!eligible.length) return { promise: Promise.resolve(null), cancel() {} }; // 対象0件なら呼ばない
  let settle!: (v: { text: string; keys: string[] } | null) => void;
  let done = false;
  const promise = new Promise<{ text: string; keys: string[] } | null>((r) => {
    settle = (v) => {
      if (done) return;
      done = true;
      r(v);
    };
  });
  const keys = eligible.map((w) => w.key);
  const handle = deps.startCopilot({ purpose: 'stuckDraft', templateName: 'stuck-draft', input: buildStuckInput(eligible) });
  handle.promise
    .then((res) => {
      if (!res.ok) return settle(null);
      const v = validateStuckDraft(res.text, keys);
      settle(v.ok ? { text: v.text, keys: v.keys } : null);
    })
    .catch(() => settle(null));
  return {
    promise,
    cancel: () => {
      if (!done) handle.cancel(); // 子プロセスも終了させる（設計 4.2「同時実行」）
      settle(null);
    },
  };
}

const _check: StuckDraftModule = { selectEligibleTickets, buildStuckInput, validateStuckDraft, startStuckDraft };
void _check;
