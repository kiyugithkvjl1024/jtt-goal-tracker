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
 * loadPrompt の形は設計に書かれていないため、4.3 の「_rules.md + 用途のテンプレート」から定めた。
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

/** copilot/prompts */
export interface CopilotPromptsModule {
  composePrompt(rulesText: string, templateText: string, args: { input: string; attachments?: string[] }): string;
  /** 複製したファイル名 */
  ensureDefaultPrompts(promptsDir: string, fs: DepsFs): Promise<string[]>;
}

/** copilot/textRules */
export interface CopilotTextRulesModule {
  TICKET_KEY_RE: RegExp;
  /** 重複除く、出現順 */
  extractTicketKeys(text: string): string[];
  containsForbidden(text: string, opts: { stuckDraft: boolean }): boolean;
  stripFences(text: string): string;
}
