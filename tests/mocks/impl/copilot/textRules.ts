/**
 * 【モック実装】copilot/textRules（設計 2.4.3・4.8）
 * 本実装 src/copilot/textRules.js に置き換わる。
 */
import type { CopilotTextRulesModule } from '../../../targets/jtt-jira-copilot';

export const TICKET_KEY_RE = /[A-Z][A-Z0-9]+-\d+/g;

export function extractTicketKeys(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(new RegExp(TICKET_KEY_RE.source, 'g'))) {
    if (!out.includes(m[0])) out.push(m[0]);
  }
  return out;
}

/** D-33 */
const FORBIDDEN_ALL = ['未達', '遅れ', 'サボ', 'あなた'];
const FORBIDDEN_STUCK = ['詰ま', '難航', '苦戦'];

export function containsForbidden(text: string, { stuckDraft }: { stuckDraft: boolean }): boolean {
  const words = stuckDraft ? [...FORBIDDEN_ALL, ...FORBIDDEN_STUCK] : FORBIDDEN_ALL;
  return words.some((w) => text.includes(w));
}

/**
 * β の出力に足す禁止語（要件 F8・F9 を正とした追加。テスト設計 3章 #5）。
 * 設計 4.8（D-33）には無いため、本実装の前に設計へ追記するかを決めること。
 * 画面文言の静的検査（TC-STA-04）が features/ を調べるため、語の一覧はここ（copilot/）にだけ置く。
 * - F8：「〜を達成した」「〜が不足している」などの評価語と、達成率・％の表記
 * - F9：「〜すべき」などの指示の言い回し
 */
export const FORBIDDEN_REPORT_EXTRA = ['達成', '不足', '%', '％'];
export const FORBIDDEN_WEEKLY_EXTRA = ['すべき'];

export function containsForbiddenFor(text: string, purpose: 'periodReport' | 'weeklyAdvice'): boolean {
  if (containsForbidden(text, { stuckDraft: false })) return true;
  const extra = purpose === 'periodReport' ? FORBIDDEN_REPORT_EXTRA : FORBIDDEN_WEEKLY_EXTRA;
  return extra.some((w) => text.includes(w));
}

export function stripFences(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => !/^\s*```/.test(l))
    .join('\n');
}

const _check: CopilotTextRulesModule = { TICKET_KEY_RE, extractTicketKeys, containsForbidden, stripFences };
void _check;
