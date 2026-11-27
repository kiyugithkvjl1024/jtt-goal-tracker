/**
 * child_process.spawn の偽物（テスト設計 0.4「子プロセスは偽の spawn を渡して差し替える」）。
 * 呼び出しを記録し、振る舞い（stdout・終了コード・ENOENT・終了しない）を指定できる。
 */
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { SpawnFn } from '../targets/jtt-jira-copilot';

export type SpawnBehavior =
  | { kind: 'exit'; code: number; stdout?: string }
  | { kind: 'enoent' }
  | { kind: 'hang' };

export interface SpawnCall {
  command: string;
  args: string[];
  options: SpawnOptions;
}

export interface FakeChild extends EventEmitter {
  stdout: EventEmitter;
  stderr: EventEmitter;
  stdin: null;
  pid: number;
  killed: boolean;
  killCalls: (string | number | undefined)[];
  kill(signal?: string | number): boolean;
}

export function createFakeSpawn(behavior: SpawnBehavior): { spawn: SpawnFn; calls: SpawnCall[]; children: FakeChild[] } {
  const calls: SpawnCall[] = [];
  const children: FakeChild[] = [];
  const spawn: SpawnFn = (command, args, options) => {
    calls.push({ command, args: [...args], options });
    const child = new EventEmitter() as FakeChild;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = null;
    child.pid = 4242;
    child.killed = false;
    child.killCalls = [];
    child.kill = (signal?: string | number) => {
      child.killCalls.push(signal);
      child.killed = true;
      return true;
    };
    children.push(child);
    // 実際の spawn と同じく、イベントは次のティック以降に出す
    setImmediate(() => {
      if (behavior.kind === 'enoent') {
        child.emit('error', Object.assign(new Error(`spawn ${command} ENOENT`), { code: 'ENOENT' }));
        child.emit('close', -2);
      } else if (behavior.kind === 'exit') {
        if (behavior.stdout) child.stdout.emit('data', Buffer.from(behavior.stdout, 'utf8'));
        child.emit('close', behavior.code);
      }
      // hang：何も出さない
    });
    return child as unknown as ChildProcess;
  };
  return { spawn, calls, children };
}
