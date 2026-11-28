/**
 * 詳細設計 8.5 jtt・jira・copilot のインターフェース（型と関数シグネチャだけ）。
 */
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import type {
  AppState,
  Config,
  CopilotRequest,
  CopilotResult,
  DailyDoc,
  DepsFs,
  JiraClientModule,
  JiraConnection,
  ReadOnlyJira,
  StopEvent,
  Ticket,
  Worklog,
} from './types';

/** jtt/stopEvents */
export interface JttStopEventsModule {
  parseStopEvents(text: string): { events: StopEvent[]; skipped: number };
  hasEveningTrigger(events: StopEvent[], today: string, showAfterMin: number): boolean;
  /** 3.1.2 の「読む条件」 */
  shouldCheckEvening(args: { now: Date; config: Config; state: AppState; todayDoc: DailyDoc | null }): boolean;
}

/** jtt/jiraConnection */
export interface JttJiraConnectionModule {
  /** 失敗時 JiraConfigError を投げる */
  loadConnection(args: { settingsPath: string | null; sharedModule: JiraClientModule }): Promise<JiraConnection>;
}

/** jira/jiraService */
export interface JiraServiceModule {
  /** getMyself・searchIssues・getIssueWorklogs だけを持つ */
  createReadOnlyJira(args: {
    settingsPath: string | null;
    sharedModule: JiraClientModule;
    timeoutMs?: number;
  }): Promise<ReadOnlyJira>;
  fetchInProgress(jira: ReadOnlyJira): Promise<Ticket[]>;
  /** 3.2.4 の絞り込み・並び */
  fetchMyWorklogsForDate(jira: ReadOnlyJira, date: string): Promise<Worklog[]>;
  /** 超えたら JiraError{kind:'timeout'} */
  withTimeout<T>(promise: Promise<T>, ms: number): Promise<T>;
}

/** 子プロセスの起動関数（child_process.spawn と同じ形。テストでは偽物を渡す） */
export type SpawnFn = (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

/**
 * runCopilot の依存（設計 8.5 の `{ getConfig, spawn, tmpRoot, loadPrompt, log }`）。
 * loadPrompt の戻り値は設計 8.5 のとおり `{ rulesText, templateText }`。
 */
export interface CopilotRunnerDeps {
  getConfig: () => Config;
  spawn: SpawnFn;
  /** `<os.tmpdir()>/goal-tracker-copilot`。呼び出しごとの作業フォルダはこの下に作る */
  tmpRoot: string;
  loadPrompt: (templateName: string) => Promise<{ rulesText: string; templateText: string }>;
  log: { write(event: string, fields: Record<string, unknown>): void };
}

/** copilot/copilotRunner */
export interface CopilotRunnerModule {
  buildCopilotArgs(args: { prompt: string; model: string | null }): string[];
  /** attachments は画像の絶対パスの配列 */
  runCopilot(req: CopilotRequest, deps: CopilotRunnerDeps): Promise<CopilotResult>;
  /** 仮案の打ち切り用 */
  startCopilot(req: CopilotRequest, deps: CopilotRunnerDeps): { promise: Promise<CopilotResult>; cancel(): void };
}

/** copilot/prompts（設計 8.5） */
export interface CopilotPromptsModule {
  /** 必須ルールの欠けを補ったルール＋空行＋テンプレート（設計 4.3・D-54） */
  composePrompt(rulesText: string, templateText: string, args: { input: string; attachments?: string[] }): string;
  /** 複製したファイル名。beta が false なら α の4ファイルだけ */
  ensureDefaultPrompts(promptsDir: string, fs: DepsFs, opts?: { beta: boolean }): Promise<string[]>;
  /** 既定 _rules.md の必須4行 */
  REQUIRED_RULE_LINES: readonly string[];
  ALPHA_PROMPT_FILES: readonly string[];
  BETA_PROMPT_FILES: readonly string[];
  /** 同梱の既定（src/copilot/defaults/<name>）の中身 */
  readDefaultPrompt(name: string): string;
}

/** copilot/textRules（設計 8.5） */
export interface CopilotTextRulesModule {
  TICKET_KEY_RE: RegExp;
  /** 重複除く、出現順 */
  extractTicketKeys(text: string): string[];
  containsForbidden(text: string, opts: { stuckDraft: boolean }): boolean;
  stripFences(text: string): string;
}
