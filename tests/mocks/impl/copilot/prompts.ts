/**
 * 【モック実装】copilot/prompts（設計 2.1・4.3・8.5・E16・D-54）
 * 本実装 src/copilot/prompts.js に置き換わる。
 * 同梱の既定は tests/mocks/impl/copilot/defaults/ に置いた（本実装では src/copilot/defaults/）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CopilotPromptsModule } from '../../../targets/jtt-jira-copilot';
import type { DepsFs } from '../../../targets/types';

export const DEFAULTS_DIR = fileURLToPath(new URL('./defaults/', import.meta.url));

/** α の4つ（設計 2.1・8.5） */
export const ALPHA_PROMPT_FILES = ['_rules.md', 'goals-extract.md', 'stuck-draft.md', 'daily.md'] as const;
/** β の2つ（β のビルドでだけ複製する） */
export const BETA_PROMPT_FILES = ['period-report.md', 'weekly-advice.md'] as const;
/** α と β のすべて */
export const DEFAULT_PROMPT_FILES = [...ALPHA_PROMPT_FILES, ...BETA_PROMPT_FILES] as const;

/** 既定 `_rules.md` の必須4行（要件 3.3 の主語・否定語・止まっている目標・事実を足さない。D-54） */
export const REQUIRED_RULE_LINES = [
  '- 主語は「タスク」か「目標」にする。「あなたは〜」で人を評価しない。褒める言葉も責める言葉も書かない。',
  '- 「未達」「遅れ」「サボり」などの否定語を使わない。',
  '- 止まっている目標（しばらく記録がない目標）は、記録がないという事実だけを示す。理由は問わない。',
  '- 入力にない事実を足さない。入力にないチケットキー・数値・出来事を書かない。',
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
  // 本人が編集した _rules.md に必須の行が欠けていれば、前に補う（本人の編集は消さない。D-54）
  const missing = REQUIRED_RULE_LINES.filter((l) => !rulesText.includes(l));
  const rules = [...missing, rulesText.trimEnd()].filter(Boolean).join('\n');
  // ルールは必ず先頭に付ける（設計 4.3）
  return `${rules}\n\n${body}`;
}

export async function ensureDefaultPrompts(
  promptsDir: string,
  fs: DepsFs,
  { beta }: { beta: boolean } = { beta: false },
): Promise<string[]> {
  const copied: string[] = [];
  const names = beta ? DEFAULT_PROMPT_FILES : ALPHA_PROMPT_FILES;
  for (const name of names) {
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

const _check: CopilotPromptsModule = {
  composePrompt,
  ensureDefaultPrompts,
  REQUIRED_RULE_LINES,
  ALPHA_PROMPT_FILES,
  BETA_PROMPT_FILES,
  readDefaultPrompt,
};
void _check;
