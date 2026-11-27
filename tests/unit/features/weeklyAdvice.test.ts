/**
 * features/weeklyAdvice（β。テスト設計 2.2.8。TC-WAD-01〜08）
 * TC-WAD-07・08 は設計にない関数（targets/proposed.ts の loadWeeklyCandidates・saveWeeklyDecision）を使う（テスト設計 3.1）。
 */
import { expect, it } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { makeDeps } from '../../helpers/deps';
import { at, dailyPath, GOALS_MD, makeConfig, makeDoc, standardGoals, standardPaths } from '../../helpers/fixtures';
import { norm } from '../../helpers/memFs';
import { dailyMd, paths as pathsMod, prompts, readDefaultPrompt, weeklyAdvice } from '../../subjects';
import type { CopilotResult, DailyDoc } from '../../targets/types';

const P = standardPaths();
const G1 = (progress: string | null) => ({ id: 'G1', name: '設計レビューの質を上げる', progress, work: [{ key: 'PROJ-123', hours: 1.0 }] });
const G2 = (progress: string | null) => ({ id: 'G2', name: 'テスト自動化を広げる', progress, work: [{ key: 'PROJ-200', hours: 1.0 }] });

/** 11-21〜11-27 の7日分。recordDays 日だけ前進か今日分かったことがある */
function week(recordDays: number): DailyDoc[] {
  const dates = ['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'];
  return dates.map((d, i) =>
    i < recordDays
      ? makeDoc(d, i % 2 ? { goals: [G2(null)], learnings: [`${d} の分かったこと`] } : { goals: [G1(`${d} の前進`)] })
      : makeDoc(d, { goals: [G2(null)] }),
  );
}

const weeklyText = (weekId: string, adopted: { text: string; date?: string }[], skipped: string[] = []) =>
  [
    `# ${weekId}`,
    '## 採用',
    ...adopted.flatMap((a) => ['- 目標: G1', `  - 候補: ${a.text}`, '  - 根拠: 2026-11-24「前進」X', ...(a.date ? [`  - 採用した日: ${a.date}`] : [])]),
    '## 見送り',
    ...skipped.map((s) => `- 目標: G2 / 候補: ${s}`),
    '',
  ].join('\n');

