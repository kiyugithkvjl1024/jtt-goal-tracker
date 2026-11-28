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
 * β の出力（F8・F9）に足す禁止語（設計 4.8・D-33）。
 * 要件 F8「〜を達成した」「〜が不足している」、F9「〜が足りない」「〜すべき」の評価・指示の言い回しに絞る。
 * `%` や「不足分」「達成に向けた」のような事実の記述は弾かない。
 * 画面文言の静的検査（TC-STA-04）が features/ を調べるため、語の一覧はここ（copilot/）にだけ置く。
 */
export const FORBIDDEN_BETA_EXTRA = ['達成し', '達成率', '達成度', '不足して', '足りない', 'すべき'];

export function containsForbiddenFor(text: string, _purpose: 'periodReport' | 'weeklyAdvice'): boolean {
  if (containsForbidden(text, { stuckDraft: false })) return true;
  return FORBIDDEN_BETA_EXTRA.some((w) => text.includes(w));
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
