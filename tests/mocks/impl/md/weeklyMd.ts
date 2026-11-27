/**
 * 【モック実装】md/weeklyMd（β。設計 2.7）
 * 本実装 src/md/weeklyMd.js に置き換わる。
 */
import type { MdWeeklyModule, WeeklyDecision, WeeklyDoc } from '../../../targets/md';

export function parseWeekly(text: string): WeeklyDoc {
  const doc: WeeklyDoc = { weekId: '', adopted: [], skipped: [] };
  let mode: 'none' | 'adopt' | 'skip' = 'none';
  let cur: WeeklyDoc['adopted'][number] | null = null;
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    let m = /^# (\d{4}-W\d{2})$/.exec(line);
    if (m) {
      doc.weekId = m[1];
      continue;
    }
    if (/^## 採用$/.test(line)) {
      mode = 'adopt';
      cur = null;
      continue;
    }
    if (/^## 見送り$/.test(line)) {
      mode = 'skip';
      cur = null;
      continue;
    }
    if (mode === 'adopt') {
      m = /^- 目標:\s*(G\d+)$/.exec(line);
      if (m) {
        cur = { goalId: m[1], text: '', basis: '', adoptedDate: null };
        doc.adopted.push(cur);
        continue;
      }
      if (!cur) continue;
      if ((m = /^\s+- 候補:\s*(.*)$/.exec(line))) cur.text = m[1];
      else if ((m = /^\s+- 根拠:\s*(.*)$/.exec(line))) cur.basis = m[1];
      else if ((m = /^\s+- 採用した日:\s*(\d{4}-\d{2}-\d{2})$/.exec(line))) cur.adoptedDate = m[1];
    } else if (mode === 'skip') {
      m = /^- 目標:\s*(G\d+) \/ 候補:\s*(.*)$/.exec(line);
      if (m) doc.skipped.push({ goalId: m[1], text: m[2] });
    }
  }
  return doc;
}

function sectionEnd(lines: string[], start: number): number {
  let i = start + 1;
  while (i < lines.length && !/^#{1,2} /.test(lines[i])) i++;
  return i;
}

export function appendDecision(text: string | null, weekId: string, decision: WeeklyDecision): string {
  const lines = text ? text.replace(/\r\n/g, '\n').split('\n') : [];
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (!lines.some((l) => /^# \d{4}-W\d{2}/.test(l))) lines.unshift(`# ${weekId}`);

  if (decision.decision === 'adopt') {
    let idx = lines.indexOf('## 採用');
    if (idx < 0) {
      const skipIdx = lines.indexOf('## 見送り');
      idx = skipIdx < 0 ? lines.length : skipIdx;
      lines.splice(idx, 0, '## 採用');
    }
    const end = sectionEnd(lines, idx);
    lines.splice(
      end,
      0,
      `- 目標: ${decision.goalId}`,
      `  - 候補: ${decision.text}`,
      `  - 根拠: ${decision.basis}`,
      `  - 採用した日: ${decision.date}`,
    );
  } else {
    let idx = lines.indexOf('## 見送り');
    if (idx < 0) {
      lines.push('## 見送り');
      idx = lines.length - 1;
    }
    const end = sectionEnd(lines, idx);
    // 見送りの理由は記録しない（設計 2.7）
    lines.splice(end, 0, `- 目標: ${decision.goalId} / 候補: ${decision.text}`);
  }
  return `${lines.join('\n')}\n`;
}

const _check: MdWeeklyModule = { parseWeekly, appendDecision };
void _check;
