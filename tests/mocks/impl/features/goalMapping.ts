/**
 * 【モック実装】features/goalMapping（設計 5.3・D-50）
 * 本実装 src/features/goalMapping.js に置き換わる。
 * 紐付けは「関連」のキー完全一致・キーワード部分一致だけ。AI に推測させない。
 */
import type { GoalMappingModule } from '../../../targets/features';
import type { Goal, Highlight } from '../../../targets/types';
import { extractTicketKeys, TICKET_KEY_RE } from '../copilot/textRules';

const FULL_KEY = new RegExp(`^${TICKET_KEY_RE.source}$`);

function termMatches(term: string, text: string, keys: string[]): boolean {
  if (term.length < 2) return false; // 2文字未満の語は無視
  if (FULL_KEY.test(term)) return keys.includes(term);
  return text.toLowerCase().includes(term.toLowerCase());
}

export function mapTextToGoals(text: string, goals: Goal[]): string[] {
  const keys = extractTicketKeys(text);
  return goals.filter((g) => g.related.some((t) => termMatches(t, text, keys))).map((g) => g.id);
}

export function mapTicketToGoals(ticket: { key: string; summary: string }, goals: Goal[]): string[] {
  return mapTextToGoals(`${ticket.key} ${ticket.summary}`, goals);
}

export function goalsForHighlight(highlight: Highlight, goals: Goal[]): string[] {
  // 自由入力で目標を選んだものはその目標だけ
  if (highlight.goalId) return goals.some((g) => g.id === highlight.goalId) ? [highlight.goalId] : [];
  return mapTextToGoals(highlight.text, goals);
}

const _check: GoalMappingModule = { mapTicketToGoals, mapTextToGoals, goalsForHighlight };
void _check;
