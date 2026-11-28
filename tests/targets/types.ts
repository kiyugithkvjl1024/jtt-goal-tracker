/**
 * 詳細設計 8.1・8.2・8.7 の型（JSDoc）を TypeScript に写したもの。
 * 実装本体は書かない。型だけを置く。
 *
 * 写し方の決まり
 * - 8.2 に書かれた型は、フィールド名・型・null 可否を設計のとおりにする。
 * - 8.2 に書かれていない型（Config・Paths・JiraConnection など）は、設計の該当節（2.2・8.3・3.2.2 など）から組み立てた。
 *   その場合は型の上に「設計 x.x から」と出典を書く。
 */

// ---------------------------------------------------------------------------
// 8.2 主な型
// ---------------------------------------------------------------------------

export type GoalStatus = 'active' | 'paused';

export interface Goal {
  id: string;
  name: string;
  why: string;
  mark: string;
  status: GoalStatus;
  related: string[];
  memo: string;
}

export interface GoalsDoc {
  version: number;
  updated: string | null;
  goals: Goal[];
  warnings: string[];
}

export interface Worklog {
  key: string;
  summary: string;
  estimateHours: number | null;
  hours: number;
}

export interface Ticket {
  key: string;
  summary: string;
  estimateHours: number | null;
  spentHours: number | null;
}

export interface WorkItem {
  key: string;
  hours: number;
}

export interface Highlight {
  text: string;
  goalId: string | null;
}

export type StuckOrigin = 'self' | 'draftAsIs' | 'draftEdited';

export interface Stuck {
  text: string;
  origin: StuckOrigin;
}

export interface DailyGoalResult {
  id: string;
  name: string;
  progress: string | null;
  work: WorkItem[];
}

export interface DailyResults {
  goals: DailyGoalResult[];
  outside: WorkItem[];
}

export interface DailyRaw {
  highlights: Highlight[];
  stuck: Stuck[];
  worklog: WorkItem[];
}

export interface DailyDoc {
  date: string;
  generated: boolean;
  stuckDraftKeys: string[];
  morning: { candidates: string[]; ifThenRewrites: string[] };
  results: DailyResults;
  learnings: string[];
  ifThens: string[];
  raw: DailyRaw;
  extraSections: { heading: string; body: string }[];
}

export type CandidateSource = 'ifThen' | 'weekly' | 'ticket' | 'goal';

export interface Candidate {
  text: string;
  source: CandidateSource;
  goalIds: string[];
}

export type CopilotFailureKind = 'disabled' | 'timeout' | 'exit' | 'empty';

export type CopilotResult = { ok: true; text: string } | { ok: false; kind: CopilotFailureKind };

export interface StopEvent {
  at: Date;
}

// ---------------------------------------------------------------------------
// 設計 2.2 から：config.json
// ---------------------------------------------------------------------------

/** 設計 4.1 の purpose */
export type CopilotPurpose = 'goalsExtract' | 'stuckDraft' | 'daily' | 'periodReport' | 'weeklyAdvice';

export type WeekDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface Config {
  dataDir: string | null;
  copilot: {
    enabled: boolean;
    command: string;
    model: string | null;
    timeoutSec: number;
    betaApproved: { periodReport: boolean; weeklyAdvice: boolean };
  };
  morning: { notify: boolean };
  evening: { showAfter: string };
  stalledGoalDays: number;
  jtt: { stopEventsFile: string | null; sharedSettings: string | null };
  beta: {
    periodReport: { maxMonths: number };
    weeklyAdvice: { day: WeekDay };
  };
}

// ---------------------------------------------------------------------------
// 設計 8.3 core/paths から：Paths
// ---------------------------------------------------------------------------

export interface Paths {
  configFile: string;
  stateFile: string;
  logFile: string;
  dataDir: string;
  goalsFile: string;
  goalsDraftFile: string;
  dailyDir: string;
  promptsDir: string;
  weeklyDir: string;
  reportsDir: string;
  stopEventsFile: string;
}

// ---------------------------------------------------------------------------
// 設計 2.6 から：state.json
// ---------------------------------------------------------------------------

export interface AppState {
  morningNotifiedDate: string | null;
  eveningAutoShownDate: string | null;
  /** （β）F9 の導線を出した日（設計 2.6・D-56）。α では書かない */
  weeklyEntryShownDate?: string | null;
}

// ---------------------------------------------------------------------------
// 設計 3.2.2 から：共有モジュール @jtt/jira-client
// ---------------------------------------------------------------------------

