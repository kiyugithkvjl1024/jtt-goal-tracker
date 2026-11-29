/**
 * features/weeklyAdvice（β。テスト設計 2.2.8。TC-WAD-01〜10。09・10 は手動テストから移した分。10 は Codex 指摘 M-02 の対応）
 * TC-WAD-05・07・08 は設計 8.8 の loadWeeklyCandidates・saveWeeklyDecision（targets/proposed.ts）を使う。
 */
import { expect, it } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { makeDeps } from '../../helpers/deps';
import { at, dailyPath, GOALS_MD, makeConfig, makeDoc, standardGoals, standardPaths } from '../../helpers/fixtures';
import { norm } from '../../helpers/memFs';
import { dailyMd, dateUtil, paths as pathsMod, prompts, readDefaultPrompt, state, weeklyAdvice, weeklyMd } from '../../subjects';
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
    // (f)「あなたは〜が足りない」、「あなた」のない「〜が足りない」
    expect(weeklyAdvice.validateWeeklyOutput(`${cand('G1', 1)}\n- 候補: あなたはレビューが足りない\n- 根拠: 2026-11-24「前進」X`, opts).ok).toBe(false);
    expect(weeklyAdvice.validateWeeklyOutput(`${cand('G1', 1)}\n- 候補: レビューの量が足りない\n- 根拠: 2026-11-24「前進」X`, opts).ok).toBe(false);
    // (g) 事実の記述（％・「不足分」）は弾かない
    const fact = cand('G1', 1).replace('の行動1をすると', 'のカバレッジを 80% まで上げ、不足分のテストを足すと');
    expect(weeklyAdvice.validateWeeklyOutput(fact, opts).ok).toBe(true);
    // (h) records を渡すと、根拠の該当箇所がその日のその節の記録にない候補を捨てる（D-56）
    const records = { '2026-11-24': { progress: ['観点表を作った'], learnings: [] }, '2026-11-26': { progress: [], learnings: ['手順を先に書くと進めやすい'] } };
    const h = weeklyAdvice.validateWeeklyOutput(
      [
        cand('G1', 1, '2026-11-24「前進」観点表を作った／2026-11-26「今日分かったこと」手順を先に書く'),
        cand('G2', 1, '2026-11-24「前進」記録にない文'),
        cand('G3', 1, '2026-11-26「前進」手順を先に書く'), // 節が違う
      ].join('\n'),
      { ...opts, records },
    );
    expect(h.ok && h.candidates.map((x) => x.goalId)).toEqual(['G1']);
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
  it('TC-WAD-05: ファイルの週ではなく採用した日で判定する（日曜に開き月曜に採用した場合）。保存から翌週の朝の表示までつながる', async () => {
    const texts = { '2026-W48': weeklyText('2026-W48', [{ text: 'M', date: '2026-11-30' }]) };
    expect(weeklyAdvice.pickWeeklyCandidateForMorning('2026-12-02', texts)).toBeNull(); // (a) W49
    expect(weeklyAdvice.pickWeeklyCandidateForMorning('2026-12-09', texts)).toEqual({ goalId: 'G1', text: 'M' }); // (b) W50
    expect(weeklyAdvice.pickWeeklyCandidateForMorning('2026-12-16', texts)).toBeNull(); // (c) W51

    // (d) 2026-11-29（日、W48）に画面を開き、2026-11-30（月、W49）に「採用」を押す
    const opened = makeDeps({ now: at('2026-11-29', '20:00'), files: { [P.goalsFile]: GOALS_MD } });
    const { weekId } = await weeklyAdvice.loadWeeklyCandidates(opened.deps);
    expect(weekId).toBe('2026-W48');
    const t = makeDeps({ now: at('2026-11-30', '08:50'), files: { [P.goalsFile]: GOALS_MD } });
    await weeklyAdvice.saveWeeklyDecision({ weekId, goalId: 'G1', text: 'M2', basis: '2026-11-24「前進」X', decision: 'adopt' }, t.deps);
    const saved = t.fs.get(pathsMod.weeklyFile(P, '2026-W48'))!; // 開いた週のファイル
    expect(saved).toContain('- 採用した日: 2026-11-30'); // 押した日
    expect(t.fs.get(pathsMod.weeklyFile(P, '2026-W49'))).toBeNull();
    expect(weeklyAdvice.pickWeeklyCandidateForMorning('2026-12-09', { '2026-W48': saved })).toEqual({ goalId: 'G1', text: 'M2' }); // 採用日の翌週の朝
    expect(weeklyAdvice.pickWeeklyCandidateForMorning('2026-12-02', { '2026-W48': saved })).toBeNull();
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
    const weekId = '2026-W48'; // weekly:load が返す、開いた週
    expect(await weeklyAdvice.saveWeeklyDecision({ weekId, goalId: 'G1', text: '候補A', basis: '2026-11-24「前進」X', decision: 'adopt' }, t.deps)).toEqual({ ok: true });
    expect(await weeklyAdvice.saveWeeklyDecision({ weekId, goalId: 'G2', text: '候補B', basis: '2026-11-25「前進」Y', decision: 'skip' }, t.deps)).toEqual({ ok: true });
    expect(t.fs.writtenPaths()).toEqual([norm(pathsMod.weeklyFile(P, '2026-W48'))]);
    expect(t.fs.get(dailyPath('2026-11-27'))).toBe(daily);
    expect(t.fs.get(P.goalsFile)).toBe(GOALS_MD);
    expect(t.fs.get(pathsMod.weeklyFile(P, '2026-W48'))).not.toContain('理由');
  });

  // TC-WAD-08（REQ-F9-12）
  it('TC-WAD-08: 無効化・未承認・生成失敗のどれでも候補0件で導線を出さず、代わりの候補も作らない', async () => {
    const files: Record<string, string> = { [P.goalsFile]: GOALS_MD };
    for (const d of week(4)) files[dailyPath(d.date)] = dailyMd.serializeDaily(d);
    // 根拠の該当箇所は、11-23 の daily md の「前進」の文（根拠の確認に通るもの）
    const ok: CopilotResult = { ok: true, text: '### G1\n- 候補: 観点表を使うと、目印に近づく可能性がある\n- 根拠: 2026-11-23「前進」2026-11-23 の前進' };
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

// ---------------------------------------------------------------------------
// 手動テストから移した分（manual-reduction-log.md。TC-MAN-30 の、画面に渡すデータと weekly md で判定できる部分）
// ---------------------------------------------------------------------------

describeBeta('features/weeklyAdvice（β・TC-MAN から移した分）', () => {
  const G3_MD = '\n## G3: 手順書を整える\n- なぜ: 引き継ぎを楽にしたいから\n- 前進の目印:\n- 状態: active\n- 関連: PROJ-300\n- メモ:\n';
  const G3 = (progress: string) => ({ id: 'G3', name: '手順書を整える', progress, work: [{ key: 'PROJ-300', hours: 1.0 }] });

  // TC-WAD-09（REQ-F9-02, REQ-F9-05, REQ-F9-07）
  it('TC-WAD-09: 画面に渡す候補は根拠の日付と該当箇所つきで、記録のない G2 は候補なしの一覧に入る。採用1件・見送り1件だけが weekly md に書かれ、選ばなかった候補と理由の欄はない', async () => {
    const files: Record<string, string> = { [P.goalsFile]: GOALS_MD + G3_MD };
    for (const d of ['2026-11-23', '2026-11-24', '2026-11-25']) {
      files[dailyPath(d)] = dailyMd.serializeDaily(makeDoc(d, { goals: [G1(`${d} の前進`), G3(`${d} の手順書の前進`)] }));
    }
    const out: CopilotResult = {
      ok: true,
      text: [
        '### G1',
        '- 候補: 観点表を使うと、レビュー指摘が採用され修正につながった に近づく可能性がある',
        '- 根拠: 2026-11-23「前進」2026-11-23 の前進',
        '- 候補: 指摘を分類してから直すと、レビュー指摘が採用され修正につながった に近づく可能性がある',
        '- 根拠: 2026-11-24「前進」2026-11-24 の前進',
        '### G2',
        '- 候補: テストを1本足すと、作業が続く可能性がある',
        '- 根拠: 2026-11-25「前進」2026-11-25 の前進',
        '### G3',
        '- 候補: 手順書の目次を先に作ると、作業が続く可能性がある',
        '- 根拠: 2026-11-25「前進」2026-11-25 の手順書の前進',
      ].join('\n'),
    };
    const t = makeDeps({
      now: at('2026-11-27', '17:40'),
      config: makeConfig({ copilot: { enabled: true, betaApproved: { weeklyAdvice: true } } }),
      files,
      copilot: () => out,
    });
    const r = await weeklyAdvice.loadWeeklyCandidates(t.deps);
    expect(r.weekId).toBe('2026-W48');
    expect(r.candidates.map((c) => c.goalId)).toEqual(['G1', 'G1', 'G3']); // 記録がない G2 の候補は出さない
    for (const c of r.candidates) expect(c.basis, c.text).toMatch(/^\d{4}-\d{2}-\d{2}「(前進|今日分かったこと)」.+/); // 根拠の日付と該当箇所
    expect(r.noRecordGoals).toEqual(['G2']); // 画面は「G2 テスト自動化を広げる はしばらく記録がありません」を出す
    expect(r.showEntry).toBe(true);

    // 1件を採用、1件を見送り、G3 の候補は選ばずに閉じる
    const [adopt, skip] = r.candidates;
    t.deps.clock.now = () => at('2026-11-27', '17:45');
    expect(await weeklyAdvice.saveWeeklyDecision({ weekId: r.weekId, ...adopt, decision: 'adopt' }, t.deps)).toEqual({ ok: true });
    expect(await weeklyAdvice.saveWeeklyDecision({ weekId: r.weekId, ...skip, decision: 'skip' }, t.deps)).toEqual({ ok: true });
    const file = pathsMod.weeklyFile(P, '2026-W48');
    expect(t.fs.writtenPaths()).toEqual([norm(file)]);
    const text = t.fs.get(file)!;
    const parsed = weeklyMd.parseWeekly(text);
    expect(parsed.adopted.map((a) => [a.goalId, a.text, a.adoptedDate])).toEqual([['G1', adopt.text, '2026-11-27']]);
    expect(parsed.skipped.map((s) => [s.goalId, s.text])).toEqual([['G1', skip.text]]);
    expect(text).not.toContain(r.candidates[2].text); // 選ばなかった候補は書かない
    expect(text).not.toContain('理由');
  });
});

// ---------------------------------------------------------------------------
// 手動テストから移した分（Codex 指摘 M-02。TC-MAN-29 の、時計と状態を固定して判定できる部分）
// 記録日数は当日を含む7日で数え（設計 4.9.2）、週1回は state.json の weeklyEntryShownDate と当日の ISO 週で比べる（設計 2.6・D-56）。
// どちらも loadWeeklyCandidates の showEntry（設計 8.8「曜日以外の導線の条件」）を、時計と state.json・daily md を固定して確かめる。
// main が曜日を比べて導線を出すこと、導線を出したら state を書くこと、同じ週に裏の生成を起こさないことは TC-AGT-29 で確かめる。
// ---------------------------------------------------------------------------

describeBeta('features/weeklyAdvice・core/state（β・TC-MAN から移した分）', () => {
  const FRI = '2026-11-27'; // W48 の金曜（既定の曜日）
  const approved = makeConfig({ copilot: { enabled: true, betaApproved: { weeklyAdvice: true } } });
  const recordDoc = (d: string) => dailyMd.serializeDaily(makeDoc(d, { goals: [G1(`${d} の前進`)] }));
  const workOnlyDoc = (d: string) => dailyMd.serializeDaily(makeDoc(d, { goals: [G1(null)] }));
  const out: CopilotResult = { ok: true, text: '### G1\n- 候補: 観点表を使うと、目印に近づく可能性がある\n- 根拠: 2026-11-25「前進」2026-11-25 の前進' };

  /** 根拠の日付を当日にした候補（当日を変えても、根拠が入力の7日と記録にある＝ほかの条件は満たす） */
  const outOn = (today: string): CopilotResult => ({ ok: true, text: `### G1\n- 候補: 観点表を使うと、目印に近づく可能性がある\n- 根拠: ${today}「前進」${today} の前進` });

  async function entryOn(files: Record<string, string>, today = FRI, copilotOut: CopilotResult = out) {
    const t = makeDeps({ now: at(today, '17:40'), config: approved, files: { [P.goalsFile]: GOALS_MD, ...files }, copilot: () => copilotOut });
    const r = await weeklyAdvice.loadWeeklyCandidates(t.deps);
    return { showEntry: r.showEntry, calls: t.copilotCalls.length };
  }
  /** today の前日・前々日・当日に前進がある（3日）daily md と、weeklyEntryShownDate を書いた state.json */
  const threeDaysWithState = (today: string, shown: string | null) => {
    const files: Record<string, string> = {};
    for (const d of [dateUtil.addDays(today, -2), dateUtil.addDays(today, -1), today]) files[dailyPath(d)] = recordDoc(d);
    files[P.stateFile] = state.serializeState({ morningNotifiedDate: today, eveningAutoShownDate: null, ...(shown ? { weeklyEntryShownDate: shown } : {}) });
    return files;
  };

  // TC-WAD-10（REQ-F9-01）
  it('TC-WAD-10: 記録日数は当日を含む7日で数え、2日と3日を分ける。週1回は weeklyEntryShownDate と当日の ISO 週で比べ、同じ週の別の日は出さず翌週は出す', async () => {
    // (a) 当日を含めて2日（前日までの記録1日＋当日の前進）：導線を出さず、候補の生成もしない
    expect(await entryOn({ [dailyPath('2026-11-25')]: recordDoc('2026-11-25'), [dailyPath(FRI)]: recordDoc(FRI) })).toEqual({ showEntry: false, calls: 0 });
    // (b) 前日までの記録2日＋当日は関連作業だけ（記録のない当日は数えない）：2日
    expect(
      await entryOn({ [dailyPath('2026-11-24')]: recordDoc('2026-11-24'), [dailyPath('2026-11-25')]: recordDoc('2026-11-25'), [dailyPath(FRI)]: workOnlyDoc(FRI) }),
    ).toEqual({ showEntry: false, calls: 0 });
    // (c) 前日までの記録2日＋当日の前進：3日（当日の生成で前進が入ると条件を満たす）
    expect(
      await entryOn({ [dailyPath('2026-11-24')]: recordDoc('2026-11-24'), [dailyPath('2026-11-25')]: recordDoc('2026-11-25'), [dailyPath(FRI)]: recordDoc(FRI) }),
    ).toEqual({ showEntry: true, calls: 1 });
    // (d) 8日前（11-20）の記録は数えない：7日の中は2日
    expect(
      await entryOn({ [dailyPath('2026-11-20')]: recordDoc('2026-11-20'), [dailyPath('2026-11-25')]: recordDoc('2026-11-25'), [dailyPath(FRI)]: recordDoc(FRI) }),
    ).toEqual({ showEntry: false, calls: 0 });

    // (e) state.json：β の weeklyEntryShownDate は書いて読み直しても残る。α の状態（キーなし）を書いてもキーを足さない
    const saved = state.serializeState({ morningNotifiedDate: FRI, eveningAutoShownDate: FRI, weeklyEntryShownDate: FRI });
    const shown = state.parseState(saved).weeklyEntryShownDate;
    expect(shown).toBe(FRI);
    expect(Object.keys(JSON.parse(state.serializeState({ morningNotifiedDate: FRI, eveningAutoShownDate: null })))).not.toContain('weeklyEntryShownDate');

    // (f) 週1回：loadWeeklyCandidates の showEntry（設計 8.8「曜日以外の導線の条件」）が、state.json の
    // weeklyEntryShownDate と当日の ISO 週で決まる（設計 4.9.2・D-56）。記録は3日あり、ほかの条件はすべて満たす。
    // 日付の一致で重複を防ぐ実装では、同じ週の別の日（月曜に出して金曜に記録）を見分けられず (f-1) で落ちる
    const show = async (today: string, shownDate: string | null) => (await entryOn(threeDaysWithState(today, shownDate), today, outOn(today))).showEntry;
    expect(await show(FRI, null)).toBe(true); // 対照：まだ出していない
    expect(await show(FRI, '2026-11-23')).toBe(false); // (f-1) 同じ週の月曜に出した（週の途中で設定曜日を変えた）
    expect(await show(FRI, FRI)).toBe(false); // (f-2) 同じ日の開き直し
    expect(await show('2026-11-30', FRI)).toBe(true); // (f-3) 翌週の月曜
    expect(await show('2026-12-04', FRI)).toBe(true); // (f-4) 翌週の同じ曜日
    expect(await show(FRI, '2026-11-22')).toBe(true); // (f-5) 前週の日曜（5日前でも別の週）
    // (f-6) 年をまたぐ週：2026-12-28（月）と 2027-01-03（日）は同じ 2026-W53。2027-01-04 は翌週
    expect(dateUtil.isoWeekId('2027-01-03')).toBe('2026-W53');
    expect(await show('2027-01-03', '2026-12-28')).toBe(false);
    expect(await show('2027-01-04', '2026-12-28')).toBe(true);
    // (e) で書いた state を読み直した値でも同じ（同じ週の別の日は出さない）
    expect(await show('2026-11-29', shown!)).toBe(false);
  });
});
