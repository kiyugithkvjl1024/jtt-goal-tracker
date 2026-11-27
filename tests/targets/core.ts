/**
 * 詳細設計 8.3 core のインターフェース（型と関数シグネチャだけ）。
 */
import type { AppState, Config, CopilotPurpose, Paths } from './types';

/** core/config */
export interface CoreConfigModule {
  /** 2.2 の既定値オブジェクト */
  DEFAULT_CONFIG: Config;
  /** 既定値とのマージと検証 */
  normalizeConfig(raw: unknown): { config: Config; warnings: string[] };
  isCopilotAllowed(config: Config, purpose: CopilotPurpose): boolean;
}

/** core/paths */
export interface CorePathsModule {
  resolvePaths(base: { userData: string; documents: string; appData: string; config: Config }): Paths;
  /** date: YYYY-MM-DD */
  dailyFile(paths: Paths, date: string): string;
  /** weekId: YYYY-Www */
  weeklyFile(paths: Paths, weekId: string): string;
  /**
   * 設計 0.2 C2・3.1・3.3 の定数（8.3 の表には載っていないが、paths が使う）。
   * 値は C2 の確認で確定する。
   */
  JTT_APP_DIR_NAME: string;
}

/** core/dateUtil */
export interface CoreDateUtilModule {
  /** YYYY-MM-DD（ローカル） */
  toDateStr(date: Date): string;
  addDays(dateStr: string, n: number): string;
  isBusinessDay(dateStr: string): boolean;
  /** 当日を含まず、新しい順 */
  businessDaysBefore(dateStr: string, n: number): string[];
  /** YYYY-Www */
  isoWeekId(dateStr: string): string;
  /** 月曜・日曜の日付 */
  isoWeekRange(weekId: string): { start: string; end: string };
  prevWeekId(weekId: string, n: number): string;
  /** 0:00 からの分 */
  parseHHMM(text: string, fallback: string): number;
  /** 小数1桁に四捨五入 */
  secondsToHours(seconds: number): number;
  /** 例 `1.5h` */
  formatHours(hours: number): string;
}

/** core/state */
export interface CoreStateModule {
  parseState(text: string): AppState;
  serializeState(state: AppState): string;
}
