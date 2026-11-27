/**
 * 【モック実装】features/goalsImport（設計 4.7・5.4・D-32・D-51）
 * 本実装 src/features/goalsImport.js に置き換わる。
 * goals.md を書き換えない。書くのは goals.draft.md だけ（確定は main の名前変更）。
 */
import { dirname, join } from 'node:path';
import type { GoalsImportModule } from '../../../targets/features';
import type { Deps } from '../../../targets/types';
import { isCopilotAllowed } from '../core/config';
import { toDateStr } from '../core/dateUtil';
import { parseGoals, serializeGoals } from '../md/goalsMd';

export function parseExtractedGoals(text: string): { ok: true; goals: { name: string; why: string }[] } | { ok: false } {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const goals: { name: string; why: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const h = /^## (G\d+):\s*(.+)$/.exec(lines[i].trim());
    if (!h) continue;
    const w = /^- なぜ:\s*(.*)$/.exec((lines[i + 1] ?? '').trim());
    goals.push({ name: h[2].trim(), why: w ? w[1].trim() : '' });
  }
  return goals.length ? { ok: true, goals } : { ok: false };
}

export function buildDraftText(extracted: { name: string; why: string }[], today: string): string {
  // ID は G1 から振り直す。目印・関連・メモは空、状態 active（D-32）
  return serializeGoals({
    version: 1,
    updated: today,
    warnings: [],
    goals: extracted.map((g, i) => ({
      id: `G${i + 1}`,
      name: g.name,
      why: g.why,
      mark: '',
      status: 'active',
      related: [],
      memo: '',
    })),
  });
}

export function checkConfirmable({
  goalsExists,
  draftText,
}: {
  goalsExists: boolean;
  draftText: string | null;
}): { ok: true } | { ok: false; reason: 'exists' | 'invalid' | 'missing' } {
  if (goalsExists) return { ok: false, reason: 'exists' }; // goals.md を上書きしない
  if (draftText === null) return { ok: false, reason: 'missing' };
  if (!parseGoals(draftText).goals.length) return { ok: false, reason: 'invalid' };
  return { ok: true };
}

const stamp = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

export async function extractGoals(
  imagePaths: string[],
  deps: Deps,
): Promise<{ ok: true } | { ok: false; reason: 'disabled' | 'failed' }> {
  if (!isCopilotAllowed(deps.getConfig(), 'goalsExtract')) return { ok: false, reason: 'disabled' };
  // 渡すのは選んだ画像だけ（設計 4.4）。input に目標・日次実績・worklog を入れない
  const res = await deps.runCopilot({
    purpose: 'goalsExtract',
    templateName: 'goals-extract',
    input: '',
    attachments: imagePaths.slice(0, 5),
  });
  if (!res.ok) return { ok: false, reason: 'failed' };
  const parsed = parseExtractedGoals(res.text);
  if (!parsed.ok) return { ok: false, reason: 'failed' };
  const now = deps.clock.now();
  const draft = deps.paths.goalsDraftFile;
  try {
    if (await deps.fs.exists(draft)) {
      // 既存の下書きは日時付きの名前で残す（D-51）
      await deps.fs.rename(draft, join(dirname(draft), `goals.draft.${stamp(now)}.md`));
    }
    await deps.fs.writeText(draft, buildDraftText(parsed.goals, toDateStr(now)));
  } catch {
    return { ok: false, reason: 'failed' };
  }
  return { ok: true };
}

const _check: GoalsImportModule = { parseExtractedGoals, buildDraftText, checkConfirmable, extractGoals };
void _check;
