/**
 * 【モック実装】features/stuckDraft（設計 4.6）
 * 本実装 src/features/stuckDraft.js に置き換わる。
 * 本実装では、打ち切り時に子プロセスも終了させるため copilotRunner.startCopilot を使う想定。
 * deps.runCopilot（設計 8.1）には打ち切りの口がないため、モックは結果を捨てて null で解決するだけにしている。
 */
import type { StuckDraftModule } from '../../../targets/features';
import type { DailyDoc, Deps, Worklog } from '../../../targets/types';
import { formatHours } from '../core/dateUtil';
import { containsForbidden, extractTicketKeys, stripFences } from '../copilot/textRules';

export function selectEligibleTickets(worklogs: Worklog[] | null, recentDocs: DailyDoc[], todayDoc: DailyDoc | null): Worklog[] {
  if (!worklogs) return [];
  const shown = new Set([...recentDocs.slice(0, 2), ...(todayDoc ? [todayDoc] : [])].flatMap((d) => d.stuckDraftKeys));
  return worklogs
    .filter((w) => w.hours >= 2.0 || (w.estimateHours !== null && w.hours > w.estimateHours)) // 条件A
    .filter((w) => !shown.has(w.key)) // 条件B（D-30）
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
  deps
    .runCopilot({ purpose: 'stuckDraft', templateName: 'stuck-draft', input: buildStuckInput(eligible) })
    .then((res) => {
      if (!res.ok) return settle(null);
      const v = validateStuckDraft(res.text, keys);
      settle(v.ok ? { text: v.text, keys: v.keys } : null);
    })
    .catch(() => settle(null));
  return { promise, cancel: () => settle(null) };
}

const _check: StuckDraftModule = { selectEligibleTickets, buildStuckInput, validateStuckDraft, startStuckDraft };
void _check;
