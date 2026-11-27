/**
 * 【静的検査用の代役】main/ipc（設計 1.6）
 * 本実装 src/main/ipc.js に置き換わる。TC-STA-05・TC-STA-08 がチャネル名と処理の中身を文字列として調べる。
 * 処理は features に委譲するだけ（設計 1.3）。Electron の ipcMain の代わりに `handle` を持つ引数を受け取る。
 */
import type { Deps, EveningAnswers } from '../../../targets/types';
import { dailyFile } from '../core/paths';
import { parseDaily, serializeDaily } from '../md/dailyMd';
import { parseGoals } from '../md/goalsMd';
import { generateDaily, submitEvening } from '../features/dailyGenerate';
import { extractGoals } from '../features/goalsImport';
import { applyMorningCommit, buildMorningView, buildTodayCandidates } from '../features/morning';
import { toDateStr } from '../core/dateUtil';

type Handler = (args: unknown) => Promise<unknown>;

export function registerIpc(ipc: { handle(channel: string, fn: Handler): void }, deps: Deps): void {
  const today = () => toDateStr(deps.clock.now());
  const readDoc = async (date: string) => {
    const t = await deps.fs.readText(dailyFile(deps.paths, date));
    return t === null ? null : parseDaily(t, date);
  };
  const readGoals = async () => {
    const t = await deps.fs.readText(deps.paths.goalsFile);
    return t === null ? null : parseGoals(t);
  };

  // ---- 朝（Copilot を使わない。TC-STA-05）----
  ipc.handle('morning:load', async () =>
    buildMorningView({ today: today(), prevDoc: null, goalsDoc: await readGoals(), recentDocs: [] }),
  );
  ipc.handle('morning:loadCandidates', async (args) => {
    const { ifThens } = args as { ifThens: string[] };
    const goalsDoc = await readGoals();
    return { candidates: buildTodayCandidates({ ifThens, weeklyCandidate: null, inProgress: null, goals: goalsDoc?.goals ?? null }), jiraFailed: false };
  });
  ipc.handle('morning:commit', async (args) => {
    const { selected, rewrites } = args as { selected: string[]; rewrites: { original: string; text: string }[] };
    const doc = applyMorningCommit(await readDoc(today()), { date: today(), selected, rewrites });
    if (doc) await deps.fs.writeText(dailyFile(deps.paths, today()), serializeDaily(doc)); // 書く内容がなければファイルも作らない
    return { ok: true };
  });

  // ---- 夕 ----
  ipc.handle('evening:submit', async (args) => {
    const r = await submitEvening(args as EveningAnswers, null, deps);
    return r.savedTo ? { ok: true, markdown: '' } : { ok: false, savedTo: '' };
  });
  ipc.handle('daily:regenerate', async (args) => generateDaily((args as { date: string }).date, null, deps));

  // ---- F1 ----
  ipc.handle('goals:extract', async (args) => extractGoals((args as { imagePaths: string[] }).imagePaths, deps));
}
