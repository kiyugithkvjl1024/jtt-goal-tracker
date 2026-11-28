/**
 * 詳細設計 8.6・8.7・8.8 features のインターフェース（型と関数シグネチャだけ）。
 */
import type {
  AppState,
  Candidate,
  Config,
  DailyDoc,
  Deps,
  EveningAnswers,
  Goal,
  GoalsDoc,
  Highlight,
  HighlightCandidate,
  MorningView,
  Stuck,
  Ticket,
  Worklog,
  StopEvent,
} from './types';
import type { Report } from './md';

// ---------------------------------------------------------------------------
// 8.6 features（朝・目標）
// ---------------------------------------------------------------------------

/** features/goalMapping */
export interface GoalMappingModule {
  /** 目標 ID、goals の順 */
  mapTicketToGoals(ticket: { key: string; summary: string }, goals: Goal[]): string[];
  mapTextToGoals(text: string, goals: Goal[]): string[];
  goalsForHighlight(highlight: Highlight, goals: Goal[]): string[];
}

/** features/morning */
export interface MorningModule {
  /** 前日の日付が dailyDates にあればそれ。なければ null（D-38） */
  findPreviousDaily(today: string, dailyDates: string[]): string | null;
  buildMorningView(args: {
    today: string;
    prevDoc: DailyDoc | null;
    goalsDoc: GoalsDoc | null;
    recentDocs: DailyDoc[];
  }): MorningView;
  /** 最大3件。inProgress は Jira 失敗時 null */
  buildTodayCandidates(args: {
    ifThens: string[];
    weeklyCandidate: { goalId: string; text: string } | null;
    inProgress: Ticket[] | null;
    goals: Goal[] | null;
  }): Candidate[];
  /** 書く内容がなければ null */
  applyMorningCommit(
    doc: DailyDoc | null,
    args: { date: string; selected: string[]; rewrites: { original: string; text: string }[] },
  ): DailyDoc | null;
  /** 当日の daily md を読み、applyMorningCommit の結果を dataDir に保存する（IPC morning:commit の本体。5.1.6） */
  commitMorning(
    args: { selected: string[]; rewrites: { original: string; text: string }[] },
    deps: Deps,
  ): Promise<{ ok: true } | { ok: false }>;
}

/** features/stalled */
export interface StalledModule {
  findStalledGoals(args: {
    today: string;
    goals: Goal[];
    docsByDate: { [date: string]: DailyDoc };
    days: number;
  }): { goalId: string; name: string }[];
}

/** features/goalsImport */
export interface GoalsImportModule {
  parseExtractedGoals(text: string): { ok: true; goals: { name: string; why: string }[] } | { ok: false };
  /** 2.3 の形式。目印・関連・メモは空、状態 active */
  buildDraftText(extracted: { name: string; why: string }[], today: string): string;
  checkConfirmable(args: {
    goalsExists: boolean;
    draftText: string | null;
  }): { ok: true } | { ok: false; reason: 'exists' | 'invalid' | 'missing' };
  extractGoals(imagePaths: string[], deps: Deps): Promise<{ ok: true } | { ok: false; reason: 'disabled' | 'failed' }>;
}

// ---------------------------------------------------------------------------
// 8.7 features（夕）
// ---------------------------------------------------------------------------

export type StuckAction = 'asIs' | 'edit' | 'delete' | 'free' | 'skip';

/** features/evening */
export interface EveningModule {
  /** 5.2.2 の固定3件 */
  IF_THEN_SITUATIONS: readonly string[];
  /** 最大5件（hours 降順） */
  buildHighlightCandidates(worklogs: Worklog[] | null, goals: Goal[] | null): HighlightCandidate[];
  /** 最大3件 */
  buildActionCandidates(morningCandidates: string[], worklogs: Worklog[] | null): string[];
  /** `もし<状況>なら、<一手>` */
  formatIfThen(situation: string, action: string): string;
  /** D-44 の規則 */
  resolveStuckAnswer(args: {
    draftText: string | null;
    action: StuckAction;
    editedText?: string;
    freeText?: string;
  }): Stuck | null;
  /** 2.4.4 の追記規則。書く内容がなければ null。worklogs は Jira 失敗時 null */
  mergeSession(
    doc: DailyDoc | null,
    answers: EveningAnswers,
    args: { date: string; worklogs: Worklog[] | null },
  ): DailyDoc | null;
  /** 前進は null。goals が null なら全件「目標外」 */
  buildResults(raw: DailyDoc['raw'], goals: Goal[] | null, worklogs: Worklog[] | null): DailyDoc['results'];
  shouldAutoShow(args: {
    now: Date;
    config: Config;
    state: AppState;
    todayDoc: DailyDoc | null;
    events: StopEvent[];
  }): boolean;
}

