/**
 * テストケース ID の対応の確認（テスト設計 1.2「漏れ・余り」の自動テスト版）。
 * - test-design.md の自動ケース 144件のすべてが、ちょうど1つのテスト（`it('TC-…: …')`）に対応していること
 * - 各テストの直前に、同じ ID のコメント（`// TC-…（REQ-…）`）があること
 * - 一覧にない ID のテストがないこと
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { allAutoCaseIds, BETA_CASES } from './tc-ids';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

function testFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'coverage' || name.startsWith('.')) return [];
    const p = join(dir, name);
    return statSync(p).isDirectory() ? testFiles(p) : name.endsWith('.test.ts') ? [p] : [];
  });
}

function collect(): { id: string; file: string; commented: boolean }[] {
  const out: { id: string; file: string; commented: boolean }[] = [];
  for (const f of testFiles(ROOT)) {
    const lines = readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      const m = /\bit\(\s*'(TC-[A-Z]+-\d{2}):/.exec(line);
      if (!m) return;
      const before = lines.slice(Math.max(0, i - 3), i).join('\n');
      out.push({ id: m[1], file: relative(ROOT, f).replace(/\\/g, '/'), commented: new RegExp(`//\\s*${m[1]}\\b`).test(before) });
    });
  }
  return out;
}

describe('テストケース ID の対応', () => {
  const expected = allAutoCaseIds();
  const found = collect();

  it('自動ケースは 144件（うち β 24件）', () => {
    expect(expected).toHaveLength(144);
    expect(BETA_CASES).toHaveLength(24);
    expect(BETA_CASES.every((id) => expected.includes(id))).toBe(true);
  });

  it('144件すべてに、ちょうど1つのテストがある（漏れなし・重複なし）', () => {
    const ids = found.map((f) => f.id);
    expect(expected.filter((id) => !ids.includes(id))).toEqual([]);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it('一覧にない ID のテストがない（余りなし）', () => {
    expect(found.map((f) => f.id).filter((id) => !expected.includes(id))).toEqual([]);
  });

  it('各テストの直前に、同じテストケース ID のコメントがある', () => {
    expect(found.filter((f) => !f.commented).map((f) => `${f.file}: ${f.id}`)).toEqual([]);
  });
});
