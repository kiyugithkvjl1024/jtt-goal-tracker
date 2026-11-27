/**
 * copilot/copilotRunner（テスト設計 2.2.4。TC-CPL-01〜07）
 * 子プロセスは偽の spawn（helpers/fakeSpawn.ts）。作業フォルダは OS の一時フォルダの下に作る。
 */
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { createFakeSpawn, type SpawnBehavior } from '../../helpers/fakeSpawn';
import { enabledConfig, makeConfig } from '../../helpers/fixtures';
import { copilotRunner } from '../../subjects';
import type { CopilotRunnerDeps } from '../../targets/jtt-jira-copilot';
import type { Config, CopilotPurpose, CopilotRequest } from '../../targets/types';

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

describeBeta('copilot/copilotRunner（β）', () => {
  // TC-CPL-07（REQ-F5-13, REQ-6.1-05）
  it('TC-CPL-07: enabled でも β の用途は承認されるまで disabled で、起動しない', async () => {
    const { deps, fake } = runnerDeps(enabledConfig(), { kind: 'exit', code: 0, stdout: 'ok' });
    expect(await copilotRunner.runCopilot(req('periodReport'), deps)).toEqual({ ok: false, kind: 'disabled' });
    expect(await copilotRunner.runCopilot(req('weeklyAdvice'), deps)).toEqual({ ok: false, kind: 'disabled' });
    expect(fake.calls).toHaveLength(0);
  });
});
