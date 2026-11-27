/**
 * モック実装の内部補助（インターフェース外）。本実装では各モジュールの中に持つか、共通化する。
 */
import { extractTicketKeys } from '../copilot/textRules';

export const clone = <T>(v: T): T => structuredClone(v);

/** 先頭のチケットキー（文が KEY で始まる場合だけ） */
export function leadingKey(text: string): string | null {
  const k = extractTicketKeys(text)[0];
  return k && text.startsWith(k) ? k : null;
}

/** 同じ文、または同じチケットキーで始まるものを重複とみなす（設計 5.1.3・5.2.3） */
export function dedupeBy<T>(items: T[], textOf: (t: T) => string): T[] {
  const seenText = new Set<string>();
  const seenKey = new Set<string>();
  const out: T[] = [];
  for (const it of items) {
    const text = textOf(it);
    const key = leadingKey(text);
    if (seenText.has(text) || (key && seenKey.has(key))) continue;
    seenText.add(text);
    if (key) seenKey.add(key);
    out.push(it);
  }
  return out;
}
