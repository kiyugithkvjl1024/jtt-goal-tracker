/**
 * 【モック実装】copilot/copilotRunner（設計 4.1・4.2）
 * 本実装 src/copilot/copilotRunner.js に置き換わる。
 *
 * 外部依存の扱い
 * - 子プロセス：deps.spawn（テストでは偽物。本実装では child_process.spawn を渡す）
 * - 作業フォルダ：deps.tmpRoot の下に node:fs で作って消す（設計 8.5 の依存に fs がないため。テストでは一時フォルダを渡す）
 *
 * 本実装との違いが出やすい箇所
 * - タイムアウト時のプロセスツリーの終了：設計は win32 で `taskkill /pid <pid> /T /F`、それ以外は `process.kill(-pid)`。
 *   モックは child.kill('SIGKILL') だけを呼ぶ。テスト（TC-CPL-04）は child.kill が呼ばれることで「終了処理が呼ばれた」とみなすので、
 *   本実装でも child.kill を併せて呼ぶか、テストの確かめ方を本実装に合わせて直すこと。
 */
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import type { CopilotRunnerDeps, CopilotRunnerModule } from '../../../targets/jtt-jira-copilot';
import type { CopilotRequest, CopilotResult } from '../../../targets/types';
import { isCopilotAllowed } from '../core/config';
import { composePrompt } from './prompts';

const LONG_PROMPT = 8000;

export function buildCopilotArgs({ prompt, model }: { prompt: string; model: string | null }): string[] {
  // C1 の確認結果と違う部分はこの関数だけを直す（設計 4.2）
  const args = ['-p', prompt];
  if (model) args.push('--model', model);
  return args;
}

function killTree(child: ChildProcess) {
  try {
    child.kill('SIGKILL');
  } catch {
    /* 既に終了している */
  }
}

async function run(
  req: CopilotRequest,
  deps: CopilotRunnerDeps,
  hooks: { onCancel?: () => void; cancelled?: boolean },
): Promise<CopilotResult> {
  const config = deps.getConfig();
  // 判定は1か所だけ。false なら子プロセスを起動しない（設計 4.1）
  if (!isCopilotAllowed(config, req.purpose)) {
    deps.log.write('copilot', { purpose: req.purpose, kind: 'disabled' });
    return { ok: false, kind: 'disabled' };
  }
  const workDir = join(deps.tmpRoot, randomUUID());
  await mkdir(workDir, { recursive: true });
  try {
    const names: string[] = [];
    for (const [i, a] of (req.attachments ?? []).entries()) {
      const name = `image${i + 1}${extname(a) || '.png'}`;
      await copyFile(a, join(workDir, name));
      names.push(name);
    }
    const { rulesText, templateText } = await deps.loadPrompt(req.templateName);
    let prompt = composePrompt(rulesText, templateText, { input: req.input, attachments: names });
    if (prompt.length > LONG_PROMPT) {
      await writeFile(join(workDir, 'input.md'), req.input, 'utf8');
      prompt = composePrompt(rulesText, templateText, { input: '作業フォルダの input.md の内容', attachments: names });
    }
    if (hooks.cancelled) return { ok: false, kind: 'exit' };
    const args = buildCopilotArgs({ prompt, model: config.copilot.model });

    const result = await new Promise<CopilotResult & { code?: number | null }>((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = (r: CopilotResult & { code?: number | null }) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(r);
      };
      let child: ChildProcess;
      try {
        child = deps.spawn(config.copilot.command, args, {
          cwd: workDir,
          shell: false,
          windowsHide: true,
          env: process.env,
          detached: process.platform !== 'win32',
          stdio: ['ignore', 'pipe', 'pipe'], // 標準入力は使わない
        });
      } catch {
        done({ ok: false, kind: 'exit' });
        return;
      }
      const dec = new StringDecoder('utf8');
      let out = '';
      child.stdout?.on('data', (d: Buffer | string) => (out += typeof d === 'string' ? d : dec.write(d)));
      child.stderr?.on('data', () => {
        /* 内容はログに書かない */
      });
      child.on('error', () => done({ ok: false, kind: 'exit' })); // ENOENT を含む
      child.on('close', (code: number | null) => {
        out += dec.end();
        if (code !== 0) done({ ok: false, kind: 'exit', code });
        else if (!out.trim()) done({ ok: false, kind: 'empty', code });
        else done({ ok: true, text: out.trim(), code });
      });
      timer = setTimeout(() => {
        killTree(child);
        done({ ok: false, kind: 'timeout' });
      }, config.copilot.timeoutSec * 1000);
      hooks.onCancel = () => {
        killTree(child);
        done({ ok: false, kind: 'exit' });
      };
    });
    // ログには種別・終了コードだけを書く（D-52）
    deps.log.write('copilot', { purpose: req.purpose, kind: result.ok ? 'ok' : result.kind, code: result.code ?? null });
    return result.ok ? { ok: true, text: result.text } : { ok: false, kind: result.kind };
  } catch {
    return { ok: false, kind: 'exit' };
  } finally {
    // 成否にかかわらず作業フォルダを丸ごと消す（設計 4.2）
    await rm(workDir, { recursive: true, force: true });
  }
}

export function runCopilot(req: CopilotRequest, deps: CopilotRunnerDeps): Promise<CopilotResult> {
  return run(req, deps, {});
}

export function startCopilot(
  req: CopilotRequest,
  deps: CopilotRunnerDeps,
): { promise: Promise<CopilotResult>; cancel(): void } {
  const hooks: { onCancel?: () => void; cancelled?: boolean } = {};
  const promise = run(req, deps, hooks);
  return {
    promise,
    cancel() {
      hooks.cancelled = true;
      hooks.onCancel?.();
    },
  };
}

const _check: CopilotRunnerModule = { buildCopilotArgs, runCopilot, startCopilot };
void _check;