/** features/stuckDraft */
export interface StuckDraftModule {
  /** recentDocs は当日より前の daily md（何件でもよい）。日付が前日・前々日のものだけを使う（4.6.1）。最大3件 */
  selectEligibleTickets(worklogs: Worklog[] | null, recentDocs: DailyDoc[], todayDoc: DailyDoc | null, today: string): Worklog[];
  /** 4.6.2 */
  buildStuckInput(eligible: Worklog[]): string;
  validateStuckDraft(text: string, eligibleKeys: string[]): { ok: true; text: string; keys: string[] } | { ok: false };
  startStuckDraft(
    eligible: Worklog[],
    deps: Deps,
  ): { promise: Promise<{ text: string; keys: string[] } | null>; cancel(): void };
}

/** features/dailyGenerate */
export interface DailyGenerateModule {
  /** null＝AI 不要。aiStuck は言い換えさせる詰まり（「仮案そのまま」は inputText に言い換えない回答として入り、aiStuck には入らない。D-27） */
  buildDailyInput(args: {
    raw: DailyDoc['raw'];
    goals: Goal[] | null;
    worklogs: Worklog[] | null;
  }): { inputText: string; targetGoalIds: string[]; aiStuck: Stuck[]; allowedKeys: string[] } | null;
  validateDailyOutput(
    text: string,
    opts: { targetGoalIds: string[]; aiStuckCount: number; allowedKeys: string[] },
  ): { ok: true; progressByGoal: { [id: string]: string }; learnings: string[] } | { ok: false };
  /** 4.5.5 */
  composeDaily(
    doc: DailyDoc,
    generatedParts: { progressByGoal: { [id: string]: string }; learnings: string[] } | null,
  ): DailyDoc;
  /**
   * 5.2.5 手順1〜4。needsAi は保存に成功し、AI を呼ぶ場合だけ true。
   * sessionStuck は generateDaily にそのまま渡す詰まり（常に配列）。前回までの生成が済んでいない日は生データの詰まり全部（2.4.4）
   */
  submitEvening(
    answers: EveningAnswers,
    worklogs: Worklog[] | null,
    deps: Deps,
  ): Promise<{ doc: DailyDoc | null; savedTo: string | null; needsAi: boolean; sessionStuck: Stuck[] }>;
  /** 5.2.5 手順5。sessionStuck は submitEvening が返したもの（既存の行を残して足す）。省略すると再生成（2.4.4 の「再生成」の範囲） */
  generateDaily(
    date: string,
    worklogs: Worklog[] | null,
    deps: Deps,
    sessionStuck?: Stuck[],
  ): Promise<{ generated: boolean; markdown: string }>;
}

/** tick＝scheduler の1分ごとの処理（設計 5.1.1） */
export type MorningTrigger = 'startup' | 'resume' | 'unlock' | 'tick';

/** features/scheduler */
export interface SchedulerModule {
  shouldNotifyMorning(args: {
    now: Date;
    config: Config;
    state: AppState;
    idleSec: number;
    trigger: MorningTrigger;
  }): boolean;
}

// ---------------------------------------------------------------------------
// 8.8 features（β）
// ---------------------------------------------------------------------------

/** features/weeklyAdvice */
export interface WeeklyAdviceModule {
  pickWeeklyCandidateForMorning(today: string, weeklyTexts: { [weekId: string]: string }): { goalId: string; text: string } | null;
  /** 前進か今日分かったことがある日数 */
  countRecordDays(docs: DailyDoc[]): number;
  /** 4.4 の範囲。仮案そのままの日の今日分かったことを除く */
  buildWeeklyInput(args: { goals: Goal[]; docs: DailyDoc[] }): string;
  /** opts の recordGoalIds・records は proposed.ts の WeeklyValidateOptsAddition（設計 8.8） */
  validateWeeklyOutput(
    text: string,
    opts: { goalIds: string[]; dates: string[] },
  ): { ok: true; candidates: { goalId: string; text: string; basis: string }[] } | { ok: false };
}

/** features/periodReport */
export interface PeriodReportModule {
  validateRange(args: { from: string; to: string; today: string; maxMonths: number }): boolean;
  /** AI なしの並び */
  collectReport(args: { from: string; to: string; goals: Goal[]; docs: DailyDoc[] }): Report;
  /** 4.4 の範囲 */
  buildReportInput(report: Report, goals: Goal[], docs: DailyDoc[]): string;
  validateReportOutput(
    text: string,
    opts: { goalIds: string[]; goalsWithProgress: string[]; allowedKeys: string[] },
  ): { ok: true; progressSummary: { [id: string]: string }; commonSummary: string } | { ok: false };
}
