/**
 * copilot/copilotRunner（テスト設計 2.2.4。TC-CPL-01〜09。08・09 は手動テストから移した分）
 * 子プロセスは偽の spawn（helpers/fakeSpawn.ts）。作業フォルダは OS の一時フォルダの下に作る。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { makeDeps, useRealRunner, useRealStarter } from '../../helpers/deps';
import { createFakeSpawn, type SpawnBehavior } from '../../helpers/fakeSpawn';
import { at, dailyPath, enabledConfig, GOALS_MD, makeConfig, makeDoc, standardPaths, standardWorklogs, TODAY } from '../../helpers/fixtures';
import { copilotRunner, dailyGenerate, dailyMd, goalsImport, readDefaultPrompt, stuckDraft } from '../../subjects';
import type { CopilotRunnerDeps, SpawnFn } from '../../targets/jtt-jira-copilot';
import type { Config, CopilotPurpose, CopilotRequest, Stuck } from '../../targets/types';

let tmpRoot = '';
beforeEach(async () => {
  tmpRoot = await mkdtemp(join(tmpdir(), 'gt-copilot-test-'));
});
afterEach(async () => {
  await rm(tmpRoot, { recursive: true, force: true });
});

function runnerDeps(config: Config, behavior: SpawnBehavior) {
  const fake = createFakeSpawn(behavior);
  const logs: { event: string; fields: Record<string, unknown> }[] = [];
  const deps: CopilotRunnerDeps = {
    getConfig: () => config,
    spawn: fake.spawn,
    tmpRoot,
    loadPrompt: async () => ({ rulesText: 'RULES', templateText: 'TEMPLATE {{INPUT}}' }),
    log: { write: (event, fields) => logs.push({ event, fields }) },
  };
  return { deps, fake, logs };
}

const req = (purpose: CopilotPurpose = 'daily'): CopilotRequest => ({ purpose, templateName: 'daily', input: 'INPUT-TEXT' });

/** 偽の spawn が呼ばれるまで（作業フォルダの準備が終わるまで）待つ。setImmediate は偽のタイマーに含めない */
async function untilSpawned(calls: unknown[]) {
  for (let i = 0; i < 1000 && calls.length === 0; i++) await new Promise((r) => setImmediate(r));
}

