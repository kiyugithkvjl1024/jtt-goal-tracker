/**
 * 【モック実装】core/paths（設計 2.1・8.3）
 * 本実装 src/core/paths.js に置き換わる。
 */
import { join } from 'node:path';
import type { CorePathsModule } from '../../../targets/core';
import type { Config, Paths } from '../../../targets/types';

/**
 * 設計 0.2 C2：JTT の userData のフォルダ名。値は C2 の確認で確定する（ここは仮の値）。
 * 注意：TC-STA-07 は src に、別製品（TC-STA-07 の禁止語）の名前を禁じている。
 * JTT の実際のフォルダ名がその禁止語を含む場合は、TC-STA-07 の対象から外す手当て（例：この定数だけ config から読む）が要る。
 */
export const JTT_APP_DIR_NAME = 'jtt-app';

export function resolvePaths({
  userData,
  documents,
  appData,
  config,
}: {
  userData: string;
  documents: string;
  appData: string;
  config: Config;
}): Paths {
  const dataDir = config.dataDir ? config.dataDir : join(documents, 'goal-tracker');
  return {
    configFile: join(userData, 'config.json'),
    stateFile: join(userData, 'state.json'),
    logFile: join(userData, 'logs', 'app.log'),
    unsavedDir: join(userData, 'unsaved'),
    dataDir,
    goalsFile: join(dataDir, 'goals.md'),
    goalsDraftFile: join(dataDir, 'goals.draft.md'),
    dailyDir: join(dataDir, 'daily'),
    promptsDir: join(dataDir, 'prompts'),
    weeklyDir: join(dataDir, 'weekly'),
    reportsDir: join(dataDir, 'reports'),
    stopEventsFile: config.jtt.stopEventsFile
      ? config.jtt.stopEventsFile
      : join(appData, JTT_APP_DIR_NAME, 'stop-events.jsonl'),
  };
}

export function dailyFile(paths: Paths, date: string): string {
  return join(paths.dailyDir, `${date}.md`);
}

export function weeklyFile(paths: Paths, weekId: string): string {
  return join(paths.weeklyDir, `${weekId}.md`);
}

const _check: CorePathsModule = { resolvePaths, dailyFile, weeklyFile, JTT_APP_DIR_NAME };
void _check;
