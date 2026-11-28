/**
 * 【モック実装】md/dailyMd（設計 2.4）
 * 本実装 src/md/dailyMd.js に置き換わる。
 */
import type { MdDailyModule } from '../../../targets/md';
import type { DailyDoc, StuckOrigin, WorkItem } from '../../../targets/types';
import { formatHours } from '../core/dateUtil';
import { joinFrontmatter, splitFrontmatter } from './frontmatter';

const SEC = {
  morning: '朝',
  results: '実績（目標別）',
  learnings: '今日分かったこと',
  ifThens: '明日の一手',
  raw: '生データ',
} as const;

const ORIGIN_TO_LABEL: Record<StuckOrigin, string> = { self: '本人', draftAsIs: '仮案そのまま', draftEdited: '仮案を修正' };
const LABEL_TO_ORIGIN: Record<string, StuckOrigin> = { 本人: 'self', 仮案そのまま: 'draftAsIs', 仮案を修正: 'draftEdited' };

const WORK_ITEM = /([A-Z][A-Z0-9]+-\d+)（(\d+(?:\.\d+)?)h）/g;
/** 詰まりの行（または続き行）の末尾の出所 */
const STUCK_END = /^(.*) （出所: (本人|仮案そのまま|仮案を修正)）$/;

function parseWorkItems(text: string): WorkItem[] {
  return [...text.matchAll(WORK_ITEM)].map((m) => ({ key: m[1], hours: Number(m[2]) }));
}

export function emptyDaily(date: string): DailyDoc {
  return {
    date,
    generated: false,
    stuckDraftKeys: [],
    morning: { candidates: [], ifThenRewrites: [] },
    results: { goals: [], outside: [] },
    learnings: [],
    ifThens: [],
    raw: { highlights: [], stuck: [], worklog: [] },
    extraSections: [],
  };
}

