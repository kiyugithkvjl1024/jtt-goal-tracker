// 'vitest' を最小互換に向け、拡張子なしの相対 import を .ts に解決する（Node 24 の module.registerHooks）。
import { existsSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SHIM = new URL('./vitest-shim.mjs', import.meta.url).href;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'vitest' || specifier === 'vitest/config') return { url: SHIM, shortCircuit: true };
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const base = fileURLToPath(new URL(specifier, context.parentURL));
      if (!existsSync(base) || statSync(base).isDirectory()) {
        for (const cand of [base + '.ts', base + '.mts', base + '/index.ts']) {
          if (existsSync(cand)) return { url: pathToFileURL(cand).href, shortCircuit: true, format: 'module-typescript' };
        }
      }
    }
    return next(specifier, context);
  },
});
