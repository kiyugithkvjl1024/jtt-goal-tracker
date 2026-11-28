/**
 * 【静的検査用の代役】main/ipc（設計 1.6）
 * 本実装 src/main/ipc.js に置き換わる。TC-STA-05・TC-STA-08 がチャネル名と import を調べる。
 * 処理は features に委譲するだけ（設計 1.3）。Electron の ipcMain の代わりに `handle` を持つ引数を受け取る。
 */
import type { Deps, EveningAnswers } from '../../../targets/types';
import { dailyFile } from '../core/paths';
import { toDateStr } from '../core/dateUtil';
import { parseDaily, serializeDaily } from '../md/dailyMd';
import { parseGoals } from '../md/goalsMd';
import { generateDaily, submitEvening } from '../features/dailyGenerate';
import { extractGoals } from '../features/goalsImport';
import { buildMorningView, buildTodayCandidates, commitMorning } from '../features/morning';

type Handler = (args: unknown) => Promise<unknown>;

export function registerIpc(ipc: { handle(channel: string, fn: Handler): void }, deps: Deps): void {
  const today = () => toDateStr(deps.clock.now());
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
  // 保存は features/morning の commitMorning（失敗したら { ok: false }。設計 5.1.6）
  ipc.handle('morning:commit', async (args) => commitMorning(args as { selected: string[]; rewrites: { original: string; text: string }[] }, deps));

  // ---- 夕 ----
  ipc.handle('evening:submit', async (args) => {
    const r = await submitEvening(args as EveningAnswers, null, deps);
    // 保存に成功し AI を呼ぶ場合だけ、待たずに裏で生成する。sessionStuck はそのまま渡す（5.2.5 手順5・D-49）
    if (r.needsAi) void generateDaily(today(), null, deps, r.sessionStuck);
    // 保存に失敗しても、保存しようとした md のテキストを返す（結果画面に表示したままにする。E15）
    return { ok: r.savedTo !== null, markdown: r.doc ? serializeDaily(r.doc) : '' };
  });
  ipc.handle('daily:list', async () =>
    (await deps.fs.list(deps.paths.dailyDir))
      .map((n) => /^(\d{4}-\d{2}-\d{2})\.md$/.exec(n)?.[1])
      .filter((d): d is string => !!d)
      .sort()
      .reverse(),
  );
  ipc.handle('daily:show', async (args) => {
    const { date } = args as { date: string };
    const t = await deps.fs.readText(dailyFile(deps.paths, date));
    return t === null ? null : { markdown: t, generated: parseDaily(t, date).generated };
  });
  // 当日以外の日も再生成できる（Jira を取り直さず、生データの worklog を使う。D-53・D-29）
  ipc.handle('daily:regenerate', async (args) => generateDaily((args as { date: string }).date, null, deps));

  // ---- F1 ----
  ipc.handle('goals:extract', async (args) => extractGoals((args as { imagePaths: string[] }).imagePaths, deps));
}
