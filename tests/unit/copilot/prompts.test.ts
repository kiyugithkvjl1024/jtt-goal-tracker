/**
 * copilot/prompts（テスト設計 2.2.4。TC-PRM-01〜03）
 * α の完了条件（ガイド S6）は α の4ファイルだけで通る。β の既定テンプレート（period-report.md・weekly-advice.md）は、
 * β を含めて流すとき（GT_SKIP_BETA を付けないとき）だけ確かめる。
 */
import { describe, expect, it } from 'vitest';
import { BETA_ENABLED } from '../../helpers/beta';
import { MemFs } from '../../helpers/memFs';
import { prompts, readDefaultPrompt } from '../../subjects';

/** 要件 3.3 の4つのルール（TC-PRM-02）。既定 _rules.md の文の要点で確かめる */
const RULES_3_3: [string, RegExp][] = [
  ['①主語はタスクか目標。「あなたは」で評価しない', /主語は「タスク」か「目標」[\s\S]*「あなたは/],
  ['②否定語（未達・遅れ・サボり）を使わない', /未達[\s\S]*遅れ[\s\S]*サボり[\s\S]*使わない/],
  ['③止まっている目標は事実だけを示し、理由を問わない', /止まっている目標[\s\S]*事実だけ[\s\S]*理由は問わない/],
  ['④入力にない事実を足さない', /入力にない事実を足さない/],
];

const ALPHA_TEMPLATES = ['goals-extract.md', 'stuck-draft.md', 'daily.md'];
const BETA_TEMPLATES = ['period-report.md', 'weekly-advice.md'];

describe('copilot/prompts', () => {
  // TC-PRM-01（REQ-F5-06, REQ-3.3-05）
  it('TC-PRM-01: ルールを先頭に付け、{{INPUT}} を差し込む', () => {
    const out = prompts.composePrompt('RULES-X', 'TEMPLATE {{INPUT}}', { input: 'I' });
    expect(out).toContain('RULES-X');
    expect(out).toContain('TEMPLATE I');
    expect(out.indexOf('RULES-X')).toBeLessThan(out.indexOf('TEMPLATE I'));
    expect(out).not.toContain('{{INPUT}}');
  });

  // TC-PRM-02（REQ-3.3-01, REQ-3.3-03, REQ-3.3-05, REQ-F5-06）
  it('TC-PRM-02: 既定のテンプレートで組み立てたプロンプトに 3.3 の4つのルールが入り、本人が _rules.md から消しても補われる', () => {
    const rules = readDefaultPrompt('_rules.md');
    const templates = BETA_ENABLED ? [...ALPHA_TEMPLATES, ...BETA_TEMPLATES] : ALPHA_TEMPLATES;
    // (a) 同梱の既定 _rules.md
    for (const t of templates) {
      const out = prompts.composePrompt(rules, readDefaultPrompt(t), { input: 'X', attachments: ['image1.png'] });
      for (const [label, re] of RULES_3_3) expect(re.test(out), `${t}: ${label}`).toBe(true);
    }
    // (b) 本人が編集して必須の行を消した _rules.md（D-54）。本人が足した行は残る
    const edited = '【文面ルール】\n- 本人が足したルール';
    const out = prompts.composePrompt(edited, readDefaultPrompt('daily.md'), { input: 'X' });
    for (const [label, re] of RULES_3_3) expect(re.test(out), `edited: ${label}`).toBe(true);
    expect(out).toContain('- 本人が足したルール');
    for (const l of prompts.REQUIRED_RULE_LINES) expect(rules, l).toContain(l); // 必須の行は既定の _rules.md の行そのもの
  });

  // TC-PRM-03（REQ-F5-06, REQ-5.1-01）
  it('TC-PRM-03: ないファイルと空の _rules.md は既定で作り、本人が編集した daily.md は上書きしない', async () => {
    const dir = '/data/gt/prompts';
    const run = async (beta: boolean) => {
      const fs = new MemFs({ [`${dir}/daily.md`]: '本人が編集した daily テンプレート {{INPUT}}', [`${dir}/_rules.md`]: '' });
      const copied = await prompts.ensureDefaultPrompts(dir, fs, { beta });
      expect(fs.get(`${dir}/daily.md`)).toBe('本人が編集した daily テンプレート {{INPUT}}');
      expect(copied).not.toContain('daily.md');
      expect(fs.get(`${dir}/_rules.md`)).toBe(readDefaultPrompt('_rules.md'));
      return { fs, copied };
    };
    // (a) α：α の4ファイルだけを扱う（β のファイルは作らない）
    const a = await run(false);
    for (const name of prompts.ALPHA_PROMPT_FILES.filter((n) => n !== 'daily.md')) {
      expect(a.copied).toContain(name);
      expect(a.fs.get(`${dir}/${name}`)).toBe(readDefaultPrompt(name));
    }
    for (const name of prompts.BETA_PROMPT_FILES) expect(a.copied).not.toContain(name);
    // (b) β のビルド：β の2ファイルも作る（β を流すときだけ）
    if (BETA_ENABLED) {
      const b = await run(true);
      for (const name of prompts.BETA_PROMPT_FILES) {
        expect(b.copied).toContain(name);
        expect(b.fs.get(`${dir}/${name}`)).toBe(readDefaultPrompt(name));
      }
    }
  });
});