/** auth の中身は JTT の現行形式のまま。新ツールは中身を見ない */
export interface JiraConnection {
  baseUrl: string;
  auth: object;
}

export interface JiraSearchQuery {
  jql: string;
  fields: string[];
  maxResults: number;
}

export interface JiraIssue {
  key: string;
  fields: Record<string, unknown>;
}

export interface JiraWorklogEntry {
  authorAccountId: string;
  started: string;
  timeSpentSeconds: number;
}

export interface JiraWorklogRange {
  /** epoch ミリ秒 */
  startedAfter: number;
  /** epoch ミリ秒 */
  startedBefore: number;
}

/** 新ツールが使う読み取りの3メソッド（設計 3.2.2） */
export interface ReadOnlyJira {
  getMyself(): Promise<{ accountId: string }>;
  searchIssues(query: JiraSearchQuery): Promise<JiraIssue[]>;
  getIssueWorklogs(issueKey: string, range: JiraWorklogRange): Promise<JiraWorklogEntry[]>;
}

/** 共有モジュールのクライアント。JTT が使う書き込み系も持っている（新ツールは呼ばない） */
export interface JiraClient extends ReadOnlyJira {
  [writeMethod: string]: unknown;
}

export interface JiraClientModule {
  readJiraConnection(opts: { settingsPath?: string | null }): Promise<JiraConnection>;
  createJiraClient(connection: JiraConnection, opts: { timeoutMs?: number }): JiraClient;
}

export type JiraErrorKind = 'auth' | 'network' | 'timeout' | 'http';

export interface JiraError extends Error {
  name: 'JiraError';
  kind: JiraErrorKind;
  status?: number;
}

export type JiraConfigErrorCode = 'not_found' | 'unreadable' | 'invalid';

export interface JiraConfigError extends Error {
  name: 'JiraConfigError';
  code: JiraConfigErrorCode;
}

// ---------------------------------------------------------------------------
// 設計 8.1 Deps
// ---------------------------------------------------------------------------

/** runCopilot の要求（設計 8.5） */
export interface CopilotRequest {
  purpose: CopilotPurpose;
  templateName: string;
  input: string;
  /** 画像の絶対パスの配列 */
  attachments?: string[];
}

export interface DepsFs {
  /** ない場合 null */
  readText(path: string): Promise<string | null>;
  /** atomicWrite */
  writeText(path: string, text: string): Promise<void>;
  list(dir: string): Promise<string[]>;
  stat(path: string): Promise<{ mtimeMs: number; size: number } | null>;
  rename(from: string, to: string): Promise<void>;
  exists(path: string): Promise<boolean>;
}

export interface Deps {
  clock: { now(): Date };
  fs: DepsFs;
  getConfig: () => Config;
  /** core/paths.js の戻り値 */
  paths: Paths;
  /** 失敗時は JiraError / JiraConfigError を投げる */
  openJira: () => Promise<ReadOnlyJira>;
  runCopilot: (req: CopilotRequest) => Promise<CopilotResult>;
  /** 打ち切れる呼び出し（copilotRunner.startCopilot を包む）。cancel で子プロセスも終了させる（設計 8.1） */
  startCopilot: (req: CopilotRequest) => { promise: Promise<CopilotResult>; cancel(): void };
  log: { write(event: string, fields: Record<string, unknown>): void };
}

// ---------------------------------------------------------------------------
// 設計 8.7 features（夕）の型
// ---------------------------------------------------------------------------

export interface HighlightCandidate {
  key: string;
  summary: string;
  hours: number;
  marks: { goalId: string; mark: string }[];
}

export interface EveningView {
  date: string;
  worklogs: Worklog[];
  jiraFailed: boolean;
  goalsMissing: boolean;
  highlightCandidates: HighlightCandidate[];
  actionCandidates: string[];
  situations: string[];
  goals: { id: string; name: string }[];
}

export interface EveningAnswers {
  /** 0件可 */
  highlights: Highlight[];
  stuck: Stuck | null;
  ifThen: { situation: string; action: string } | null;
  /** Q2 で仮案を表示した場合のキー（採否を問わない） */
  shownDraftKeys: string[];
}

// ---------------------------------------------------------------------------
// 設計 8.6 features（朝）の型
// ---------------------------------------------------------------------------

export interface MorningView {
  prevDate: string | null;
  progress: { goalId: string; name: string; why: string; text: string }[];
  highlights: string[];
  ifThens: string[];
  stalled: { goalId: string; name: string }[];
  goalsMissing: boolean;
}
