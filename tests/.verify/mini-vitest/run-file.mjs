// 1つのテストファイルを流し、結果を JSON 1行で標準出力に書く（run-all.mjs が子プロセスとして呼ぶ）。
import './register.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const file = resolve(process.argv[2]);
const shim = await import('vitest');
const setup = resolve(new URL('../../setup/vitest.setup.ts', import.meta.url).pathname);
await import(pathToFileURL(setup).href);
await import(pathToFileURL(file).href);

const results = [];
async function runNode(node, chain, skipped) {
  const skip = skipped || node.skip;
  const befores = [...chain.before, ...node.before];
  const afters = [...node.after, ...chain.after];
  for (const t of node.tests) {
    const name = [...chain.names, node.name, t.name].filter(Boolean).join(' > ');
    if (skip || !t.fn) {
      results.push({ name, status: 'skip' });
      continue;
    }
    let error = null;
    try {
      for (const b of befores) await b();
      await t.fn();
    } catch (e) {
      error = e;
    }
    for (const a of afters) {
      try {
        await a();
      } catch (e) {
        error ??= e;
      }
    }
    results.push(error ? { name, status: 'fail', error: String(error?.stack ?? error).split('\n').slice(0, 6).join('\n') } : { name, status: 'pass' });
  }
  for (const c of node.children) {
    await runNode(c, { names: [...chain.names, node.name], before: befores, after: afters }, skip);
  }
}
await runNode(shim.__root, { names: [], before: [], after: [] }, false);
process.stdout.write('\n@@RESULT@@' + JSON.stringify(results) + '\n');
process.exit(0);
