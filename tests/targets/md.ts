/**
 * 詳細設計 8.4 md のインターフェース（型と関数シグネチャだけ）。
 * md/* は純粋関数（ファイル I/O をしない。設計 1.4）。
 */
import type { DailyDoc, GoalsDoc, WorkItem } from './types';

export type FrontmatterValue = string | number | boolean;

/** md/frontmatter */
export interface MdFrontmatterModule {
  splitFrontmatter(text: string): { data: { [k: string]: FrontmatterValue }; body: string };
  /** キーは渡した順。値が undefined のキーは書かない */
  joinFrontmatter(data: { [k: string]: FrontmatterValue | undefined }, body: string): string;
}

/** md/goalsMd */
export interface MdGoalsModule {
  parseGoals(text: string): GoalsDoc;
  /** 2.3 の形式 */
  serializeGoals(doc: GoalsDoc): string;
}

/** md/dailyMd */
export interface MdDailyModule {
  parseDaily(text: string, dateFromFileName: string): DailyDoc;
  /** 2.4 の形式・節の順 */
  serializeDaily(doc: DailyDoc): string;
  emptyDaily(date: string): DailyDoc;
  hasRawSection(doc: DailyDoc): boolean;
}

// ---------------------------------------------------------------------------
// β
// ---------------------------------------------------------------------------

export interface WeeklyDoc {
  weekId: string;
  adopted: { goalId: string; text: string; basis: string; adoptedDate: string | null }[];
  skipped: { goalId: string; text: string }[];
}

export interface WeeklyDecision {
  goalId: string;
  text: string;
  basis: string;
  decision: 'adopt' | 'skip';
  /** 採用した日（YYYY-MM-DD） */
  date: string;
}

/** md/weeklyMd（β） */
export interface MdWeeklyModule {
  parseWeekly(text: string): WeeklyDoc;
  appendDecision(text: string | null, weekId: string, decision: WeeklyDecision): string;
}

/**
 * report の形（設計 8.4 は `{ from, to, generated, goals[], outside, commonLearnings }` とだけ書いている）。
 * goals[]・outside・commonLearnings の中身は、設計 4.9.1 の下書きの構成から組み立てた。
 */
export interface DatedText {
  date: string;
  text: string;
}

export interface ReportGoal {
  id: string;
  name: string;
  /** 前進の目印。空なら `（前進の目印: …）` の行を省略 */
  mark: string;
  /** AI の前進の要約。null は空欄 */
  summary: string | null;
  progress: DatedText[];
  highlights: DatedText[];
  work: WorkItem[];
}

export interface Report {
  from: string;
  to: string;
  generated: boolean;
  goals: ReportGoal[];
  outside: { highlights: DatedText[]; work: WorkItem[] };
  commonLearnings: { summary: string | null; items: DatedText[] };
}

/** md/reportMd（β） */
export interface MdReportModule {
  /** 4.9.1 の形式 */
  serializeReport(report: Report): string;
}
