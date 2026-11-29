/**
 * child_process.spawn の偽物（テスト設計 0.4「子プロセスは偽の spawn を渡して差し替える」）。
 * 呼び出しを記録し、振る舞い（stdout・終了コード・ENOENT・終了しない）を指定できる。
 */
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { SpawnFn } from '../targets/jtt-jira-copilot';

export type SpawnBehavior =
  | { kind: 'exit'; code: number; stdout?: string; stderr?: string }
  | { kind: 'enoent' }
  | { kind: 'hang' }
  /** afterMs ミリ秒後（setTimeout。偽のタイマーで進められる）に stdout を出して終わる。kill されたらその時点で終わる */
  | { kind: 'delayedExit'; afterMs: number; code: number; stdout?: string };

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
  /** 'close' を出した（子プロセスが終了した）か */
  closed: boolean;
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
    child.closed = false;
    // 終了イベントは1回だけ出す（実際の子プロセスと同じく 'exit' のあとに 'close'）
    const finish = (code: number | null, signal: string | null) => {
      if (child.closed) return;
      child.closed = true;
      child.emit('exit', code, signal);
      child.emit('close', code, signal);
    };
    child.kill = (signal?: string | number) => {
      child.killCalls.push(signal);
      if (child.closed) return false; // 既に終了している
      child.killed = true;
      // シグナルで終わったときは、次のティック以降に code=null とシグナル名で終了イベントを出す
      setImmediate(() => finish(null, typeof signal === 'string' ? signal : 'SIGTERM'));
      return true;
    };
    children.push(child);
    if (behavior.kind === 'delayedExit') {
      // 起動した時点でタイマーを置く（偽のタイマーの時刻が spawn の時刻からの経過になる）
      setTimeout(() => {
        if (child.closed) return;
        if (behavior.stdout) child.stdout.emit('data', Buffer.from(behavior.stdout, 'utf8'));
        finish(behavior.code, null);
      }, behavior.afterMs);
    }
    // 実際の spawn と同じく、イベントは次のティック以降に出す
    setImmediate(() => {
      if (behavior.kind === 'enoent') {
        child.emit('error', Object.assign(new Error(`spawn ${command} ENOENT`), { code: 'ENOENT' }));
        finish(-2, null);
      } else if (behavior.kind === 'exit') {
        if (behavior.stderr) child.stderr.emit('data', Buffer.from(behavior.stderr, 'utf8'));
        if (behavior.stdout) child.stdout.emit('data', Buffer.from(behavior.stdout, 'utf8'));
        finish(behavior.code, null);
      }
      // hang：自分では何も出さない（kill されたときだけ終了イベントを出す）
    });
    return child as unknown as ChildProcess;
  };
  return { spawn, calls, children };
}
