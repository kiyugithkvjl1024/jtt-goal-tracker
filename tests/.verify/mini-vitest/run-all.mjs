// tests/ の unit・static・coverage の *.test.ts を1ファイルずつ子プロセスで流す（Vitest の pool: 'forks' と同じく TZ を固定）。
// 使い方（tests/ で）: node .verify/mini-vitest/run-all.mjs [--alpha] [ファイル…]
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TESTS = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const alpha = args.includes('--alpha');
const only = args.filter((a) => !a.startsWith('--'));

const walk = (d) =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : n.endsWith('.test.ts') ? [p] : [];
  });
const files = only.length ? only.map((f) => join(TESTS, f)) : ['unit', 'static', 'coverage'].flatMap((d) => walk(join(TESTS, d)));

let pass = 0, fail = 0, skip = 0;
const failures = [];
for (const f of files.sort()) {
  const env = { ...process.env, TZ: process.env.TZ ?? 'Asia/Tokyo' };
  if (alpha) env.GT_SKIP_BETA = '1';
  const r = spawnSync(process.execPath, ['--no-warnings', join(TESTS, '.verify/mini-vitest/run-file.mjs'), f], { cwd: TESTS, env, encoding: 'utf8' });
  const m = /@@RESULT@@(.*)\n/.exec(r.stdout ?? '');
  const rel = relative(TESTS, f);
  if (!m) {
    fail++;
    failures.push(`${rel}: (読み込みに失敗)\n${(r.stderr || r.stdout).split('\n').slice(0, 12).join('\n')}`);
    console.log(`✗ ${rel}  読み込みに失敗`);
    continue;
  }
  const res = JSON.parse(m[1]);
  const p = res.filter((x) => x.status === 'pass').length;
  const fl = res.filter((x) => x.status === 'fail');
  const s = res.filter((x) => x.status === 'skip').length;
  pass += p; fail += fl.length; skip += s;
  console.log(`${fl.length ? '✗' : '✓'} ${rel}  pass ${p} / fail ${fl.length} / skip ${s}`);
  for (const x of fl) failures.push(`${rel} > ${x.name}\n${x.error}`);
}
console.log(`\n合計: pass ${pass} / fail ${fail} / skip ${skip}（ファイル ${files.length}）`);
if (failures.length) console.log('\n--- 失敗 ---\n' + failures.join('\n\n'));
process.exit(fail ? 1 : 0);
