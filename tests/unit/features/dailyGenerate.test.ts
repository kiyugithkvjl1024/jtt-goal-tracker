/**
 * features/dailyGenerate（テスト設計 2.2.7。TC-DGN-01〜21。16〜21 は手動テストから移した分）
 *
 * 設計の改訂（テスト設計 3章 #2〜#4 は解消済み）に合わせて確かめるもの：
 * - TC-DGN-10：D-11（Copilot を呼ばなかった日は generated: true にしない）
 * - TC-DGN-14：D-16・2.4.4（夕の2回目は本人の編集を残し、このセッションの分だけを足す）
 * - TC-DGN-15：E15（保存に失敗しても dataDir の外に書かない。朝の保存も commitMorning を通す）
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferredCopilot, makeDeps, useRealRunner, type TestDeps } from '../../helpers/deps';
import { createFakeSharedModule } from '../../helpers/fakeJira';
import { at, DATA_DIR, dailyPath, enabledConfig, fixture, GOALS_MD, makeConfig, makeDoc, standardGoals, standardPaths, standardWorklogs, TODAY } from '../../helpers/fixtures';
import { norm } from '../../helpers/memFs';
import { dailyGenerate, dailyMd, evening, goalsImport, jiraService, morning, paths as pathsMod } from '../../subjects';
import type { CopilotResult, DailyDoc, EveningAnswers, JiraIssue, JiraWorklogEntry, Stuck } from '../../targets/types';

const P = standardPaths();
const FILE = dailyPath(TODAY);
const OK_OUTPUT = fixture('copilot/daily-output-ok.md');
const HL = { text: 'PROJ-123 〇〇の実装', goalId: null };
const STUCK_SELF: Stuck = { text: 'PROJ-123 は見積もり 2.0h に対し 3.0h かかった', origin: 'self' };
const IF_THEN = { situation: '朝、最初に計測を始めたとき', action: 'PROJ-123 のテストを書く' };

function rawOf(patch: Partial<DailyDoc['raw']>): DailyDoc['raw'] {
  return { highlights: [], stuck: [], worklog: standardWorklogs().map((w) => ({ key: w.key, hours: w.hours })), ...patch };
}

function eveningDeps(opts: { enabled: boolean; copilot?: (req: unknown) => CopilotResult | Promise<CopilotResult>; files?: Record<string, string> }): TestDeps {
  return makeDeps({
    now: at(TODAY, '17:30'),
    config: opts.enabled ? enabledConfig() : makeConfig(),
    files: { [P.goalsFile]: GOALS_MD, ...(opts.files ?? {}) },
    copilot: opts.copilot,
  });
}

/** 夕の一連（submitEvening → needsAi なら generateDaily。設計 5.2.5 のとおり sessionStuck をそのまま渡す） */
async function runEvening(t: TestDeps, answers: EveningAnswers, worklogs = standardWorklogs()) {
  const submitted = await dailyGenerate.submitEvening(answers, worklogs, t.deps);
  const generated = submitted.needsAi
    ? await dailyGenerate.generateDaily(TODAY, worklogs, t.deps, submitted.sessionStuck)
    : null;
  return { submitted, generated };
}

const fileDoc = (t: TestDeps) => dailyMd.parseDaily(t.fs.get(FILE) ?? '', TODAY);
const section = (text: string, heading: string) => {
  const i = text.indexOf(`## ${heading}\n`);
  if (i < 0) return null;
  const rest = text.slice(i);
  const j = rest.indexOf('\n## ', 3);
  return j < 0 ? rest : rest.slice(0, j);
};

let tmpRoot = '';
beforeEach(async () => {
  tmpRoot = await mkdtemp(join(tmpdir(), 'gt-dgn-'));
});
afterEach(async () => {
  await rm(tmpRoot, { recursive: true, force: true });
});