describeBeta('features/weeklyAdvice（β）', () => {
  // TC-WAD-01（REQ-F9-01）
  it('TC-WAD-01: 前進か今日分かったことがある日を数える（3日未満なら導線を出さない）', () => {
    expect(weeklyAdvice.countRecordDays(week(2))).toBe(2); // (a)
    expect(weeklyAdvice.countRecordDays(week(3))).toBe(3); // (b)
  });

  // TC-WAD-02（REQ-F9-02, REQ-F9-04, REQ-F9-05）
  it('TC-WAD-02: 目標ごと2件・全体5件まで。根拠のない候補・記録のない目標の候補は捨て、入力にない日付・指示や評価の言い回しは不合格', () => {
    const dates = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'];
    const opts = { goalIds: ['G1', 'G2', 'G3', 'G4'], dates, recordGoalIds: ['G1', 'G2', 'G3'] };
    const cand = (g: string, n: number, basis = `2026-11-24「前進」根拠${n}`) =>
      [`### ${g}`, `- 候補: ${g} の行動${n}をすると、目印に近づく可能性がある`, ...(basis ? [`- 根拠: ${basis}`] : [])].join('\n');

    // (a) G1 に3件、G1〜G3 で合計6件
    const a = weeklyAdvice.validateWeeklyOutput([cand('G1', 1), cand('G1', 2), cand('G1', 3), cand('G2', 1), cand('G2', 2), cand('G3', 1)].join('\n'), opts);
    expect(a.ok).toBe(true);
    if (a.ok) {
      expect(a.candidates.filter((c) => c.goalId === 'G1')).toHaveLength(2);
      expect(a.candidates.length).toBeLessThanOrEqual(5);
    }
    const a2 = weeklyAdvice.validateWeeklyOutput([1, 2].flatMap((n) => ['G1', 'G2', 'G3'].map((g) => cand(g, n))).join('\n'), opts);
    expect(a2.ok && a2.candidates.length).toBe(5);

    // (b) 根拠の行がない候補は捨てる
    const b = weeklyAdvice.validateWeeklyOutput([cand('G1', 1, ''), cand('G2', 1)].join('\n'), opts);
    expect(b.ok && b.candidates.map((c) => c.goalId)).toEqual(['G2']);
    // (c) 記録のない G4 の候補は捨てる
    const c = weeklyAdvice.validateWeeklyOutput([cand('G4', 1), cand('G1', 1)].join('\n'), opts);
    expect(c.ok && c.candidates.map((x) => x.goalId)).toEqual(['G1']);
    // (d) 根拠の日付が入力にない
    expect(weeklyAdvice.validateWeeklyOutput(cand('G1', 1, '2026-11-02「前進」X'), opts).ok).toBe(false);
    // (e)「すべき」
    expect(weeklyAdvice.validateWeeklyOutput(cand('G1', 1).replace('をすると、', 'をすべきで、'), opts).ok).toBe(false);
    // (f)「あなたは〜が足りない」
    expect(weeklyAdvice.validateWeeklyOutput(`${cand('G1', 1)}\n- 候補: あなたはレビューが足りない\n- 根拠: 2026-11-24「前進」X`, opts).ok).toBe(false);
  });

  // TC-WAD-03（REQ-F9-13）
  it('TC-WAD-03: 入力は ID・名前・目印・メモと、前進・関連作業・今日分かったことだけ（仮案そのままの日の今日分かったことは除く）', () => {
    const docs = week(3);
    docs[1] = makeDoc('2026-11-22', {
      goals: [G2(null)],
      learnings: ['仮案そのままの日の分かったこと'],
      raw: { stuck: [{ text: '詰まりの原文A', origin: 'draftAsIs' }], highlights: [{ text: 'ハイライトの原文B', goalId: null }] },
    });
    docs[2] = makeDoc('2026-11-23', {
      goals: [G1('前進C')],
      learnings: ['分かったことD'],
      raw: { stuck: [{ text: '詰まりの原文E', origin: 'self' }], highlights: [{ text: 'ハイライトの原文F', goalId: 'G1' }] },
    });
    const text = weeklyAdvice.buildWeeklyInput({ goals: standardGoals(), docs });
    for (const s of ['G1', '設計レビューの質を上げる', 'レビュー指摘が採用され修正につながった', '週次メモ', '前進C', 'PROJ-123（1.0h）', '分かったことD']) {
      expect(text, s).toContain(s);
    }
    for (const s of ['手戻りを減らしたいから', '詰まりの原文A', '詰まりの原文E', 'ハイライトの原文B', 'ハイライトの原文F', '仮案そのままの日の分かったこと']) {
      expect(text, s).not.toContain(s);
    }
  });

  // TC-WAD-04（REQ-F9-10, REQ-F2-05）
  it('TC-WAD-04: 前週に採用した候補を、前週ファイル → 前々週ファイルの順、記載順で先頭1件だけ返す', () => {
    const today = '2026-12-02'; // W49
    const pick = (texts: { [w: string]: string }) => weeklyAdvice.pickWeeklyCandidateForMorning(today, texts);
    expect(pick({ '2026-W48': weeklyText('2026-W48', [{ text: 'X', date: '2026-11-27' }, { text: 'Y', date: '2026-11-26' }]) })).toEqual({ goalId: 'G1', text: 'X' }); // (a)
    expect(pick({ '2026-W48': weeklyText('2026-W48', [], ['S']), '2026-W47': weeklyText('2026-W47', [{ text: 'Z', date: '2026-11-23' }]) })).toEqual({ goalId: 'G1', text: 'Z' }); // (b)
    expect(pick({ '2026-W48': weeklyText('2026-W48', [{ text: 'X', date: '2026-11-20' }]) })).toBeNull(); // (c) 2週前の採用
    expect(pick({ '2026-W48': weeklyText('2026-W48', [{ text: 'X' }]) })).toBeNull(); // (d) 採用した日がない
    expect(pick({ '2026-W48': weeklyText('2026-W48', [], ['S1', 'S2']) })).toBeNull(); // (e) 見送りだけ
    expect(pick({})).toBeNull(); // (f) ファイルなし
  });

  // TC-WAD-05（REQ-F9-09, REQ-F9-10）
  it('TC-WAD-05: ファイルの週ではなく採用した日で判定する（日曜に開き月曜に採用した場合）', () => {
    const texts = { '2026-W48': weeklyText('2026-W48', [{ text: 'M', date: '2026-11-30' }]) };
    expect(weeklyAdvice.pickWeeklyCandidateForMorning('2026-12-02', texts)).toBeNull(); // (a) W49
    expect(weeklyAdvice.pickWeeklyCandidateForMorning('2026-12-09', texts)).toEqual({ goalId: 'G1', text: 'M' }); // (b) W50
    expect(weeklyAdvice.pickWeeklyCandidateForMorning('2026-12-16', texts)).toBeNull(); // (c) W51
  });

  // TC-WAD-06（REQ-F9-03, REQ-F9-06）
  it('TC-WAD-06: 同梱の weekly-advice テンプレートに、候補の形・目印が空のとき・目印で判定しないことの指定がある', () => {
    const out = prompts.composePrompt(readDefaultPrompt('_rules.md'), readDefaultPrompt('weekly-advice.md'), { input: 'X' });
    expect(out).toContain('〈タスク・行動〉をすると、〈前進の目印〉に近づく可能性がある');
    expect(out).toMatch(/前進の目印が空[\s\S]*作業の続き/);
    expect(out).toMatch(/目印[\s\S]*達成・未達を判定しない/);
  });

  // TC-WAD-07（REQ-F9-07, REQ-F9-08, REQ-F9-11）
  it('TC-WAD-07: 採否は weekly/2026-W48.md にだけ書き、daily md・goals.md・明日の一手を変えず、理由を求めない', async () => {
    const daily = dailyMd.serializeDaily(makeDoc('2026-11-27', { ifThens: ['もしA なら、B'], raw: { highlights: [{ text: 'H', goalId: null }] } }));
    const t = makeDeps({ now: at('2026-11-27', '17:40'), files: { [P.goalsFile]: GOALS_MD, [dailyPath('2026-11-27')]: daily } });
    expect(await weeklyAdvice.saveWeeklyDecision({ goalId: 'G1', text: '候補A', basis: '2026-11-24「前進」X', decision: 'adopt' }, t.deps)).toEqual({ ok: true });
    expect(await weeklyAdvice.saveWeeklyDecision({ goalId: 'G2', text: '候補B', basis: '2026-11-25「前進」Y', decision: 'skip' }, t.deps)).toEqual({ ok: true });
    expect(t.fs.writtenPaths()).toEqual([norm(pathsMod.weeklyFile(P, '2026-W48'))]);
    expect(t.fs.get(dailyPath('2026-11-27'))).toBe(daily);
    expect(t.fs.get(P.goalsFile)).toBe(GOALS_MD);
    expect(t.fs.get(pathsMod.weeklyFile(P, '2026-W48'))).not.toContain('理由');
  });

  // TC-WAD-08（REQ-F9-12）
  it('TC-WAD-08: 無効化・未承認・生成失敗のどれでも候補0件で導線を出さず、代わりの候補も作らない', async () => {
    const files: Record<string, string> = { [P.goalsFile]: GOALS_MD };
    for (const d of week(4)) files[dailyPath(d.date)] = dailyMd.serializeDaily(d);
    const ok: CopilotResult = { ok: true, text: '### G1\n- 候補: 観点表を使うと、目印に近づく可能性がある\n- 根拠: 2026-11-23「前進」X' };
    const cases = [
      { config: makeConfig(), out: ok, calls: 0 }, // (a) enabled false
      { config: makeConfig({ copilot: { enabled: true } }), out: ok, calls: 0 }, // (b) 未承認
      { config: makeConfig({ copilot: { enabled: true, betaApproved: { weeklyAdvice: true } } }), out: { ok: false, kind: 'timeout' } as CopilotResult, calls: 1 }, // (c)
    ];
    for (const c of cases) {
      const t = makeDeps({ now: at('2026-11-27', '17:40'), config: c.config, files, copilot: () => c.out });
      const r = await weeklyAdvice.loadWeeklyCandidates(t.deps);
      expect(r.candidates).toEqual([]);
      expect(r.showEntry).toBe(false);
      expect(t.copilotCalls).toHaveLength(c.calls);
    }
    // 承認済みで生成に成功した場合は導線が出る（上の3つとの対照）
    const t = makeDeps({
      now: at('2026-11-27', '17:40'),
      config: makeConfig({ copilot: { enabled: true, betaApproved: { weeklyAdvice: true } } }),
      files,
      copilot: () => ok,
    });
    expect((await weeklyAdvice.loadWeeklyCandidates(t.deps)).showEntry).toBe(true);
  });
});
