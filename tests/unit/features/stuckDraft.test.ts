/**
 * features/stuckDraft（テスト設計 2.2.6。TC-STK-01〜08。08 は手動テストから移した分）
 * 「直近2日分」は前日・前々日の2日間（ファイルがない日はさかのぼらない。設計 4.6.1・D-30）。
 */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { deferredCopilot, makeDeps, useRealRunner, useRealStarter } from '../../helpers/deps';
import { at, enabledConfig, fixture, makeConfig, makeDoc, standardWorklogs, TODAY } from '../../helpers/fixtures';
import { dailyGenerate, stuckDraft } from '../../subjects';
import type { CopilotResult, Worklog } from '../../targets/types';

const wl = (key: string, hours: number, estimateHours: number | null): Worklog => ({ key, summary: `${key} の作業`, estimateHours, hours });
const A = wl('PROJ-1', 2.0, null);
const B = wl('PROJ-2', 1.5, 1.0);
const C = wl('PROJ-3', 1.9, 2.0);
const D = wl('PROJ-4', 1.9, null);

/** 条件がそろうまで待つ（最大およそ2秒。実際のファイル操作を挟むため） */
async function until(cond: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200 && !(await cond()); i++) await new Promise((res) => setTimeout(res, 10));
}

describe('features/stuckDraft', () => {
  // TC-STK-01（REQ-F4-10）
  it('TC-STK-01: 2時間以上（2.0h を含む）か見積もり超えのチケットだけが対象', () => {
    expect(stuckDraft.selectEligibleTickets([A, B, C, D], [], null, TODAY).map((w) => w.key).sort()).toEqual(['PROJ-1', 'PROJ-2']);
  });

  // TC-STK-02（REQ-F4-10）
  it('TC-STK-02: 対象が0件なら Copilot を呼ばず、null で解決する', async () => {
    const t = makeDeps({ now: at(TODAY, '17:30'), copilot: () => ({ ok: true, text: fixture('copilot/stuck-draft-ok.txt') }) });
    const eligible = stuckDraft.selectEligibleTickets([C, D], [], null, TODAY);
    expect(eligible).toEqual([]);
    const { promise } = stuckDraft.startStuckDraft(eligible, t.deps);
    expect(await promise).toBeNull();
    expect(t.copilotCalls).toHaveLength(0);
  });

  // TC-STK-03（REQ-F4-10, REQ-F5-12）
  it('TC-STK-03: 直近2日分の daily md で根拠にしたキーは除き、過去の daily md を Copilot に渡さない', async () => {
    const a = wl('PROJ-11', 2.5, null);
    const b = wl('PROJ-12', 2.5, null);
    const e = wl('PROJ-15', 2.5, null);
    const prev1 = makeDoc('2026-11-25', { stuckDraftKeys: ['PROJ-11'], learnings: ['前日の分かったこと'] });
    const prev2 = makeDoc('2026-11-24', { stuckDraftKeys: ['PROJ-12'] });
    const prev3 = makeDoc('2026-11-23', { stuckDraftKeys: ['PROJ-15'] });
    // (a) 前日・前々日のキーは除き、3日前（PROJ-15）は見ない
    const eligible = stuckDraft.selectEligibleTickets([a, b, e], [prev1, prev2, prev3], null, TODAY);
    expect(eligible.map((w) => w.key)).toEqual(['PROJ-15']);
    // (b) 前日の daily md がない日：前々日だけを見て、3日前にはさかのぼらない
    expect(stuckDraft.selectEligibleTickets([a, b, e], [prev2, prev3], null, TODAY).map((w) => w.key)).toEqual(['PROJ-11', 'PROJ-15']);
    // (c) 当日に表示済みのキーも除く（同じ日の再表示を避ける。要件の条件とは別の設計判断）
    const todayDoc = makeDoc(TODAY, { stuckDraftKeys: ['PROJ-15'] });
    expect(stuckDraft.selectEligibleTickets([a, b, e], [prev1, prev2], todayDoc, TODAY).map((w) => w.key)).toEqual([]);

    const t = makeDeps({ now: at(TODAY, '17:30'), copilot: () => ({ ok: true, text: 'PROJ-15 に当日 2.5h の作業時間を記録（見積もり なし）' }) });
    await stuckDraft.startStuckDraft(eligible, t.deps).promise;
    expect(t.copilotCalls).toHaveLength(1);
    const input = t.copilotCalls[0].input;
    for (const s of ['PROJ-11', 'PROJ-12', '前日の分かったこと', 'stuckDraft', '2026-11-2']) expect(input).not.toContain(s);
  });

  // TC-STK-04（REQ-F5-08, REQ-F5-09, REQ-F5-12, REQ-F7-04, REQ-6.1-04）
  it('TC-STK-04: 入力はキー・要約・当日の作業時間・見積もりだけ（累計・他人の時間・目標・回答を含まない）', () => {
    const w = { ...standardWorklogs()[0], spentHours: 40, otherHours: 5 } as Worklog;
    const out = stuckDraft.buildStuckInput([w]);
    expect(out).toBe('- PROJ-123 | 要約: 〇〇の実装 | 当日の作業時間: 3.0h | 見積もり: 2.0h');
    for (const s of ['40', '5', '設計レビュー', '手戻り', 'レビュー指摘', 'ハイライト', 'G1']) expect(out).not.toContain(s);
  });

  // TC-STK-05（REQ-F4-09〜12, REQ-3.3-04, REQ-3.1-P4）
  it('TC-STK-05: 対象キーを含む1〜2行の事実だけを合格にする', () => {
    const keys = ['PROJ-123'];
    expect(stuckDraft.validateStuckDraft('PROJ-123 に当日 3.0h の作業時間を記録（見積もり 2.0h）', keys)).toMatchObject({
      ok: true,
      keys: ['PROJ-123'],
    }); // (a)
    expect(stuckDraft.validateStuckDraft('当日 3.0h の作業時間を記録', keys).ok).toBe(false); // (b) キーなし
    expect(stuckDraft.validateStuckDraft('PROJ-999 に当日 3.0h の作業時間を記録', keys).ok).toBe(false); // (c) 対象外のキー
    expect(stuckDraft.validateStuckDraft('PROJ-123 に 1h\nPROJ-123 に 1h\nPROJ-123 に 1h', keys).ok).toBe(false); // (d) 3行
    expect(stuckDraft.validateStuckDraft('PROJ-123 で難航', keys).ok).toBe(false); // (e)
    expect(stuckDraft.validateStuckDraft('PROJ-123 が遅れている', keys).ok).toBe(false); // (f)
  });

  // TC-STK-06（REQ-F4-09, REQ-F4-13, REQ-6.2-03, REQ-6.3-05）
  it('TC-STK-06: 待たずに {promise, cancel} を返し、打ち切りは子プロセスの終了まで伝わり、後から届いた仮案は使わない', async () => {
    const t = makeDeps({ now: at(TODAY, '17:30') });
    const d = deferredCopilot();
    t.setCopilot(d.stub);
    const handle = stuckDraft.startStuckDraft([standardWorklogs()[0]], t.deps);
    expect(typeof handle.cancel).toBe('function');
    expect(handle.promise).toBeInstanceOf(Promise);
    expect(t.copilotCalls).toHaveLength(1);
    handle.cancel();
    expect(t.cancelCalls()).toBe(1); // deps.startCopilot の cancel が呼ばれる（本実装では子プロセスを終了させる）
    d.resolve({ ok: true, text: fixture('copilot/stuck-draft-ok.txt') });
    expect(await handle.promise).toBeNull();

    // (b) deps.startCopilot を本物の copilotRunner.startCopilot（偽の spawn）にし、cancel が子プロセスの終了まで届くことを確かめる
    const tmpRoot = await mkdtemp(join(tmpdir(), 'gt-stk-cancel-'));
    try {
      const r = makeDeps({ now: at(TODAY, '17:30'), config: enabledConfig() });
      const fake = useRealStarter(r, { kind: 'hang' }, tmpRoot); // 子プロセスは自分では終わらない
      const h = stuckDraft.startStuckDraft([standardWorklogs()[0]], r.deps);
      await until(async () => fake.calls.length > 0);
      expect(fake.calls).toHaveLength(1);
      const child = fake.children[0];
      expect(child.killCalls).toHaveLength(0);
      expect(child.closed).toBe(false);
      // 終了イベント（'close'）を待つ。hang の偽の子プロセスは kill されたときだけ終了イベントを出す
      const closed = new Promise<{ code: number | null; signal: string | null }>((res) =>
        child.once('close', (code: number | null, signal: string | null) => res({ code, signal })),
      );
      h.cancel();
      expect(child.killCalls.length).toBeGreaterThan(0); // 子プロセスの終了処理が呼ばれた
      // 打ち切りで子プロセスが終了した（シグナルで終わり、終了コードはない）
      const ev = await closed;
      expect(ev.code).toBeNull();
      expect(ev.signal).not.toBeNull();
      expect(child.closed).toBe(true);
      expect(await h.promise).toBeNull();
      // 作業フォルダも消える（設計 4.2）
      await until(async () => (await readdir(tmpRoot)).length === 0);
      expect(await readdir(tmpRoot)).toEqual([]);
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });

  // TC-STK-07（REQ-6.2-03）
  it('TC-STK-07: 無効化中は仮案なし（子プロセスを起動しない）で、夕の保存は通常どおり動く', async () => {
    const tmpRoot = await mkdtemp(join(tmpdir(), 'gt-stk-'));
    try {
      const t = makeDeps({ now: at(TODAY, '17:30'), config: makeConfig() });
      // runCopilot を本物（偽の spawn つき）にして、無効化の判定まで通す
      const fake = useRealRunner(t, { kind: 'exit', code: 0, stdout: 'PROJ-123 に当日 3.0h の作業時間を記録' }, tmpRoot);
      expect(await stuckDraft.startStuckDraft([standardWorklogs()[0]], t.deps).promise).toBeNull();
      expect(fake.calls).toHaveLength(0);
      const r = await dailyGenerate.submitEvening(
        { highlights: [{ text: 'PROJ-123 〇〇の実装', goalId: null }], stuck: null, ifThen: null, shownDraftKeys: [] },
        standardWorklogs(),
        t.deps,
      );
      expect(r.savedTo).not.toBeNull();
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });
});

// ---------------------------------------------------------------------------
// 手動テストから移した分（manual-reduction-log.md。TC-MAN-13 の時間の条件を偽のタイマーで計る）
// ---------------------------------------------------------------------------

describe('features/stuckDraft（TC-MAN から移した分）', () => {
  const DRAFT = 'PROJ-123 に当日 3.0h の作業時間を記録（見積もり 2.0h）';
  /** ms ミリ秒後に仮案を返す Copilot（偽のタイマーで進める） */
  const after = (ms: number) => () => new Promise<CopilotResult>((r) => setTimeout(() => r({ ok: true, text: DRAFT }), ms));
  const flush = async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
  };

  // TC-STK-08（REQ-F4-09, REQ-F4-13, REQ-6.3-05）
  it('TC-STK-08: 30秒かかる仮案は開いてから10秒で Q2 に進むと使わず、40秒待っても差し込まない。すぐ届く仮案は5秒後の Q2 で使える。どちらも Q1 を待たせない', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const eligible = stuckDraft.selectEligibleTickets(standardWorklogs(), [], null, TODAY);
    expect(eligible.map((w) => w.key)).toEqual(['PROJ-123']); // 2.0h 以上の対象がある

    // (a) 30秒かかる。画面を開いた時点（0秒）で裏の生成を始め、戻り値はその場で返る（Q1 の操作を待たせない）
    const a = makeDeps({ now: at(TODAY, '17:30'), config: enabledConfig(), copilot: after(30_000) });
    let valueA: unknown = 'pending';
    const ha = stuckDraft.startStuckDraft(eligible, a.deps);
    void ha.promise.then((v) => (valueA = v));
    await flush();
    expect(valueA).toBe('pending');
    vi.advanceTimersByTime(10_000); // 10秒後に Q2 へ進む
    await flush();
    expect(valueA).toBe('pending'); // まだ届いていない
    ha.cancel(); // evening:enterQ2 は未着の生成を打ち切る（設計 5.2.4）
    await flush();
    expect(valueA).toBeNull(); // Q2 は自由入力だけ
    expect(a.cancelCalls()).toBe(1);
    vi.advanceTimersByTime(30_000); // Q2 のまま40秒（開いてから）まで待つ
    await flush();
    expect(valueA).toBeNull(); // 後から届いても差し込まない
    expect(a.logs).toEqual([]); // エラーを記録・表示する経路がない

    // (b) すぐ届く（0秒）。5秒待ってから Q2 に進むと仮案が出る
    const b = makeDeps({ now: at(TODAY, '17:30'), config: enabledConfig(), copilot: after(0) });
    let valueB: unknown = 'pending';
    const hb = stuckDraft.startStuckDraft(eligible, b.deps);
    void hb.promise.then((v) => (valueB = v));
    vi.advanceTimersByTime(5_000);
    await flush();
    expect(valueB).toEqual({ text: DRAFT, keys: ['PROJ-123'] });
    hb.cancel(); // Q2 に入る時点の打ち切りは、届いた後なら子プロセスに伝えない
    expect(b.cancelCalls()).toBe(0);
    expect(await hb.promise).toEqual({ text: DRAFT, keys: ['PROJ-123'] });
  });
});
