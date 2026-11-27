/**
 * 【モック実装】md/reportMd（β。設計 4.9.1 の下書きの構成）
 * 本実装 src/md/reportMd.js に置き換わる。
 * AI の有無で見出しの並びを変えない（要件 F8）。達成率などの表記を出さない。
 */
import type { MdReportModule, Report } from '../../../targets/md';
import type { WorkItem } from '../../../targets/types';
import { formatHours } from '../core/dateUtil';
import { joinFrontmatter } from './frontmatter';

const work = (w: WorkItem) => `- ${w.key}（${formatHours(w.hours)}）`;

export function serializeReport(report: Report): string {
  const blocks: string[] = [`# 期間実績レポート（${report.from}〜${report.to}）`];

  for (const g of report.goals) {
    const ls = [`## ${g.id}: ${g.name}`];
    if (g.mark) ls.push(`（前進の目印: ${g.mark}）`);
    ls.push('### 前進');
    if (g.progress.length) {
      ls.push(g.summary ? `- 要約: ${g.summary}` : '- 要約:');
      for (const p of g.progress) ls.push(`- ${p.date}: ${p.text}`);
    } else {
      ls.push('- この期間は前進の記録がありません');
    }
    if (g.highlights.length) {
      ls.push('### 本人の記録（原文）');
      for (const h of g.highlights) ls.push(`- ${h.date}: ${h.text}`);
    }
    if (g.work.length) {
      ls.push('### 関連作業');
      ls.push(...g.work.map(work));
    }
    blocks.push(ls.join('\n'));
  }

  const out = ['## 目標外'];
  if (report.outside.highlights.length) {
    out.push('### 本人の記録（原文）');
    for (const h of report.outside.highlights) out.push(`- ${h.date}: ${h.text}`);
  }
  if (report.outside.work.length) {
    out.push('### 関連作業');
    out.push(...report.outside.work.map(work));
  }
  blocks.push(out.join('\n'));

  const common = ['## 分かったこと（共通）'];
  common.push(report.commonLearnings.summary ? `- 要約: ${report.commonLearnings.summary}` : '- 要約:');
  for (const l of report.commonLearnings.items) common.push(`- ${l.date}: ${l.text}`);
  blocks.push(common.join('\n'));

  return joinFrontmatter(
    { from: report.from, to: report.to, generated: report.generated },
    `${blocks.join('\n\n')}\n`,
  );
}

const _check: MdReportModule = { serializeReport };
void _check;
