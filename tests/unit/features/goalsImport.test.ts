/**
 * features/goalsImport（テスト設計 2.2.5。TC-GIM-01〜06。06 は手動テストから移した分）
 */
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeDeps } from '../../helpers/deps';
import { at, dailyPath, enabledConfig, fixture, GOALS_MD, makeConfig, standardPaths, TODAY } from '../../helpers/fixtures';
import { norm } from '../../helpers/memFs';
import { goalsImport, goalsMd } from '../../subjects';
import type { CopilotResult } from '../../targets/types';

const P = standardPaths();
const DAILY = fixture('daily/example-5.3.md');

describe('features/goalsImport', () => {
  // TC-GIM-01（REQ-F1-01, REQ-F1-04, REQ-F5-07, REQ-F7-04）
  it('TC-GIM-01: 選んだ画像だけを渡して下書きを作り、goals.draft.md だけに書く', async () => {
    const t = makeDeps({
      now: at(TODAY, '10:00'),
      config: enabledConfig(),
      files: { [P.goalsFile]: GOALS_MD, [dailyPath(TODAY)]: DAILY },
      copilot: () => ({ ok: true, text: '## G1: 目標A\n- なぜ: 理由A' }),
    });
    const res = await goalsImport.extractGoals(['/img/a.png', '/img/b.png'], t.deps);
    expect(res).toEqual({ ok: true });
    expect(t.copilotCalls).toHaveLength(1);
    expect(t.copilotCalls[0].purpose).toBe('goalsExtract');
    expect(t.copilotCalls[0].attachments).toEqual(['/img/a.png', '/img/b.png']);
    const input = t.copilotCalls[0].input;
    for (const s of ['設計レビュー', '手戻り', 'PROJ-', '生データ', 'worklog', '〇〇の実装']) expect(input).not.toContain(s);
    expect(t.fs.writtenPaths()).toEqual([norm(P.goalsDraftFile)]);
    expect(t.fs.get(P.goalsFile)).toBe(GOALS_MD);
  });

  // TC-GIM-02（REQ-F1-02, REQ-F1-03）
  it('TC-GIM-02: 「なぜ」は AI の候補を入れ、「前進の目印」は AI が書いても空欄にする', () => {
    const parsed = goalsImport.parseExtractedGoals(fixture('copilot/goals-extract-with-mark.md'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const lines = goalsImport.buildDraftText(parsed.goals, TODAY).split('\n');
    expect(lines).toContain('- なぜ: 理由A');
    expect(lines).toContain('- 前進の目印:');
    expect(lines.join('\n')).not.toContain('AI が書いた目印');
    expect(lines).toContain('- 状態: active');
  });

  // TC-GIM-03（REQ-6.2-02）
  it('TC-GIM-03: 無効化中は disabled を返し、何も書かない', async () => {
    const t = makeDeps({ now: at(TODAY), config: makeConfig(), copilot: () => ({ ok: true, text: fixture('copilot/goals-extract-ok.md') }) });
    expect(await goalsImport.extractGoals(['/img/a.png'], t.deps)).toEqual({ ok: false, reason: 'disabled' });
    expect(t.fs.writes).toHaveLength(0);
    expect(t.copilotCalls).toHaveLength(0);
  });

  // TC-GIM-04（REQ-F1-04）
  it('TC-GIM-04: 生成の失敗・目標0件なら failed で、goals.md と既存の下書きはどちらも変わらない', async () => {
    const outputs: CopilotResult[] = [
      { ok: false, kind: 'timeout' }, // (a)
      { ok: true, text: fixture('copilot/goals-extract-none.md') }, // (b)
    ];
    for (const out of outputs) {
      const t = makeDeps({
        now: at(TODAY),
        config: enabledConfig(),
        files: { [P.goalsFile]: GOALS_MD, [P.goalsDraftFile]: '既存の下書き' },
        copilot: () => out,
      });
      expect(await goalsImport.extractGoals(['/img/a.png'], t.deps)).toEqual({ ok: false, reason: 'failed' });
      expect(t.fs.get(P.goalsFile)).toBe(GOALS_MD);
      expect(t.fs.get(P.goalsDraftFile)).toBe('既存の下書き');
      expect(t.fs.writes).toHaveLength(0);
      expect(t.fs.renames).toHaveLength(0);
    }
  });

  // TC-GIM-05（REQ-F1-04, REQ-F1-06, REQ-3.1-P6, REQ-7-08）
  it('TC-GIM-05: goals.md があるときは確定しない（上書きしない）。下書きに目標がなければ確定しない', () => {
    const draft1 = goalsImport.buildDraftText([{ name: '目標A', why: '理由A' }], TODAY);
    const draft0 = '---\nversion: 1\nupdated: 2026-11-26\n---\n\n';
    expect(goalsImport.checkConfirmable({ goalsExists: true, draftText: draft1 })).toEqual({ ok: false, reason: 'exists' }); // (a)
    expect(goalsImport.checkConfirmable({ goalsExists: false, draftText: draft1 })).toEqual({ ok: true }); // (b)
    expect(goalsImport.checkConfirmable({ goalsExists: false, draftText: draft0 }).ok).toBe(false); // (c)
  });
});

// ---------------------------------------------------------------------------
// 手動テストから移した分（manual-reduction-log.md。TC-MAN-20 の、ファイルの中身で判定できる流れ）
// ---------------------------------------------------------------------------

describe('features/goalsImport（TC-MAN から移した分）', () => {
  const AI_TWO_GOALS =
    '## G1: 目標A\n- なぜ: 理由A\n- 前進の目印: AI が書いた目印A\n\n## G2: 目標B\n- なぜ: 理由B\n- 前進の目印: AI が書いた目印B';

  // TC-GIM-06（REQ-F1-01, REQ-F1-02, REQ-F1-03, REQ-F1-04）
  it('TC-GIM-06: 目標2件の抽出で goals.draft.md だけができ（目標名・なぜあり、目印は空）、本人が直した下書きは確定できる。作り直すと前の下書きは日時付きで残り、goals.md があれば確定しない', async () => {
    const t = makeDeps({ now: at(TODAY, '10:00'), config: enabledConfig(), files: {}, copilot: () => ({ ok: true, text: AI_TWO_GOALS }) });
    // 1. 画像2枚で下書きを作る
    expect(await goalsImport.extractGoals(['/img/a.png', '/img/b.png'], t.deps)).toEqual({ ok: true });
    expect(t.fs.writtenPaths()).toEqual([norm(P.goalsDraftFile)]);
    expect(t.fs.get(P.goalsFile)).toBeNull(); // goals.md はできない
    const draft = t.fs.get(P.goalsDraftFile)!;
    const parsed = goalsMd.parseGoals(draft).goals;
    expect(parsed.map((g) => [g.id, g.name, g.why, g.mark, g.status])).toEqual([
      ['G1', '目標A', '理由A', '', 'active'],
      ['G2', '目標B', '理由B', '', 'active'],
    ]);
    expect(draft).not.toContain('AI が書いた目印'); // AI が返した目印は入らない

    // 2. 本人が「なぜ」を1行に直して保存（エディタでの編集の代わりにファイルを書き換える）
    const edited = draft.replace('- なぜ: 理由A', '- なぜ: 手戻りを減らしたいから');
    t.fs.put(P.goalsDraftFile, edited);
    // 3. 確定できる（goals.md がない・目標がある）。確定は main が下書きの名前を goals.md に変える（設計 5.4）
    expect(goalsImport.checkConfirmable({ goalsExists: await t.deps.fs.exists(P.goalsFile), draftText: edited })).toEqual({ ok: true });
    expect(goalsMd.parseGoals(edited).goals[0].why).toBe('手戻りを減らしたいから');

    // 4. 新しい下書きを作ると、直した下書きは日時付きの名前で残る（D-51）
    t.setCopilot(() => ({ ok: true, text: '## G1: 目標C\n- なぜ: 理由C' }));
    expect(await goalsImport.extractGoals(['/img/c.png'], t.deps)).toEqual({ ok: true });
    const backup = norm(join(dirname(P.goalsDraftFile), 'goals.draft.20261126-100000.md'));
    expect(t.fs.renames).toEqual([{ from: norm(P.goalsDraftFile), to: backup }]);
    expect(t.fs.get(backup)).toBe(edited);
    // goals.md がある状態では確定しない（goals.md は変わらない）
    t.fs.put(P.goalsFile, GOALS_MD);
    expect(goalsImport.checkConfirmable({ goalsExists: await t.deps.fs.exists(P.goalsFile), draftText: t.fs.get(P.goalsDraftFile) })).toEqual({
      ok: false,
      reason: 'exists',
    });
    expect(t.fs.get(P.goalsFile)).toBe(GOALS_MD);
    expect(t.fs.writtenPaths().filter((p) => p === norm(P.goalsFile))).toEqual([]);
  });
});
