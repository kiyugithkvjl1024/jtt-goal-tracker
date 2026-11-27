/**
 * 【モック実装】md/frontmatter（設計 8.4。key: value のみ）
 * 本実装 src/md/frontmatter.js に置き換わる。
 */
import type { FrontmatterValue, MdFrontmatterModule } from '../../../targets/md';

function parseValue(v: string): FrontmatterValue {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  return v;
}

export function splitFrontmatter(text: string): { data: { [k: string]: FrontmatterValue }; body: string } {
  const t = text.replace(/\r\n/g, '\n');
  if (!t.startsWith('---\n')) return { data: {}, body: t };
  const end = t.indexOf('\n---', 3);
  if (end < 0) return { data: {}, body: t };
  const after = t.indexOf('\n', end + 1);
  const head = t.slice(4, end);
  const body = after < 0 ? '' : t.slice(after + 1);
  const data: { [k: string]: FrontmatterValue } = {};
  for (const line of head.split('\n')) {
    const m = /^([A-Za-z][\w-]*):\s?(.*)$/.exec(line);
    if (m) data[m[1]] = parseValue(m[2].trim());
  }
  return { data, body };
}

export function joinFrontmatter(data: { [k: string]: FrontmatterValue | undefined }, body: string): string {
  const lines = Object.entries(data)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${String(v)}`);
  return `---\n${lines.join('\n')}\n---\n${body}`;
}

const _check: MdFrontmatterModule = { splitFrontmatter, joinFrontmatter };
void _check;