describe('features/dailyGenerate：入力・検証・組み立て', () => {
  // TC-DGN-01（REQ-F5-10, REQ-F5-11, REQ-F5-12, REQ-F7-04, REQ-6.1-04）
  it('TC-DGN-01: 入力は前進を書く目標の ID・名前・目印、紐付く worklog、ハイライト、詰まりの原文だけ', () => {
    const worklogs = standardWorklogs().map((w) => ({ ...w, author: 'someone-else', otherHours: 9.5 }));
    const input = dailyGenerate.buildDailyInput({ raw: rawOf({ highlights: [HL], stuck: [STUCK_SELF] }), goals: standardGoals(), worklogs });
    expect(input).not.toBeNull();
    const text = input!.inputText;
    for (const s of ['G1', '設計レビューの質を上げる', 'レビュー指摘が採用され修正につながった', 'PROJ-123', '〇〇の実装', 'PROJ-123 〇〇の実装', STUCK_SELF.text, '2.0h', '3.0h']) {
      expect(text, s).toContain(s);
    }
    expect(text).toMatch(/PROJ-123 〇〇の実装（\d+\.\dh）/);
    for (const s of ['手戻りを減らしたいから', '見積もり:', 'someone-else', '9.5', '2026-11-25', '明日の一手', 'もし']) {
      expect(text, s).not.toContain(s);
    }
    // (b) 出所が「仮案そのまま」の回答文も、文中の見積もり・実績の数値ごと回答として渡る（要件 F4 の入力・F5・6.1。設計 D-27）
    const ASIS = 'PROJ-130 に当日 2.5h の作業時間を記録（見積もり 1.5h）';
    const text2 = dailyGenerate.buildDailyInput({
      raw: rawOf({ highlights: [HL], stuck: [{ text: ASIS, origin: 'draftAsIs' }] }),
      goals: standardGoals(),
      worklogs,
    })!.inputText;
    expect(text2).toContain(ASIS);
    // 渡さないのは別データとしての見積もり・実績の一覧（`見積もり:` の行など）だけ
    expect(text2).not.toContain('見積もり:');
  });

  // TC-DGN-02（REQ-F4-19）
  it('TC-DGN-02: ハイライトがない日は、前進を書く目標がない', () => {
    const input = dailyGenerate.buildDailyInput({ raw: rawOf({ stuck: [STUCK_SELF] }), goals: standardGoals(), worklogs: standardWorklogs() });
    expect(input!.targetGoalIds).toEqual([]);
    expect(input!.inputText).not.toMatch(/^### G/m);
  });

  // TC-DGN-03（REQ-F4-19, REQ-3.1-P1, REQ-5.3-06）
  it('TC-DGN-03: 「前進」はハイライトが紐付く目標にだけ書き、worklog だけの目標には書かない', () => {
    const raw = rawOf({ highlights: [HL] });
    const doc = makeDoc(TODAY, { raw });
    doc.results = evening.buildResults(raw, standardGoals(), standardWorklogs());
    const out = dailyGenerate.composeDaily(doc, { progressByGoal: { G1: 'P' }, learnings: [] });
    expect(out.results.goals.find((g) => g.id === 'G1')?.progress).toBe('P');
    expect(out.results.goals.find((g) => g.id === 'G2')?.progress).toBeNull();
    const g2 = section(dailyMd.serializeDaily(out), '実績（目標別）')!.split('### G2')[1].split('###')[0];
    expect(g2).toContain('- 関連作業:');
    expect(g2).not.toContain('- 前進:');
  });

  // TC-DGN-04（REQ-F4-17, REQ-F4-18）
  // 設計 D-27（再確認 R-15 で改訂）：「仮案そのまま」も回答として日次生成に渡す（文中の数値も含む）。言い換えの対象にはしない
  it('TC-DGN-04: 「仮案そのまま」の詰まりは言い換えない回答として渡し、原文のまま今日分かったことに入れる', async () => {
    const S = 'PROJ-123 に当日 3.0h の作業時間を記録（見積もり 2.0h）';
    const raw = rawOf({ highlights: [HL], stuck: [{ text: S, origin: 'draftAsIs' }] });
    const input = dailyGenerate.buildDailyInput({ raw, goals: standardGoals(), worklogs: standardWorklogs() });
    expect(input!.inputText).toContain(`## 詰まりの回答（仮案をそのまま使用。言い換えない）\n- ${S}`);
    expect(input!.inputText).toContain('## 詰まりの回答\n- なし'); // 言い換えさせる詰まりはない
    expect(input!.aiStuck).toEqual([]);
    // 「仮案そのまま」だけで前進を書く目標もない日は Copilot を呼ばない（4.5.1）
    expect(dailyGenerate.buildDailyInput({ raw: rawOf({ stuck: [{ text: S, origin: 'draftAsIs' }] }), goals: standardGoals(), worklogs: standardWorklogs() })).toBeNull();
    const doc = makeDoc(TODAY, { raw });
    doc.results = evening.buildResults(raw, standardGoals(), standardWorklogs());
    expect(dailyGenerate.composeDaily(doc, { progressByGoal: { G1: 'P' }, learnings: [] }).learnings).toEqual([S]);

    // (b) 2行の仮案：1行ずつ今日分かったことに写し、保存して読み直しても生データの2行の原文と出所が残る（D-55）
    const S2 = `${S}\nPROJ-130 に当日 2.5h の作業時間を記録（見積もり なし）`;
    const raw2 = rawOf({ highlights: [HL], stuck: [{ text: S2, origin: 'draftAsIs' }] });
    const doc2 = makeDoc(TODAY, { raw: raw2 });
    doc2.results = evening.buildResults(raw2, standardGoals(), standardWorklogs());
    const composed = dailyGenerate.composeDaily(doc2, null);
    expect(composed.learnings).toEqual([S, 'PROJ-130 に当日 2.5h の作業時間を記録（見積もり なし）']);
    const reread = dailyMd.parseDaily(dailyMd.serializeDaily(composed), TODAY);
    expect(reread.raw.stuck).toEqual([{ text: S2, origin: 'draftAsIs' }]);
    expect(reread.learnings).toEqual(composed.learnings);

    // (c) 通常の夕の記録：原文は 5.2.5 手順3で一度だけ写し、生成の合格後に足し直さない（設計 4.5.5、再確認2周目 R-03）
    const t = eveningDeps({ enabled: true, copilot: () => ({ ok: true, text: '### G1\n- 前進: P' }) });
    const r = await runEvening(t, { highlights: [HL], stuck: { text: S, origin: 'draftAsIs' }, ifThen: null, shownDraftKeys: [] });
    expect(r.submitted.needsAi).toBe(true);
    expect(r.generated?.generated).toBe(true);
    expect(fileDoc(t).learnings).toEqual([S]);
  });

  // TC-DGN-05（REQ-F4-17）
  it('TC-DGN-05: 「本人」「仮案を修正」の詰まりは AI が言い換えた文を今日分かったことに入れる', () => {
    for (const origin of ['self', 'draftEdited'] as const) {
      const raw = rawOf({ highlights: [HL], stuck: [{ text: 'PROJ-123 の環境差分を確認した', origin }] });
      const input = dailyGenerate.buildDailyInput({ raw, goals: standardGoals(), worklogs: standardWorklogs() })!;
      expect(input.aiStuck).toEqual([{ text: 'PROJ-123 の環境差分を確認した', origin }]);
      const v = dailyGenerate.validateDailyOutput('### G1\n- 前進: P\n## 今日分かったこと\n- L', {
        targetGoalIds: input.targetGoalIds,
        aiStuckCount: input.aiStuck.length,
        allowedKeys: input.allowedKeys,
      });
      expect(v.ok).toBe(true);
      if (!v.ok) continue;
      const doc = makeDoc(TODAY, { raw });
      doc.results = evening.buildResults(raw, standardGoals(), standardWorklogs());
      expect(dailyGenerate.composeDaily(doc, v).learnings).toEqual(['L']);
    }
  });

  // TC-DGN-06（REQ-F4-17, REQ-5.3-08）
  it('TC-DGN-06: 詰まりがない日は「今日分かったこと」の節を書かない', () => {
    const raw = rawOf({ highlights: [HL] });
    const input = dailyGenerate.buildDailyInput({ raw, goals: standardGoals(), worklogs: standardWorklogs() })!;
    const v = dailyGenerate.validateDailyOutput(fixture('copilot/daily-output-progress-only.md'), {
      targetGoalIds: input.targetGoalIds,
      aiStuckCount: 0,
      allowedKeys: input.allowedKeys,
    });
    expect(v.ok).toBe(true);
    const doc = makeDoc(TODAY, { raw });
    doc.results = evening.buildResults(raw, standardGoals(), standardWorklogs());
    const text = dailyMd.serializeDaily(dailyGenerate.composeDaily(doc, v.ok ? v : null));
    expect(text).not.toContain('## 今日分かったこと');
  });

  // TC-DGN-07（REQ-3.3-01, REQ-3.3-04, REQ-3.1-P4）
  it('TC-DGN-07: 入力にないキー・目標、前進の抜け、「あなた」・否定語を含む出力は不合格', () => {
    const opts = { targetGoalIds: ['G1'], allowedKeys: ['PROJ-123'], aiStuckCount: 1 };
    const ok = '### G1\n- 前進: PROJ-123 の実装が進んだ\n## 今日分かったこと\n- PROJ-123 は確認手順を先に用意すると進めやすいと分かった';
    expect(dailyGenerate.validateDailyOutput(ok, opts).ok).toBe(true); // (a)
    expect(dailyGenerate.validateDailyOutput(ok.replace('進んだ', '進み、PROJ-999 も進んだ'), opts).ok).toBe(false); // (b)
    expect(dailyGenerate.validateDailyOutput(`${ok}\n### G3\n- 前進: X`, opts).ok).toBe(false); // (c)
    expect(dailyGenerate.validateDailyOutput('## 今日分かったこと\n- PROJ-123 は確認手順が要ると分かった', opts).ok).toBe(false); // (d)
    expect(dailyGenerate.validateDailyOutput(ok.replace('PROJ-123 の実装が進んだ', 'あなたは PROJ-123 を進めた'), opts).ok).toBe(false); // (e)
    expect(dailyGenerate.validateDailyOutput(ok.replace('進んだ', '遅れを取り戻した'), opts).ok).toBe(false); // (f)
  });
});

describe('features/dailyGenerate：保存と生成', () => {
  // TC-DGN-08（REQ-F4-17, REQ-5.3-02）
  it('TC-DGN-08: 生成に成功すると generated: true で、前進の行がある', async () => {
    const t = eveningDeps({ enabled: true, copilot: () => ({ ok: true, text: OK_OUTPUT }) });
    const { submitted, generated } = await runEvening(t, { highlights: [HL], stuck: null, ifThen: null, shownDraftKeys: [] });
    expect(submitted.needsAi).toBe(true);
    expect(generated!.generated).toBe(true);
    expect(generated!.markdown).toContain('- 前進:');
    const text = t.fs.get(FILE)!;
    expect(text).toMatch(/^generated: true$/m);
    expect(text).toContain('- 前進: PROJ-123 の実装が進み、レビュー観点の一覧ができた');
  });

  // TC-DGN-09（REQ-F4-21, REQ-6.2-01, REQ-5.3-13）
  it('TC-DGN-09: timeout・exit・empty・検証不合格のどれでも、テンプレートと生データが残り、再生成を出せる', async () => {
    const outcomes: CopilotResult[] = [
      { ok: false, kind: 'timeout' }, // (a)
      { ok: false, kind: 'exit' }, // (b)
      { ok: false, kind: 'empty' }, // (c)
      { ok: true, text: '### G1\n- 前進: あなたは PROJ-123 を進めた\n## 今日分かったこと\n- L' }, // (d)
    ];
    for (const out of outcomes) {
      const t = eveningDeps({ enabled: true, copilot: () => out });
      const { generated } = await runEvening(t, { highlights: [HL], stuck: STUCK_SELF, ifThen: IF_THEN, shownDraftKeys: [] });
      expect(generated!.generated).toBe(false);
      const text = t.fs.get(FILE)!;
      expect(text).toMatch(/^generated: false$/m);
      expect(text).toContain('- ハイライト: PROJ-123 〇〇の実装');
      expect(text).toContain(`- 詰まり: ${STUCK_SELF.text} （出所: 本人）`);
      expect(text).toContain('- worklog: PROJ-123 3.0h / PROJ-200 1.0h / PROJ-456 0.5h');
      expect(text).toContain('- もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く');
      expect(text).not.toContain('- 前進:');
      expect(dailyGenerate.shouldShowRetry({ doc: fileDoc(t), goals: standardGoals(), config: t.deps.getConfig() })).toBe(true);
    }
  });

  // TC-DGN-10（REQ-6.2-02, REQ-5.4-02, REQ-5.3-02）
  // 要件 5.3「Copilot 生成に成功したか」（設計 D-11）。(c) は有効でも Copilot を呼ばない日
  it('TC-DGN-10: 無効化中は子プロセスを起動せず、AI に書かせる内容の有無にかかわらず generated: false。エラー表示はしない', async () => {
    const answers: EveningAnswers[] = [
      { highlights: [HL], stuck: null, ifThen: null, shownDraftKeys: [] }, // (a)
      { highlights: [], stuck: null, ifThen: IF_THEN, shownDraftKeys: [] }, // (b)
    ];
    for (const a of answers) {
      const t = eveningDeps({ enabled: false });
      const spawn = useRealRunner(t, { kind: 'exit', code: 0, stdout: OK_OUTPUT }, tmpRoot);
      await runEvening(t, a);
      await dailyGenerate.generateDaily(TODAY, standardWorklogs(), t.deps); // 呼ばれても起動しない
      expect(spawn.calls).toHaveLength(0);
      const text = t.fs.get(FILE)!;
      expect(text).toMatch(/^generated: false$/m);
      expect(text).toContain('- worklog: PROJ-123 3.0h');
      expect(dailyGenerate.shouldShowRetry({ doc: fileDoc(t), goals: standardGoals(), config: t.deps.getConfig() })).toBe(false);
    }
    // (c) 有効でも、AI に書かせる内容がない日は Copilot を呼ばず、generated: true にしない。再生成も出さない
    const c = eveningDeps({ enabled: true, copilot: () => ({ ok: true, text: OK_OUTPUT }) });
    const r = await runEvening(c, { highlights: [], stuck: null, ifThen: IF_THEN, shownDraftKeys: [] });
    expect(r.submitted.needsAi).toBe(false);
    expect(c.copilotCalls).toHaveLength(0);
    expect(c.fs.get(FILE)!).toMatch(/^generated: false$/m);
    expect(dailyGenerate.shouldShowRetry({ doc: fileDoc(c), goals: standardGoals(), config: c.deps.getConfig() })).toBe(false);
  });

  // TC-DGN-11（REQ-F4-21, REQ-5.3-13）
  it('TC-DGN-11: 再生成はファイルの生データを入力にして generated: true にし、生データと明日の一手は変えない', async () => {
    const t = eveningDeps({ enabled: true, copilot: () => ({ ok: false, kind: 'timeout' }) });
    await runEvening(t, { highlights: [HL], stuck: STUCK_SELF, ifThen: IF_THEN, shownDraftKeys: [] });
    const before = t.fs.get(FILE)!;
    t.setCopilot(() => ({ ok: true, text: OK_OUTPUT }));
    const r = await dailyGenerate.generateDaily(TODAY, null, t.deps); // Jira 不通
    expect(r.generated).toBe(true);
    const after = t.fs.get(FILE)!;
    expect(after).toMatch(/^generated: true$/m);
    expect(section(after, '生データ')).toBe(section(before, '生データ'));
    expect(section(after, '明日の一手')).toBe(section(before, '明日の一手'));
    expect(t.copilotCalls.at(-1)!.input).toContain('ハイライト: PROJ-123 〇〇の実装');
  });

  // TC-DGN-12（REQ-F4-21, REQ-6.3-04）
  it('TC-DGN-12: 生成を待たずにテンプレートを保存する（Copilot を呼ぶ時点で daily md が書かれている）', async () => {
    const t = eveningDeps({ enabled: true });
    const d = deferredCopilot();
    let writesAtCall = -1;
    t.setCopilot((req) => {
      writesAtCall = t.fs.writes.filter((w) => w.ok && w.path === norm(FILE)).length;
      return d.stub(req);
    });
    const submitted = await dailyGenerate.submitEvening({ highlights: [HL], stuck: null, ifThen: IF_THEN, shownDraftKeys: [] }, standardWorklogs(), t.deps);
    expect(submitted.savedTo).not.toBeNull();
    const pending = dailyGenerate.generateDaily(TODAY, standardWorklogs(), t.deps);
    for (let i = 0; i < 50 && !d.called(); i++) await new Promise((r) => setImmediate(r));
    expect(writesAtCall).toBe(1);
    // 生成の途中で止めても（ここでは未解決のまま）、ファイルは残っている
    expect(t.fs.get(FILE)).toContain('## 生データ');
    d.resolve({ ok: false, kind: 'exit' });
    await pending;
    expect(t.fs.get(FILE)).toContain('## 生データ');
  });

  // TC-DGN-13（REQ-F7-02, REQ-F1-06, REQ-3.1-P6, REQ-7-08）
  it('TC-DGN-13: 夕の一連の処理で goals.md・下書きに書かず、Jira は読み取りのメソッドだけを呼ぶ', async () => {
    const fake = createFakeSharedModule({
      search: () =>
        [
          { key: 'PROJ-123', fields: { summary: '〇〇の実装', timeoriginalestimate: 7200 } },
          { key: 'PROJ-456', fields: { summary: '問い合わせ対応', timeoriginalestimate: null } },
        ] as JiraIssue[],
      worklogs: {
        'PROJ-123': [{ authorAccountId: 'me', started: '2026-11-26T10:00:00.000+0900', timeSpentSeconds: 10800 }],
        'PROJ-456': [{ authorAccountId: 'me', started: '2026-11-26T14:00:00.000+0900', timeSpentSeconds: 1800 }],
      } as Record<string, JiraWorklogEntry[]>,
    });
    const t = makeDeps({
      now: at(TODAY, '17:30'),
      config: enabledConfig(),
      files: { [P.goalsFile]: GOALS_MD },
      copilot: () => ({ ok: true, text: OK_OUTPUT }),
      jira: () => jiraService.createReadOnlyJira({ settingsPath: null, sharedModule: fake.module }),
    });
    const jira = await t.deps.openJira();
    const worklogs = await jiraService.fetchMyWorklogsForDate(jira, TODAY);
    await runEvening(t, { highlights: [HL], stuck: STUCK_SELF, ifThen: IF_THEN, shownDraftKeys: [] }, worklogs);
    const written = t.fs.attemptedPaths();
    expect(written).not.toContain(norm(P.goalsFile));
    expect(written).not.toContain(norm(P.goalsDraftFile));
    expect(t.fs.get(P.goalsFile)).toBe(GOALS_MD);
    expect(fake.clientCalls.length).toBeGreaterThan(0);
    expect([...new Set(fake.clientCalls.map((c) => c.method))].sort()).toEqual(['getIssueWorklogs', 'getMyself', 'searchIssues']);
  });

  // TC-DGN-14（REQ-5.3-14）
  // 設計 D-16・2.4.4：夕の2回目は本人が直した「前進」「今日分かったこと」とチケットの置き場所を残し、このセッションの分だけを足す
  it('TC-DGN-14: 本人が直した「前進」「今日分かったこと」・紐付けと、足した「メモ」節は、夕の2回目の後も残り、新しい回答の分が足される', async () => {
    // 本人が直した内容：G1 の前進の文、今日分かったことの文、PROJ-456 を目標外から G1 の節へ移した
    const first = makeDoc(TODAY, {
      generated: true,
      goals: [
        {
          id: 'G1',
          name: '設計レビューの質を上げる',
          progress: '本人が直した前進の文',
          work: [{ key: 'PROJ-123', hours: 3.0 }, { key: 'PROJ-456', hours: 0.5 }],
        },
      ],
      learnings: ['本人が直した分かったこと'],
      ifThens: ['T1'],
      raw: {
        highlights: [HL],
        stuck: [{ text: 'S1', origin: 'self' }],
        worklog: [{ key: 'PROJ-123', hours: 3.0 }, { key: 'PROJ-456', hours: 0.5 }],
      },
      extraSections: [{ heading: 'メモ', body: '- 本人のメモ\n- 2行目' }],
    });
    const t = eveningDeps({
      enabled: true,
      copilot: () => ({ ok: true, text: '## 今日分かったこと\n- L2' }),
      files: { [FILE]: dailyMd.serializeDaily(first) },
    });
    await runEvening(t, {
      highlights: [],
      stuck: { text: 'S2', origin: 'self' },
      ifThen: { situation: '昼休みから戻ったとき', action: 'PROJ-200 の設定を見直す' },
      shownDraftKeys: [],
    });
    const text = t.fs.get(FILE)!;
    expect(text).toContain('## メモ\n- 本人のメモ\n- 2行目');
    expect(text).toContain('- 前進: 本人が直した前進の文');
    expect(text).toContain('- 関連作業: PROJ-123（3.0h）, PROJ-456（0.5h）'); // 本人が移した置き場所のまま
    expect(text).toContain('### G2: テスト自動化を広げる\n- 関連作業: PROJ-200（1.0h）'); // 新しいチケットは紐付け規則で足す
    expect(text).not.toContain('### 目標外');
    expect(text).toContain('## 今日分かったこと\n- 本人が直した分かったこと\n- L2'); // 既存の行の後ろに、このセッションの分
    expect(text).toContain('- もし昼休みから戻ったときなら、PROJ-200 の設定を見直す'); // 2回目の回答も入っている
    // AI に渡すのはこのセッションの詰まりだけ。本人が直した文と前のセッションの詰まりは渡さない
    const input = t.copilotCalls.at(-1)!.input;
    expect(input).toContain('- S2');
    for (const s of ['S1', '本人が直した前進の文', '本人が直した分かったこと']) expect(input, s).not.toContain(s);

    // (b) 前回の生成が済んでいない日（generated: false。S1 の言い換えと G1 の前進が残っている）に本人が「今日分かったこと」を書いた。
    //     夕の2回目でも本人の行は消えない。Copilot 無効なら足すだけ、有効なら S1・S2 の言い換えを後ろに足す（2.4.4・再確認 R-03）
    const pending = makeDoc(TODAY, {
      generated: false,
      goals: [{ id: 'G1', name: '設計レビューの質を上げる', progress: null, work: [{ key: 'PROJ-123', hours: 3.0 }] }],
      learnings: ['本人が書いた分かったこと'],
      ifThens: [],
      raw: { highlights: [HL], stuck: [{ text: 'S1', origin: 'self' }], worklog: [{ key: 'PROJ-123', hours: 3.0 }] },
    });
    const second = { highlights: [], stuck: { text: 'S2', origin: 'self' } as Stuck, ifThen: null, shownDraftKeys: [] };
    for (const enabled of [false, true]) {
      const p = eveningDeps({
        enabled,
        copilot: () => ({ ok: true, text: '### G1\n- 前進: P\n## 今日分かったこと\n- L1\n- L2' }),
        files: { [FILE]: dailyMd.serializeDaily(pending) },
      });
      const r = await runEvening(p, second);
      const after = fileDoc(p);
      expect(after.raw.stuck.map((s) => s.text), String(enabled)).toEqual(['S1', 'S2']);
      if (!enabled) {
        expect(r.submitted.needsAi).toBe(false);
        expect(after.learnings).toEqual(['本人が書いた分かったこと']);
        expect(after.generated).toBe(false);
      } else {
        expect(after.learnings).toEqual(['本人が書いた分かったこと', 'L1', 'L2']);
        expect(after.generated).toBe(true);
        const sent = p.copilotCalls.at(-1)!.input;
        for (const s of ['- S1', '- S2']) expect(sent, s).toContain(s);
        expect(sent).not.toContain('本人が書いた分かったこと');
      }
    }
  });

  // TC-DGN-15（REQ-6.1-01, REQ-F7-01）
  // 要件 6.1・設計 E15（保存に失敗しても退避しない）。朝の保存も features の commitMorning を通す
  it('TC-DGN-15: 目標と日次実績の内容は dataDir の配下にだけ書き、保存に失敗しても dataDir の外に書かない', async () => {
    const inDataDir = (p: string) => norm(p).startsWith(`${DATA_DIR}/`);

    // (a) 朝の確定・夕の一連・F1 の下書き作成
    const a = eveningDeps({
      enabled: true,
      copilot: (req) => {
        const r = req as { purpose: string };
        return r.purpose === 'goalsExtract' ? { ok: true, text: fixture('copilot/goals-extract-ok.md') } : { ok: true, text: OK_OUTPUT };
      },
    });
    // 朝の保存（IPC morning:commit の本体）
    expect(await morning.commitMorning({ selected: ['PROJ-123 〇〇の実装'], rewrites: [] }, a.deps)).toEqual({ ok: true });
    expect(a.fs.get(pathsMod.dailyFile(a.deps.paths, TODAY))).toContain('- 今日の候補: PROJ-123 〇〇の実装');
    await runEvening(a, { highlights: [HL], stuck: STUCK_SELF, ifThen: IF_THEN, shownDraftKeys: [] });
    await goalsImport.extractGoals(['/img/a.png'], a.deps);
    expect(a.fs.attemptedPaths().length).toBeGreaterThanOrEqual(2);
    expect(a.fs.attemptedPaths().every(inDataDir)).toBe(true);

    // (b) dataDir への書き込みが例外を投げる
    const b = eveningDeps({ enabled: true, copilot: () => ({ ok: true, text: fixture('copilot/goals-extract-ok.md') }) });
    b.fs.failWrite = (p) => inDataDir(p);
    const r = await dailyGenerate.submitEvening({ highlights: [HL], stuck: STUCK_SELF, ifThen: IF_THEN, shownDraftKeys: [] }, standardWorklogs(), b.deps);
    expect(r.savedTo).toBeNull();
    expect(r.needsAi).toBe(false); // 保存できていないので生成に進まない（5.2.5 手順4・D-49）
    expect(await morning.commitMorning({ selected: ['PROJ-123 〇〇の実装'], rewrites: [] }, b.deps)).toEqual({ ok: false });
    expect(await goalsImport.extractGoals(['/img/a.png'], b.deps)).toEqual({ ok: false, reason: 'failed' });
    expect(b.fs.attemptedPaths().length).toBeGreaterThan(0);
    expect(b.fs.attemptedPaths().filter((p) => !inDataDir(p))).toEqual([]);
    // ログにも内容を書かない（D-52）
    expect(JSON.stringify(b.logs)).not.toContain('PROJ-123');
  });
});

// ---------------------------------------------------------------------------
// 手動テストから移した分（manual-reduction-log.md。TC-MAN-10・14・15・16・17・19 の、ファイルの中身と時間で判定できる部分）
// ---------------------------------------------------------------------------

describe('features/dailyGenerate（TC-MAN から移した分）', () => {
  /** 偽の spawn が呼ばれるまで待つ（作業フォルダの準備は実際のファイル操作。setImmediate は偽のタイマーに含めない） */
  async function untilCalled(calls: unknown[]) {
    for (let i = 0; i < 1000 && calls.length === 0; i++) await new Promise((r) => setImmediate(r));
  }
  const flush = async () => {
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  };

  // TC-DGN-16（REQ-F4-04）
  it('TC-DGN-16: 同じ日に夕を2回記録すると、1回目の生データと明日の一手が残り、2回目の分がその後ろに追記される（worklog 行は最新に置き換わる）', async () => {
    const t = eveningDeps({ enabled: false });
    await runEvening(t, { highlights: [HL], stuck: null, ifThen: IF_THEN, shownDraftKeys: [] });
    const later = standardWorklogs().map((w) => (w.key === 'PROJ-123' ? { ...w, hours: 3.5 } : w));
    const second = await dailyGenerate.submitEvening(
      {
        highlights: [{ text: 'レビュー観点を一覧にした', goalId: 'G1' }],
        stuck: STUCK_SELF,
        ifThen: { situation: '昼休みから戻ったとき', action: 'PROJ-200 の CI を直す' },
        shownDraftKeys: [],
      },
      later,
      t.deps,
    );
    expect(second.savedTo).toBe(FILE);
    const lines = t.fs.get(FILE)!.split('\n');
    const idx = (l: string) => lines.indexOf(l);
    // 生データ：1回目のハイライト → 2回目のハイライト → 2回目の詰まり
    expect(idx('- ハイライト: PROJ-123 〇〇の実装')).toBeGreaterThan(-1);
    expect(idx('- ハイライト: レビュー観点を一覧にした （目標: G1）')).toBeGreaterThan(idx('- ハイライト: PROJ-123 〇〇の実装'));
    expect(idx(`- 詰まり: ${STUCK_SELF.text} （出所: 本人）`)).toBeGreaterThan(-1);
    // 明日の一手：1回目 → 2回目
    const first = idx('- もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く');
    expect(first).toBeGreaterThan(-1);
    expect(idx('- もし昼休みから戻ったときなら、PROJ-200 の CI を直す')).toBeGreaterThan(first);
    // worklog 行は1行だけで、今回の取得結果
    expect(lines.filter((l) => l.startsWith('- worklog:'))).toEqual(['- worklog: PROJ-123 3.5h / PROJ-200 1.0h / PROJ-456 0.5h']);
  });

  // TC-DGN-17（REQ-F4-16, REQ-3.1-P1）
  it('TC-DGN-17: 3問をすべてスキップしても保存は成功し、生データの worklog 行が書かれる。警告・エラーを表す値もログもなく、Copilot も呼ばない', async () => {
    const t = eveningDeps({ enabled: true, copilot: () => ({ ok: true, text: OK_OUTPUT }) });
    const r = await dailyGenerate.submitEvening({ highlights: [], stuck: null, ifThen: null, shownDraftKeys: [] }, standardWorklogs(), t.deps);
    expect(r.savedTo).toBe(FILE);
    expect(r.needsAi).toBe(false);
    expect(Object.keys(r).sort()).toEqual(['doc', 'needsAi', 'savedTo', 'sessionStuck']); // 警告を表す値がない
    expect(t.copilotCalls).toHaveLength(0);
    expect(t.logs).toEqual([]);
    const text = t.fs.get(FILE)!;
    expect(text).toContain('- worklog: PROJ-123 3.0h / PROJ-200 1.0h / PROJ-456 0.5h');
    expect(text).not.toContain('- ハイライト:');
    expect(text).not.toContain('- 詰まり:');
    expect(text).not.toContain('## 明日の一手');
    expect(text).toMatch(/^generated: false$/m);
    // (b) 全問スキップで Jira も失敗した日（回答0件・worklog なし）は、何も書かない（設計 5.2.4・D-48）
    const none = eveningDeps({ enabled: true });
    const r2 = await dailyGenerate.submitEvening({ highlights: [], stuck: null, ifThen: null, shownDraftKeys: [] }, null, none.deps);
    expect(r2.savedTo).toBeNull();
    expect(none.fs.writes).toEqual([]);
    expect(none.logs).toEqual([]);
  });

  // TC-DGN-18（REQ-F4-17, REQ-3.1-P7）
  it('TC-DGN-18: 生成結果の md は目標別に「前進」と「今日分かったこと」を持ち、表示用の「なぜ」はファイルに書かれない。返す markdown はファイルの中身と同じ', async () => {
    const t = eveningDeps({ enabled: true, copilot: () => ({ ok: true, text: OK_OUTPUT }) });
    const { generated } = await runEvening(t, { highlights: [HL], stuck: STUCK_SELF, ifThen: null, shownDraftKeys: [] });
    expect(generated!.generated).toBe(true);
    const text = t.fs.get(FILE)!;
    expect(generated!.markdown).toBe(text);
    const lines = text.split('\n');
    const g1 = lines.indexOf('### G1: 設計レビューの質を上げる');
    expect(g1).toBeGreaterThan(-1);
    expect(lines[g1 + 1]).toMatch(/^- 前進: /);
    expect(section(text, '今日分かったこと')).not.toBeNull();
    // 「なぜ」は結果画面で表示するときだけ差し込む（設計 5.2.4・D-47）
    for (const s of ['なぜ', '手戻りを減らしたいから', '確認の手間を減らしたいから']) expect(text, s).not.toContain(s);
  });

  // TC-DGN-19（REQ-F4-21, REQ-6.2-01）
  it('TC-DGN-19: 生成に失敗した前日の daily md を翌日に再生成すると、前日のファイルが generated: true になり、当日のファイルはできない', async () => {
    const PREV = '2026-11-25';
    const prevFile = dailyPath(PREV);
    // 前日：生成に失敗（存在しないコマンドを指定したときと同じ exit）
    const day1 = makeDeps({ now: at(PREV, '17:30'), config: enabledConfig(), files: { [P.goalsFile]: GOALS_MD }, copilot: () => ({ ok: false, kind: 'exit' }) });
    const worklogs = standardWorklogs();
    const s = await dailyGenerate.submitEvening({ highlights: [HL], stuck: STUCK_SELF, ifThen: IF_THEN, shownDraftKeys: [] }, worklogs, day1.deps);
    expect((await dailyGenerate.generateDaily(PREV, worklogs, day1.deps, s.sessionStuck)).generated).toBe(false);
    const before = day1.fs.get(prevFile)!;
    expect(before).toMatch(/^generated: false$/m);

    // 翌日：Copilot が使える状態に戻し、前日の結果画面で「再生成」（Jira を取り直さない＝worklogs null。設計 5.2.4・D-53）
    const day2 = makeDeps({ now: at(TODAY, '09:10'), config: enabledConfig(), files: Object.fromEntries(day1.fs.files), copilot: () => ({ ok: true, text: OK_OUTPUT }) });
    const prevDocBefore = dailyMd.parseDaily(before, PREV);
    expect(dailyGenerate.shouldShowRetry({ doc: prevDocBefore, goals: standardGoals(), config: day2.deps.getConfig() })).toBe(true);
    const r = await dailyGenerate.generateDaily(PREV, null, day2.deps);
    expect(r.generated).toBe(true);
    const after = day2.fs.get(prevFile)!;
    expect(after).toMatch(/^generated: true$/m);
    expect(after).toContain('- 前進: PROJ-123 の実装が進み、レビュー観点の一覧ができた');
    expect(section(after, '生データ')).toBe(section(before, '生データ'));
    expect(section(after, '明日の一手')).toBe(section(before, '明日の一手'));
    // 入力は前日のファイルの生データ（worklog はキーと時間だけ。D-29）
    expect(day2.copilotCalls).toHaveLength(1);
    expect(day2.copilotCalls[0].input).toContain('PROJ-123（3.0h）');
    expect(day2.fs.get(dailyPath(TODAY))).toBeNull();
    expect(day2.fs.writtenPaths()).toEqual([norm(prevFile)]);
  });

  // TC-DGN-20（REQ-6.3-04, REQ-6.2-01）
  it('TC-DGN-20: 生成が40秒かかっても待たずに保存済みで、終わると generated: true になる。90秒かかる生成は既定の60秒で打ち切られ、テンプレートのまま再生成を出せる', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const answers: EveningAnswers = { highlights: [HL], stuck: STUCK_SELF, ifThen: IF_THEN, shownDraftKeys: [] };

    // (a) 40秒かかる生成
    const a = eveningDeps({ enabled: true });
    const spawnA = useRealRunner(a, { kind: 'delayedExit', afterMs: 40_000, code: 0, stdout: OK_OUTPUT }, tmpRoot);
    const sa = await dailyGenerate.submitEvening(answers, standardWorklogs(), a.deps);
    expect(sa.needsAi).toBe(true);
    const pa = dailyGenerate.generateDaily(TODAY, standardWorklogs(), a.deps, sa.sessionStuck);
    await untilCalled(spawnA.calls);
    expect(spawnA.calls).toHaveLength(1);
    vi.advanceTimersByTime(39_000);
    await flush();
    // 生成の途中（画面を閉じてもよい時点）で、回答と worklog はもうファイルにある
    expect(a.fs.get(FILE)!).toMatch(/^generated: false$/m);
    expect(a.fs.get(FILE)!).toContain('- ハイライト: PROJ-123 〇〇の実装');
    vi.advanceTimersByTime(1_000);
    expect((await pa).generated).toBe(true);
    expect(a.fs.get(FILE)!).toMatch(/^generated: true$/m);

    // (b) 90秒かかる生成（timeoutSec は既定の60）
    const b = eveningDeps({ enabled: true });
    expect(b.deps.getConfig().copilot.timeoutSec).toBe(60);
    const spawnB = useRealRunner(b, { kind: 'delayedExit', afterMs: 90_000, code: 0, stdout: OK_OUTPUT }, tmpRoot);
    const sb = await dailyGenerate.submitEvening(answers, standardWorklogs(), b.deps);
    let settled = false;
    const pb = dailyGenerate.generateDaily(TODAY, standardWorklogs(), b.deps, sb.sessionStuck).then((r) => {
      settled = true;
      return r;
    });
    await untilCalled(spawnB.calls);
    vi.advanceTimersByTime(59_000);
    await flush();
    expect(settled).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect((await pb).generated).toBe(false);
    const text = b.fs.get(FILE)!;
    expect(text).toMatch(/^generated: false$/m);
    expect(text).toContain('- ハイライト: PROJ-123 〇〇の実装');
    expect(text).not.toContain('- 前進:');
    expect(dailyGenerate.shouldShowRetry({ doc: fileDoc(b), goals: standardGoals(), config: b.deps.getConfig() })).toBe(true);
  });

  // TC-DGN-21（REQ-6.2-07, REQ-F1-05）
  it('TC-DGN-21: goals.md がない日の夕は、worklog をすべて「目標外」に書き、目標の節を作らない。Copilot が有効でも呼ばない', async () => {
    const t = makeDeps({ now: at(TODAY, '17:30'), config: enabledConfig(), files: {}, copilot: () => ({ ok: true, text: OK_OUTPUT }) });
    const r = await runEvening(t, { highlights: [HL], stuck: null, ifThen: null, shownDraftKeys: [] });
    expect(r.submitted.savedTo).toBe(FILE);
    expect(t.copilotCalls).toHaveLength(0);
    const text = t.fs.get(FILE)!;
    expect(text.split('\n').filter((l) => l.startsWith('### '))).toEqual(['### 目標外']);
    const outside = section(text, '実績（目標別）')!;
    for (const l of ['- PROJ-123（3.0h）', '- PROJ-200（1.0h）', '- PROJ-456（0.5h）']) expect(outside, l).toContain(l);
    expect(text).toContain('- ハイライト: PROJ-123 〇〇の実装');
    expect(t.fs.get(P.goalsFile)).toBeNull(); // goals.md を作らない
  });
});
