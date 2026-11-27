/**
 * copilot/prompts（テスト設計 2.2.4。TC-PRM-01〜03）
 */
import { describe, expect, it } from 'vitest';
import { MemFs } from '../../helpers/memFs';
import { DEFAULT_PROMPT_FILES, prompts, readDefaultPrompt } from '../../subjects';

/** 要件 3.3 の4つのルール（TC-PRM-02）。既定 _rules.md の文の要点で確かめる */
const RULES_3_3: [string, RegExp][] = [
  ['①主語はタスクか目標。「あなたは」で評価しない', /主語は「タスク」か「目標」[\s\S]*「あなたは/],
  ['②否定語（未達・遅れ・サボり）を使わない', /未達[\s\S]*遅れ[\s\S]*サボり[\s\S]*使わない/],
  ['③止まっている目標は事実だけを示し、理由を問わない', /止まっている目標[\s\S]*事実だけ[\s\S]*理由は問わない/],
  ['④入力にない事実を足さない', /入力にない事実を足さない/],
];

describe('copilot/prompts', () => {
  // TC-PRM-01（REQ-F5-06, REQ-3.3-05）
  it('TC-PRM-01: _rules.md を先頭に付け、{{INPUT}} を差し込む', () => {
    const out = prompts.composePrompt('R', 'T {{INPUT}}', { input: 'I' });
    expect(out.startsWith('R')).toBe(true);
    expect(out).toContain('T I');
    expect(out).not.toContain('{{INPUT}}');
  });

  // TC-PRM-02（REQ-3.3-01, REQ-3.3-03, REQ-3.3-05, REQ-F5-06）
  // 要件を正とした（テスト設計 3章 #1）：設計 4.3 の既定 _rules.md には③がない。モックの既定には③を足している。
  it('TC-PRM-02: 同梱の既定テンプレートで組み立てたすべてのプロンプトに、3.3 の4つのルールが入る', () => {
    const rules = readDefaultPrompt('_rules.md');
    const templates = ['goals-extract.md', 'stuck-draft.md', 'daily.md', 'period-report.md', 'weekly-advice.md'];
    for (const t of templates) {
      const out = prompts.composePrompt(rules, readDefaultPrompt(t), { input: 'X', attachments: ['image1.png'] });
      for (const [label, re] of RULES_3_3) expect(re.test(out), `${t}: ${label}`).toBe(true);
    }
  });

  // TC-PRM-03（REQ-F5-06, REQ-5.1-01）
  it('TC-PRM-03: ないファイルと空の _rules.md は既定で作り、本人が編集した daily.md は上書きしない', async () => {
    const dir = '/data/gt/prompts';
    const fs = new MemFs({ [`${dir}/daily.md`]: '本人が編集した daily テンプレート {{INPUT}}', [`${dir}/_rules.md`]: '' });
    const copied = await prompts.ensureDefaultPrompts(dir, fs);
    expect(fs.get(`${dir}/daily.md`)).toBe('本人が編集した daily テンプレート {{INPUT}}');
    expect(copied).not.toContain('daily.md');
    expect(fs.get(`${dir}/_rules.md`)).toBe(readDefaultPrompt('_rules.md'));
    for (const name of DEFAULT_PROMPT_FILES.filter((n) => n !== 'daily.md')) {
      expect(copied).toContain(name);
      expect(fs.get(`${dir}/${name}`)).toBe(readDefaultPrompt(name));
    }
  });
});
