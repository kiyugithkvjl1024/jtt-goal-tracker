/**
 * deps.fs のテスト用差し替え（テスト設計 0.4「メモリ上のファイル。書き込みはすべて記録する」）。
 * パスは `/` 区切りに正規化して持つ（Windows で node:path.join が `\` を返しても同じキーになる）。
 */
import type { DepsFs } from '../targets/types';

export const norm = (p: string): string => p.replace(/\\/g, '/');

export interface WriteRecord {
  path: string;
  text: string;
  ok: boolean;
}

export class MemFs implements DepsFs {
  readonly files = new Map<string, string>();
  /** 書き込みの試み（失敗したものを含む）。順番どおり */
  readonly writes: WriteRecord[] = [];
  readonly renames: { from: string; to: string }[] = [];
  /** true を返すパスへの書き込みは例外を投げる */
  failWrite: ((path: string) => boolean) | null = null;
  /** true を返すパスの読み取り（readText・stat）は例外を投げる */
  failRead: ((path: string) => boolean) | null = null;

  constructor(init: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(init)) this.files.set(norm(k), v);
  }

  /** テストの前提を置く（書き込み記録には残さない） */
  put(path: string, text: string): void {
    this.files.set(norm(path), text);
  }

  get(path: string): string | null {
    return this.files.get(norm(path)) ?? null;
  }

  async readText(path: string): Promise<string | null> {
    const p = norm(path);
    if (this.failRead?.(p)) throw Object.assign(new Error(`EACCES: ${p}`), { code: 'EACCES' });
    return this.files.get(p) ?? null;
  }

  async writeText(path: string, text: string): Promise<void> {
    const p = norm(path);
    if (this.failWrite?.(p)) {
      this.writes.push({ path: p, text, ok: false });
      throw Object.assign(new Error(`EACCES: ${p}`), { code: 'EACCES' });
    }
    this.writes.push({ path: p, text, ok: true });
    this.files.set(p, text);
  }

  async list(dir: string): Promise<string[]> {
    const prefix = norm(dir).replace(/\/$/, '') + '/';
    return [...this.files.keys()]
      .filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/'))
      .map((k) => k.slice(prefix.length))
      .sort();
  }

  async stat(path: string): Promise<{ mtimeMs: number; size: number } | null> {
    const p = norm(path);
    if (this.failRead?.(p)) throw Object.assign(new Error(`EACCES: ${p}`), { code: 'EACCES' });
    const f = this.files.get(p);
    return f === undefined ? null : { mtimeMs: 0, size: f.length };
  }

  async rename(from: string, to: string): Promise<void> {
    const a = norm(from);
    const b = norm(to);
    const f = this.files.get(a);
    if (f === undefined) throw Object.assign(new Error(`ENOENT: ${a}`), { code: 'ENOENT' });
    this.renames.push({ from: a, to: b });
    this.files.delete(a);
    this.files.set(b, f);
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(norm(path));
  }

  /** 成功した書き込みのパス（重複を除く） */
  writtenPaths(): string[] {
    return [...new Set(this.writes.filter((w) => w.ok).map((w) => w.path))];
  }

  /** 試みた書き込みのパス（失敗を含む。重複を除く） */
  attemptedPaths(): string[] {
    return [...new Set(this.writes.map((w) => w.path))];
  }
}
