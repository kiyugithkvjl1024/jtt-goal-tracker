/**
 * features の deps（設計 8.1）のテスト用差し替え版（テスト設計 0.4）。
 * clock は固定時刻、fs はメモリ上、runCopilot は呼び出しを記録して結果を指定できるスタブ。
 */
import type { Config, CopilotRequest, CopilotResult, Deps, Paths, ReadOnlyJira } from '../targets/types';
import { copilotRunner, readDefaultPrompt } from '../subjects';
import { createFakeSpawn, type SpawnBehavior, type SpawnCall } from './fakeSpawn';
import { makeConfig, standardPaths } from './fixtures';
import { MemFs } from './memFs';

export type CopilotStub = (req: CopilotRequest) => Promise<CopilotResult> | CopilotResult;

export interface TestDeps {
  deps: Deps;
  fs: MemFs;
  copilotCalls: CopilotRequest[];
  logs: { event: string; fields: Record<string, unknown> }[];
  setConfig(c: Config): void;
  setCopilot(stub: CopilotStub): void;
}

export function makeDeps(opts: {
  now: Date;
  config?: Config;
  files?: Record<string, string>;
  copilot?: CopilotStub;
  jira?: () => Promise<ReadOnlyJira>;
  paths?: Paths;
}): TestDeps {
  const fs = new MemFs(opts.files ?? {});
  const copilotCalls: CopilotRequest[] = [];
  const logs: { event: string; fields: Record<string, unknown> }[] = [];
  let config = opts.config ?? makeConfig();
  // 既定のスタブは「無効化」を返す（本物の runCopilot も既定 config では disabled を返す）
  let stub: CopilotStub = opts.copilot ?? (() => ({ ok: false, kind: 'disabled' }));
  const deps: Deps = {
    clock: { now: () => new Date(opts.now.getTime()) },
    fs,
    getConfig: () => config,
    paths: opts.paths ?? standardPaths(),
    openJira:
      opts.jira ??
      (async () => {
        throw Object.assign(new Error('jira not configured in test'), { name: 'JiraError', kind: 'network' });
      }),
    runCopilot: async (req) => {
      copilotCalls.push(structuredClone(req));
      return stub(req);
    },
    log: { write: (event, fields) => logs.push({ event, fields }) },
  };
  return {
    deps,
    fs,
    copilotCalls,
    logs,
    setConfig: (c) => (config = c),
    setCopilot: (s) => (stub = s),
  };
}

/**
 * deps.runCopilot を本物の copilotRunner.runCopilot（偽の spawn つき）にする。
 * 「spawn は0回」（無効化の判定が効いていること）を確かめるテストで使う。
 */
export function useRealRunner(t: TestDeps, behavior: SpawnBehavior, tmpRoot: string): { calls: SpawnCall[] } {
  const fake = createFakeSpawn(behavior);
  t.setCopilot((req) =>
    copilotRunner.runCopilot(req, {
      getConfig: t.deps.getConfig,
      spawn: fake.spawn,
      tmpRoot,
      loadPrompt: async (name) => ({ rulesText: readDefaultPrompt('_rules.md'), templateText: readDefaultPrompt(`${name}.md`) }),
      log: t.deps.log,
    }),
  );
  return { calls: fake.calls };
}

/** すぐには解決しない runCopilot のスタブ。resolve を呼ぶまで待つ */
export function deferredCopilot(): { stub: CopilotStub; resolve(r: CopilotResult): void; called: () => boolean } {
  let res!: (r: CopilotResult) => void;
  let wasCalled = false;
  const p = new Promise<CopilotResult>((r) => (res = r));
  return {
    stub: () => {
      wasCalled = true;
      return p;
    },
    resolve: (r) => res(r),
    called: () => wasCalled,
  };
}
