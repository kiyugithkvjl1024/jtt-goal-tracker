/**
 * 設計 8 章の表に後から足した関数（R-20 で設計 8.5・8.7・8.8 に載せた。設計 8.10）。
 *
 * もとはテストを書くために「設計にない関数」として提案していたもの。設計に載せた後も、
 * 8 章の写し（core.ts・md.ts・jtt-jira-copilot.ts・features.ts）との差分が分かるよう、このファイルに分けて置いている。
 * インターフェースを変えるときは、設計 8 章とこのファイルを同時に直す。
 */
import type { Config, DailyDoc, Deps, Goal, StopEvent } from './types';

/**
 * features/dailyGenerate（設計 8.7）：「再生成」ボタンの表示条件（設計 5.2.4）。
 * `generated: false`、「生データ」節あり、AI に書かせる内容が残っている、isCopilotAllowed('daily') の4つがそろうときだけ true。
 */
export interface DailyGenerateAddition {
  shouldShowRetry(args: { doc: DailyDoc; goals: Goal[] | null; config: Config }): boolean;
}

/**
 * features/weeklyAdvice の validateWeeklyOutput の opts（設計 8.8）。
 * - recordGoalIds：記録のある目標（TC-WAD-02 (c)「記録がない目標の候補は捨てる」）。省略時は goalIds のすべてに記録があるとみなす
 * - records：日付ごとの「前進」「今日分かったこと」の記録。渡すと根拠の該当箇所がその記録にあるかも確かめる（設計 4.9.2・D-56）
 */
export interface WeeklyValidateOptsAddition {
  goalIds: string[];
  dates: string[];
  recordGoalIds?: string[];
  records?: { [date: string]: { progress: string[]; learnings: string[] } };
}

/**
 * copilot/textRules（設計 4.8・8.5）：β の出力（F8・F9）に足す禁止語。評価・指示の言い回しに絞る。
 */
export interface TextRulesAddition {
  FORBIDDEN_BETA_EXTRA: string[];
  containsForbiddenFor(text: string, purpose: 'periodReport' | 'weeklyAdvice'): boolean;
}

/**
 * jtt/stopEvents（設計 8.5）：停止通知ファイルを読む部分（設計 3.1.2「ファイルがない・読めない」）。TC-STP-05 で使う。
 * 例外を外に出さない。ファイルがない・読めない場合は events [] を返す。
 */
export interface StopEventsReaderAddition {
  readStopEvents(path: string, fs: Deps['fs']): Promise<{ events: StopEvent[]; skipped: number }>;
}

/**
 * features/weeklyAdvice（設計 8.8）。
 * - loadWeeklyCandidates：IPC `weekly:load` と 4.9.2 の導線判定の処理本体。showEntry は曜日以外の導線の条件（設計 8.8。
 *   記録日数と、state.json の weeklyEntryShownDate と当日の ISO 週の比較を含む。TC-WAD-10）。曜日の比較・state の書き込み・
 *   同じ週に裏の生成を起こさないことは main 側（TC-AGT-29。旧 TC-MAN-29）
 * - saveWeeklyDecision：IPC `weekly:decide` の処理本体。`weekly/<weekId>.md`（開いた週）に追記し、採用日は押した日
 */
export interface WeeklyAdviceAddition {
  loadWeeklyCandidates(deps: Deps): Promise<{
    /** 画面を開いた日の ISO 週 */
    weekId: string;
    candidates: { goalId: string; text: string; basis: string }[];
    noRecordGoals: string[];
    /** 曜日以外の導線の条件（許可・記録3日以上・生成成功）がそろったか */
    showEntry: boolean;
  }>;
  saveWeeklyDecision(
    decision: { weekId: string; goalId: string; text: string; basis: string; decision: 'adopt' | 'skip' },
    deps: Deps,
  ): Promise<{ ok: true }>;
}
