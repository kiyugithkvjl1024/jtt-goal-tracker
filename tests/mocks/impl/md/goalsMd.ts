/**
 * 【モック実装】md/goalsMd（設計 2.3）
 * 本実装 src/md/goalsMd.js に置き換わる。
 * 行末の `# …` は解釈しない（値の一部として読む。D-09）。
 */
import type { MdGoalsModule } from '../../../targets/md';
import type { Goal, GoalsDoc } from '../../../targets/types';
import { joinFrontmatter, splitFrontmatter } from './frontmatter';

const HEADING = /^## (G\d+):\s*(.+)$/;
const FIELDS: [RegExp, (g: Goal, v: string) => void][] = [
  [/^- なぜ:\s*(.*)$/, (g, v) => (g.why = v)],
  [/^- 前進の目印:\s*(.*)$/, (g, v) => (g.mark = v)],
  [/^- 状態:\s*(active|paused)\s*$/, (g, v) => (g.status = v as Goal['status'])],
  [/^- 関連:\s*(.*)$/, (g, v) => (g.related = v.split(/[,、]/).map((s) => s.trim()).filter(Boolean))],
  [/^- メモ:\s*(.*)$/, (g, v) => (g.memo = v)],
];

export function parseGoals(text: string): GoalsDoc {
  const { data, body } = splitFrontmatter(text);
  const goals: Goal[] = [];
  const warnings: string[] = [];
  let cur: Goal | null = null;
  for (const raw of body.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const h = HEADING.exec(line);
    if (h) {
      if (goals.some((g) => g.id === h[1])) {
        warnings.push(`duplicate:${h[1]}`);
        cur = null; // 同じ ID が2回出たら最初のものだけを使う
        continue;
      }
      cur = { id: h[1], name: h[2].trim(), why: '', mark: '', status: 'active', related: [], memo: '' };
      goals.push(cur);
      continue;
    }
    if (line.startsWith('## ')) {
      cur = null;
      continue;
    }
    if (!cur) continue;
    for (const [re, set] of FIELDS) {
      const m = re.exec(line);
      if (m) {
        set(cur, m[1].trim());
        break;
      }
    }
  }
  return {
    version: typeof data.version === 'number' ? data.version : 1,
    updated: data.updated === undefined ? null : String(data.updated),
    goals,
    warnings,
  };
}

const field = (k: string, v: string) => (v ? `- ${k}: ${v}` : `- ${k}:`);

export function serializeGoals(doc: GoalsDoc): string {
  const blocks = doc.goals.map((g) =>
    [
      `## ${g.id}: ${g.name}`,
      field('なぜ', g.why),
      field('前進の目印', g.mark),
      field('状態', g.status),
      field('関連', g.related.join(', ')),
      field('メモ', g.memo),
    ].join('\n'),
  );
  return joinFrontmatter({ version: doc.version, updated: doc.updated ?? undefined }, `\n${blocks.join('\n\n')}\n`);
}

const _check: MdGoalsModule = { parseGoals, serializeGoals };
void _check;
