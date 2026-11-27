/**
 * 【モック実装】copilot/prompts（設計 2.1・4.3・E16）
 * 本実装 src/copilot/prompts.js に置き換わる。
 * 同梱の既定は tests/mocks/impl/copilot/defaults/ に置いた（本実装では src/copilot/defaults/）。
 *
 * 設計との差（テスト設計 3章 #1）：設計 4.3 の既定 `_rules.md` には、3.3 の
 * 「止まっている目標は事実だけを示し、理由は問わない」が入っていない。
 * 要件を正としてテストを書いたため、このモックの既定 `_rules.md` にはその1行を足している。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CopilotPromptsModule } from '../../../targets/jtt-jira-copilot';
import type { DepsFs } from '../../../targets/types';

export const DEFAULTS_DIR = fileURLToPath(new URL('./defaults/', import.meta.url));

/** α の4つ＋β の2つ（設計 2.1） */
export const DEFAULT_PROMPT_FILES = [
  '_rules.md',
  'goals-extract.md',
  'stuck-draft.md',
  'daily.md',
  'period-report.md',
  'weekly-advice.md',
] as const;

export function readDefaultPrompt(name: string): string {
  return readFileSync(join(DEFAULTS_DIR, name), 'utf8');
}

export function composePrompt(
  rulesText: string,
  templateText: string,
  { input, attachments }: { input: string; attachments?: string[] },
): string {
  const body = templateText
    .split('{{INPUT}}')
    .join(input)
    .split('{{ATTACHMENTS}}')
    .join((attachments ?? []).join(', '));
  // _rules.md は必ず先頭に付ける（設計 4.3）
  return `${rulesText.trimEnd()}\n\n${body}`;
}

export async function ensureDefaultPrompts(promptsDir: string, fs: DepsFs): Promise<string[]> {
  const copied: string[] = [];
  for (const name of DEFAULT_PROMPT_FILES) {
    const p = join(promptsDir, name);
    const cur = await fs.readText(p);
    // ない・空なら既定で作る。中身のあるファイルは上書きしない（設計 2.1・E16）
    if (cur === null || cur.trim() === '') {
      await fs.writeText(p, readDefaultPrompt(name));
      copied.push(name);
    }
  }
  return copied;
}

const _check: CopilotPromptsModule = { composePrompt, ensureDefaultPrompts };
void _check;