export function parseDaily(text: string, dateFromFileName: string): DailyDoc {
  const { data, body } = splitFrontmatter(text);
  // ファイル名と食い違う場合はファイル名を正とする（設計 2.4.2）
  const doc = emptyDaily(dateFromFileName || String(data.date ?? ''));
  doc.generated = data.generated === true;
  if (typeof data.stuckDraft === 'string' && data.stuckDraft.trim()) {
    doc.stuckDraftKeys = data.stuckDraft.split(/,\s*/).map((s) => s.trim()).filter(Boolean);
  }

  // `## ` の節に分ける
  const sections: { heading: string; lines: string[] }[] = [];
  for (const line of body.split('\n')) {
    if (/^## /.test(line)) sections.push({ heading: line.slice(3).trim(), lines: [] });
    else if (sections.length) sections[sections.length - 1].lines.push(line);
  }

  for (const s of sections) {
    const lines = s.lines.map((l) => l.replace(/\s+$/, ''));
    switch (s.heading) {
      case SEC.morning:
        for (const l of lines) {
          let m = /^- 今日の候補:\s*(.*)$/.exec(l);
          if (m) doc.morning.candidates = m[1].split(', ').map((c) => c.trim()).filter(Boolean);
          m = /^- if-then の書き換え:\s*(.+)$/.exec(l);
          if (m) doc.morning.ifThenRewrites.push(m[1]);
        }
        break;
      case SEC.results: {
        let goal: DailyDoc['results']['goals'][number] | null = null;
        let outside = false;
        for (const l of lines) {
          const g = /^### (G\d+):\s*(.*)$/.exec(l);
          if (g) {
            goal = { id: g[1], name: g[2], progress: null, work: [] };
            doc.results.goals.push(goal);
            outside = false;
            continue;
          }
          if (/^### 目標外\s*$/.test(l)) {
            goal = null;
            outside = true;
            continue;
          }
          if (goal) {
            const p = /^- 前進:\s*(.+)$/.exec(l);
            if (p) goal.progress = p[1];
            const w = /^- 関連作業:\s*(.*)$/.exec(l);
            if (w) goal.work = parseWorkItems(w[1]);
          } else if (outside && /^- /.test(l)) {
            doc.results.outside.push(...parseWorkItems(l));
          }
        }
        break;
      }
      case SEC.learnings:
        for (const l of lines) {
          const m = /^- (.+)$/.exec(l);
          if (m) doc.learnings.push(m[1]);
        }
        break;
      case SEC.ifThens:
        for (const l of lines) {
          const m = /^- (.+)$/.exec(l);
          if (m) doc.ifThens.push(m[1]);
        }
        break;
      case SEC.raw: {
        // 2行以上の詰まり：2行目以降は2スペース字下げの続き行で、出所は最後の行に付く（D-55）
        let pending: string[] | null = null;
        for (const l of lines) {
          if (pending) {
            const c = /^ {2}(.*)$/.exec(l);
            if (c) {
              const end = STUCK_END.exec(c[1]);
              if (end) {
                doc.raw.stuck.push({ text: [...pending, end[1]].join('\n'), origin: LABEL_TO_ORIGIN[end[2]] });
                pending = null;
              } else pending.push(c[1]);
              continue;
            }
            pending = null; // 出所のない詰まりは読まない（書式の外）
          }
          let m = /^- ハイライト: (.*?)(?: （目標: (G\d+)）)?$/.exec(l);
          if (m) {
            doc.raw.highlights.push({ text: m[1], goalId: m[2] ?? null });
            continue;
          }
          m = /^- 詰まり: (.*)$/.exec(l);
          if (m) {
            const end = STUCK_END.exec(m[1]);
            if (end) doc.raw.stuck.push({ text: end[1], origin: LABEL_TO_ORIGIN[end[2]] });
            else pending = [m[1]];
            continue;
          }
          m = /^- worklog:\s*(.*)$/.exec(l);
          if (m) {
            doc.raw.worklog = m[1]
              .split(' / ')
              .map((p) => /^([A-Z][A-Z0-9]+-\d+) (\d+(?:\.\d+)?)h$/.exec(p.trim()))
              .filter((x): x is RegExpExecArray => x !== null)
              .map((x) => ({ key: x[1], hours: Number(x[2]) }));
          }
        }
        break;
      }
      default: {
        // 本人が足した節は内容を変えずに残す（D-15）
        const ls = [...s.lines];
        while (ls.length && ls[ls.length - 1].trim() === '') ls.pop();
        doc.extraSections.push({ heading: s.heading, body: ls.join('\n') });
      }
    }
  }
  return doc;
}

const workText = (w: WorkItem) => `${w.key}（${formatHours(w.hours)}）`;

export function serializeDaily(doc: DailyDoc): string {
  const blocks: string[] = [];

  const morning: string[] = [];
  if (doc.morning.candidates.length) {
    // 候補文中の `,` は `、` に置き換える（D-13）
    morning.push(`- 今日の候補: ${doc.morning.candidates.map((c) => c.replace(/,/g, '、')).join(', ')}`);
  }
  for (const r of doc.morning.ifThenRewrites) morning.push(`- if-then の書き換え: ${r}`);
  if (morning.length) blocks.push([`## ${SEC.morning}`, ...morning].join('\n'));

  const sub: string[] = [];
  for (const g of doc.results.goals) {
    const ls = [`### ${g.id}: ${g.name}`];
    if (g.progress) ls.push(`- 前進: ${g.progress}`); // 前進は関連作業より前（P2）
    if (g.work.length) ls.push(`- 関連作業: ${g.work.map(workText).join(', ')}`);
    sub.push(ls.join('\n'));
  }
  if (doc.results.outside.length) {
    sub.push(['### 目標外', ...doc.results.outside.map((w) => `- ${workText(w)}`)].join('\n'));
  }
  if (sub.length) blocks.push(`## ${SEC.results}\n${sub.join('\n\n')}`);

  if (doc.learnings.length) blocks.push([`## ${SEC.learnings}`, ...doc.learnings.map((l) => `- ${l}`)].join('\n'));
  if (doc.ifThens.length) blocks.push([`## ${SEC.ifThens}`, ...doc.ifThens.map((l) => `- ${l}`)].join('\n'));

  const raw: string[] = [];
  for (const h of doc.raw.highlights) raw.push(`- ハイライト: ${h.text}${h.goalId ? ` （目標: ${h.goalId}）` : ''}`);
  for (const s of doc.raw.stuck) {
    // 2行以上は続き行を2スペース字下げにし、出所を最後の行に付ける（D-55）
    const ls = s.text.split('\n');
    ls[ls.length - 1] += ` （出所: ${ORIGIN_TO_LABEL[s.origin]}）`;
    raw.push(`- 詰まり: ${ls[0]}`, ...ls.slice(1).map((l) => `  ${l}`));
  }
  if (doc.raw.worklog.length) {
    raw.push(`- worklog: ${doc.raw.worklog.map((w) => `${w.key} ${formatHours(w.hours)}`).join(' / ')}`);
  }
  if (raw.length) blocks.push([`## ${SEC.raw}`, ...raw].join('\n'));

  for (const e of doc.extraSections) blocks.push(e.body ? `## ${e.heading}\n${e.body}` : `## ${e.heading}`);

  const fm = {
    date: doc.date,
    generated: doc.generated,
    stuckDraft: doc.stuckDraftKeys.length ? doc.stuckDraftKeys.join(', ') : undefined,
  };
  return joinFrontmatter(fm, `\n${blocks.join('\n\n')}\n`);
}

export function hasRawSection(doc: DailyDoc): boolean {
  return doc.raw.highlights.length > 0 || doc.raw.stuck.length > 0 || doc.raw.worklog.length > 0;
}

const _check: MdDailyModule = { parseDaily, serializeDaily, emptyDaily, hasRawSection };
void _check;