describe('copilot/copilotRunner', () => {
  // TC-CPL-01（REQ-F5-02, REQ-F5-05, REQ-6.2-02）
  it('TC-CPL-01: 既定の config（enabled false）では disabled を返し、子プロセスを起動しない', async () => {
    const { deps, fake } = runnerDeps(makeConfig(), { kind: 'exit', code: 0, stdout: 'ok' });
    expect(await copilotRunner.runCopilot(req(), deps)).toEqual({ ok: false, kind: 'disabled' });
    expect(fake.calls).toHaveLength(0);
  });

  // TC-CPL-02（REQ-F5-01, REQ-5.4-03）
  it('TC-CPL-02: config の command を shell:false で1回起動し、-p とプロンプトを引数で渡す（標準入力は使わない）', async () => {
    const { deps, fake } = runnerDeps(enabledConfig({ copilot: { command: 'copilot-x' } }), { kind: 'exit', code: 0, stdout: 'ok' });
    const res = await copilotRunner.runCopilot(req(), deps);
    expect(fake.calls).toHaveLength(1);
    const call = fake.calls[0];
    expect(call.command).toBe('copilot-x');
    expect(call.options.shell).toBe(false);
    const p = call.args.indexOf('-p');
    expect(p).toBeGreaterThan(-1);
    expect(call.args[p + 1]).toContain('RULES');
    expect(call.args[p + 1]).toContain('INPUT-TEXT');
    const stdio = call.options.stdio as unknown[];
    expect(Array.isArray(stdio) && stdio[0] === 'ignore').toBe(true);
    expect(res).toEqual({ ok: true, text: 'ok' });
  });

  // TC-CPL-03（REQ-F5-03, REQ-5.4-04）
  it('TC-CPL-03: model が null なら --model を付けず、指定があれば --model <名前> を続けて入れる', () => {
    const a = copilotRunner.buildCopilotArgs({ prompt: 'P', model: null });
    const b = copilotRunner.buildCopilotArgs({ prompt: 'P', model: 'claude-haiku-4.5' });
    expect(a).not.toContain('--model');
    const i = b.indexOf('--model');
    expect(i).toBeGreaterThan(-1);
    expect(b[i + 1]).toBe('claude-haiku-4.5');
  });

  // TC-CPL-04（REQ-F5-04, REQ-F5-05, REQ-5.4-05）
  it('TC-CPL-04: 既定 60 秒でタイムアウトし、子プロセスの終了処理を呼んで timeout を返す', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { deps, fake } = runnerDeps(enabledConfig(), { kind: 'hang' });
    let settled = false;
    const p = copilotRunner.runCopilot(req(), deps).then((r) => {
      settled = true;
      return r;
    });
    await untilSpawned(fake.calls);
    expect(fake.calls).toHaveLength(1);
    vi.advanceTimersByTime(59_900);
    await new Promise((r) => setImmediate(r));
    expect(settled).toBe(false);
    expect(fake.children[0].killCalls).toHaveLength(0);
    vi.advanceTimersByTime(100);
    const res = await p;
    expect(fake.children[0].killCalls.length).toBeGreaterThan(0);
    expect(res).toEqual({ ok: false, kind: 'timeout' });
  });

  // TC-CPL-05（REQ-F5-04）
  it('TC-CPL-05: 異常終了しても自動でリトライしない', async () => {
    const { deps, fake } = runnerDeps(enabledConfig(), { kind: 'exit', code: 1 });
    await copilotRunner.runCopilot(req(), deps);
    expect(fake.calls).toHaveLength(1);
  });

  // TC-CPL-06（REQ-F5-05）
  it('TC-CPL-06: 終了コード≠0・起動失敗は exit、空白だけの出力は empty。どの場合も作業フォルダを消す', async () => {
    const cases: [SpawnBehavior, string][] = [
      [{ kind: 'exit', code: 1 }, 'exit'], // (a)
      [{ kind: 'enoent' }, 'exit'], // (b)
      [{ kind: 'exit', code: 0, stdout: '  \n\t ' }, 'empty'], // (c)
    ];
    for (const [behavior, kind] of cases) {
      const { deps } = runnerDeps(enabledConfig(), behavior);
      expect(await copilotRunner.runCopilot(req(), deps)).toEqual({ ok: false, kind });
      expect(await readdir(tmpRoot)).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// 手動テストから移した分（manual-reduction-log.md。TC-MAN-24「Copilot に渡す範囲の実地の確認」のうち、
// 記録用ラッパーのログで見ていた「作業フォルダの中身・引数・ログ」を、実際のファイルシステムと偽の spawn で確かめる）
// ---------------------------------------------------------------------------

describe('copilot/copilotRunner（TC-MAN から移した分）', () => {
  let srcDir = '';
  beforeEach(async () => {
    srcDir = await mkdtemp(join(tmpdir(), 'gt-copilot-src-'));
  });
  afterEach(async () => {
    await rm(srcDir, { recursive: true, force: true });
  });

  /** spawn が呼ばれた時点の作業フォルダの中身（名前とバイト列）と引数を記録する */
  function inspectingDeps(config: Config, behavior: SpawnBehavior) {
    const fake = createFakeSpawn(behavior);
    const seen: { cwd: string; files: { name: string; bytes: Buffer }[]; args: string[] }[] = [];
    const logs: { event: string; fields: Record<string, unknown> }[] = [];
    const spawn: SpawnFn = (command, args, options) => {
      const cwd = String(options.cwd);
      seen.push({ cwd, files: readdirSync(cwd).sort().map((name) => ({ name, bytes: readFileSync(join(cwd, name)) })), args: [...args] });
      return fake.spawn(command, args, options);
    };
    const deps: CopilotRunnerDeps = {
      getConfig: () => config,
      spawn,
      tmpRoot,
      loadPrompt: async (name) => ({ rulesText: readDefaultPrompt('_rules.md'), templateText: readDefaultPrompt(`${name}.md`) }),
      log: { write: (event, fields) => logs.push({ event, fields }) },
    };
    return { deps, seen, logs };
  }
  const promptOf = (args: readonly string[]) => args[args.indexOf('-p') + 1];

  // TC-CPL-08（REQ-F5-07, REQ-F7-04, REQ-6.1-04）
  it('TC-CPL-08: 作業フォルダには選んだ画像の複製だけがあり（α の3用途とも入力のファイルを置かない）、元のフォルダの他のファイルや外のパスを渡さない。ログにプロンプト・出力・stderr の中身を書かない', async () => {
    // (a) 目標抽出：画像2枚と、同じフォルダの goals.md・daily md（渡してはいけないもの）
    const a = join(srcDir, 'a.png');
    const b = join(srcDir, 'b.jpg');
    await writeFile(a, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
    await writeFile(b, Buffer.from([0xff, 0xd8, 4, 5]));
    await writeFile(join(srcDir, 'goals.md'), '## G1: 目標A\n- なぜ: 理由A\n');
    await writeFile(join(srcDir, '2026-11-26.md'), '- ハイライト: PROJ-123\n');
    const g = inspectingDeps(enabledConfig(), { kind: 'exit', code: 0, stdout: '## G1: 目標A\n- なぜ: 理由A' });
    const res = await copilotRunner.runCopilot({ purpose: 'goalsExtract', templateName: 'goals-extract', input: '', attachments: [a, b] }, g.deps);
    expect(res.ok).toBe(true);
    expect(g.seen).toHaveLength(1);
    const [s] = g.seen;
    expect(s.files.map((f) => f.name)).toEqual(['image1.png', 'image2.jpg']);
    expect(s.files[0].bytes.equals(readFileSync(a))).toBe(true);
    expect(s.files[1].bytes.equals(readFileSync(b))).toBe(true);
    expect(resolve(s.cwd).startsWith(resolve(tmpRoot))).toBe(true); // 作業フォルダは呼び出しごとの一時フォルダ
    expect(s.args.some((x) => x.includes(srcDir))).toBe(false); // 元の画像のパスもフォルダも渡さない
    expect(promptOf(s.args)).toContain('image1.png');
    expect(promptOf(s.args)).not.toContain('理由A'); // 同じフォルダの goals.md の中身は入らない
    expect(await readdir(tmpRoot)).toEqual([]); // 終わったら作業フォルダは消える
    expect((await readdir(srcDir)).sort()).toEqual(['2026-11-26.md', 'a.png', 'b.jpg', 'goals.md']); // 元のファイルは動かさない

    // (b) 詰まり仮案・日次生成：入力はプロンプトの引数だけで渡し、作業フォルダは空
    for (const [purpose, templateName] of [['stuckDraft', 'stuck-draft'], ['daily', 'daily']] as const) {
      const d = inspectingDeps(enabledConfig(), { kind: 'exit', code: 0, stdout: 'OUTPUT-MARKER-91c2', stderr: 'STDERR-MARKER-55d0' });
      const r = await copilotRunner.runCopilot({ purpose, templateName, input: 'INPUT-MARKER-7f3a' }, d.deps);
      expect(r).toEqual({ ok: true, text: 'OUTPUT-MARKER-91c2' });
      expect(d.seen[0].files, purpose).toEqual([]);
      expect(promptOf(d.seen[0].args)).toContain('INPUT-MARKER-7f3a');
      // ログ（app.log に書くもの）は種別・終了コード・stderr の文字数だけ（設計 4.2・D-52）
      const logText = JSON.stringify(d.logs);
      for (const m of ['INPUT-MARKER-7f3a', 'OUTPUT-MARKER-91c2', 'STDERR-MARKER-55d0']) expect(logText, `${purpose}: ${m}`).not.toContain(m);
      expect(d.logs.some((l) => l.fields.stderrChars === 'STDERR-MARKER-55d0'.length)).toBe(true);
      expect(await readdir(tmpRoot)).toEqual([]);
    }
  });

  // TC-CPL-09（REQ-F5-08, REQ-F5-09, REQ-F5-10, REQ-F5-11, REQ-F5-12, REQ-F7-04）
  it('TC-CPL-09: features から本物の runCopilot・startCopilot を通した後のプロンプト（子プロセスに渡る引数）が、用途ごとに F5 の送信範囲に収まる', async () => {
    const P = standardPaths();
    const past = dailyMd.serializeDaily(
      makeDoc('2026-11-25', {
        goals: [{ id: 'G1', name: '設計レビューの質を上げる', progress: 'PAST-DAY-MARKER の前進', work: [{ key: 'PROJ-123', hours: 1.0 }] }],
        learnings: ['PAST-LEARNING-MARKER'],
      }),
    );
    const t = makeDeps({ now: at(TODAY, '17:30'), config: enabledConfig(), files: { [P.goalsFile]: GOALS_MD, [dailyPath('2026-11-25')]: past } });
    const runner = useRealRunner(t, { kind: 'exit', code: 0, stdout: 'x' }, tmpRoot);
    const starter = useRealStarter(t, { kind: 'exit', code: 0, stdout: 'x' }, tmpRoot);
    const NOT_SENT_ANYWHERE = ['手戻りを減らしたいから', '確認の手間を減らしたいから', 'PAST-DAY-MARKER', 'PAST-LEARNING-MARKER'];

    // 目標抽出：選んだ画像の名前だけ。目標・日次・worklog の内容はない
    const img = join(srcDir, 'goal-screen.png');
    await writeFile(img, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    await goalsImport.extractGoals([img], t.deps);
    const extract = promptOf(runner.calls[0].args);
    expect(extract).toContain('image1.png');
    for (const s of [...NOT_SENT_ANYWHERE, 'PROJ-123', '〇〇の実装', 'レビュー指摘が採用され修正につながった', srcDir]) expect(extract, s).not.toContain(s);

    // 詰まり仮案：キー・要約・本人の当日の作業時間・見積もりだけ。目標情報・チケット全体の累計はない
    const worklogs = standardWorklogs().map((w) => ({ ...w, spentHours: 41.7 }));
    const eligible = stuckDraft.selectEligibleTickets(worklogs, [], null, TODAY);
    await stuckDraft.startStuckDraft(eligible, t.deps).promise;
    const stuck = promptOf(starter.calls[0].args);
    expect(stuck).toContain('- PROJ-123 | 要約: 〇〇の実装 | 当日の作業時間: 3.0h | 見積もり: 2.0h');
    for (const s of [...NOT_SENT_ANYWHERE, '設計レビューの質を上げる', 'レビュー指摘が採用され修正につながった', '41.7']) expect(stuck, s).not.toContain(s);

    // 日次生成：目標 ID・名前・目印、worklog、回答（詰まりの文中の数値を含む）。なぜ・if-then・過去の daily md・見積もりの欄はない
    const STUCK: Stuck = { text: 'PROJ-123 は見積もり 2.0h に対し 3.0h かかった', origin: 'self' };
    const s1 = await dailyGenerate.submitEvening(
      { highlights: [{ text: 'PROJ-123 〇〇の実装', goalId: null }], stuck: STUCK, ifThen: { situation: '朝、最初に計測を始めたとき', action: 'PROJ-123 のテストを書く' }, shownDraftKeys: [] },
      standardWorklogs(),
      t.deps,
    );
    await dailyGenerate.generateDaily(TODAY, standardWorklogs(), t.deps, s1.sessionStuck);
    expect(runner.calls).toHaveLength(2);
    const daily = promptOf(runner.calls[1].args);
    for (const s of ['G1', '設計レビューの質を上げる', 'レビュー指摘が採用され修正につながった', 'PROJ-123 〇〇の実装', '3.0h', STUCK.text]) expect(daily, s).toContain(s);
    for (const s of [...NOT_SENT_ANYWHERE, 'のテストを書く', '見積もり: 2.0h']) expect(daily, s).not.toContain(s);
  });
});

describeBeta('copilot/copilotRunner（β）', () => {
  // TC-CPL-07（REQ-F5-13, REQ-6.1-05）
  it('TC-CPL-07: enabled でも β の用途は承認されるまで disabled で、起動しない', async () => {
    const { deps, fake } = runnerDeps(enabledConfig(), { kind: 'exit', code: 0, stdout: 'ok' });
    expect(await copilotRunner.runCopilot(req('periodReport'), deps)).toEqual({ ok: false, kind: 'disabled' });
    expect(await copilotRunner.runCopilot(req('weeklyAdvice'), deps)).toEqual({ ok: false, kind: 'disabled' });
    expect(fake.calls).toHaveLength(0);
  });
});
