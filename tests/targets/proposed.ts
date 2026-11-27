/**
 * 【設計にない関数】テスト設計 3.1 などで「関数として切り出す必要がある」とされたもの。
 *
 * 詳細設計 8 章のインターフェース一覧には載っていない。テストを書くために必要な最小限だけをここに置き、
 * 設計 8 章の写し（core.ts・md.ts・jtt-jira-copilot.ts・features.ts）とは分けている。
 * 本実装の前に、設計 8 章へ追記するか、別の形にするかを決めること。
 */
import type { Config, DailyDoc, Deps, StopEvent } from './types';

/**
 * features/dailyGenerate に追加を提案：「再生成」ボタンの表示条件（設計 5.2.4 の文章・IPC の showRetry）。
 * TC-DGN-09・TC-DGN-10 の「再生成の表示可を示す値」を確かめるために使う。
 * `generated: false`、「生データ」節あり、isCopilotAllowed('daily') の3つがそろうときだけ true。
 */
export interface DailyGenerateAddition {
  shouldShowRetry(args: { doc: DailyDoc; config: Config }): boolean;
}

/**
 * features/weeklyAdvice の validateWeeklyOutput の opts に `recordGoalIds` を足すことを提案。
 * 設計 8.8 の `{ goalIds, dates }` だけでは、TC-WAD-02 (c)「記録がない目標の候補は捨てる」を判定できない。
 * 省略時は goalIds のすべてに記録があるとみなす（設計のシグネチャとの互換を保つ）。
 */
export interface WeeklyValidateOptsAddition {
  goalIds: string[];
  dates: string[];
  recordGoalIds?: string[];
}

/**
 * copilot/textRules に追加を提案（テスト設計 3章 #5）：β の出力に足す禁止語。
 * - periodReport：達成・不足・%（要件 F8）
 * - weeklyAdvice：すべき（要件 F9。設計 4.9.2 の検証にもある）
 */
export interface TextRulesAddition {
  FORBIDDEN_REPORT_EXTRA: string[];
  FORBIDDEN_WEEKLY_EXTRA: string[];
  containsForbiddenFor(text: string, purpose: 'periodReport' | 'weeklyAdvice'): boolean;
}

/**
 * jtt/stopEvents に追加を提案：停止通知ファイルを読む部分（設計 3.1.2「ファイルがない・読めない」）。
 * 設計では main/scheduler 側の処理として文章でだけ書かれている。TC-STP-05 で使う。
 * 例外を外に出さない。ファイルがない・読めない場合は events [] を返す。
 */
export interface StopEventsReaderAddition {
  readStopEvents(path: string, fs: Deps['fs']): Promise<{ events: StopEvent[]; skipped: number }>;
}

/**
 * features/weeklyAdvice に追加を提案（テスト設計 3.1）。
 * - loadWeeklyCandidates：IPC `weekly:load` と 4.9.2 の導線判定の処理本体（曜日の条件は除く。曜日は TC-MAN-29）
 * - saveWeeklyDecision：IPC `weekly:decide` の処理本体
 */
export interface WeeklyAdviceAddition {
  loadWeeklyCandidates(deps: Deps): Promise<{
    candidates: { goalId: string; text: string; basis: string }[];
    noRecordGoals: string[];
    /** 曜日以外の導線の条件（許可・記録3日以上・生成成功）がそろったか */
    showEntry: boolean;
  }>;
  saveWeeklyDecision(
    decision: { goalId: string; text: string; basis: string; decision: 'adopt' | 'skip' },
    deps: Deps,
  ): Promise<{ ok: true }>;
}
