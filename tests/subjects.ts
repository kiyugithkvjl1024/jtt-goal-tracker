/**
 * テスト対象の差し替え口（この1ファイルだけを直せば、本実装に対してテストを流せる）。
 *
 * - 現在は tests/mocks/impl/ のモック実装（「正しい実装の最小形」）を指している。
 * - 本実装ができたら、各 import を src/ のモジュールに向け直す（例：`../src/core/config.js`）。
 * - 型は tests/targets/ のインターフェース（詳細設計 8 章の写し）で受ける。モックの余分な関数は型の外になるので、
 *   テストは設計のインターフェースと、targets/proposed.ts（設計 8 章に後から足した関数。設計 8.10）だけを使う。
 */
import * as configImpl from './mocks/impl/core/config';
import * as dateUtilImpl from './mocks/impl/core/dateUtil';
import * as pathsImpl from './mocks/impl/core/paths';
import * as stateImpl from './mocks/impl/core/state';
import * as copilotRunnerImpl from './mocks/impl/copilot/copilotRunner';
import * as promptsImpl from './mocks/impl/copilot/prompts';
import * as textRulesImpl from './mocks/impl/copilot/textRules';
import * as dailyGenerateImpl from './mocks/impl/features/dailyGenerate';
import * as eveningImpl from './mocks/impl/features/evening';
import * as goalMappingImpl from './mocks/impl/features/goalMapping';
import * as goalsImportImpl from './mocks/impl/features/goalsImport';
import * as morningImpl from './mocks/impl/features/morning';
import * as periodReportImpl from './mocks/impl/features/periodReport';
import * as schedulerImpl from './mocks/impl/features/scheduler';
import * as stalledImpl from './mocks/impl/features/stalled';
import * as stuckDraftImpl from './mocks/impl/features/stuckDraft';
import * as weeklyAdviceImpl from './mocks/impl/features/weeklyAdvice';
import * as jiraServiceImpl from './mocks/impl/jira/jiraService';
import * as jiraConnectionImpl from './mocks/impl/jtt/jiraConnection';
import * as stopEventsImpl from './mocks/impl/jtt/stopEvents';
import * as dailyMdImpl from './mocks/impl/md/dailyMd';
import * as frontmatterImpl from './mocks/impl/md/frontmatter';
import * as goalsMdImpl from './mocks/impl/md/goalsMd';
import * as reportMdImpl from './mocks/impl/md/reportMd';
import * as weeklyMdImpl from './mocks/impl/md/weeklyMd';

import type { CoreConfigModule, CoreDateUtilModule, CorePathsModule, CoreStateModule } from './targets/core';
import type {
  DailyGenerateModule,
  EveningModule,
  GoalMappingModule,
  GoalsImportModule,
  MorningModule,
  PeriodReportModule,
  SchedulerModule,
  StalledModule,
  StuckDraftModule,
  WeeklyAdviceModule,
} from './targets/features';
import type {
  CopilotPromptsModule,
  CopilotRunnerModule,
  CopilotTextRulesModule,
  JiraServiceModule,
  JttJiraConnectionModule,
  JttStopEventsModule,
} from './targets/jtt-jira-copilot';
import type { MdDailyModule, MdFrontmatterModule, MdGoalsModule, MdReportModule, MdWeeklyModule } from './targets/md';
import type {
  DailyGenerateAddition,
  StopEventsReaderAddition,
  TextRulesAddition,
  WeeklyAdviceAddition,
  WeeklyValidateOptsAddition,
} from './targets/proposed';

// core
export const config: CoreConfigModule = configImpl;
export const paths: CorePathsModule = pathsImpl;
export const dateUtil: CoreDateUtilModule = dateUtilImpl;
export const state: CoreStateModule = stateImpl;

// md
export const frontmatter: MdFrontmatterModule = frontmatterImpl;
export const goalsMd: MdGoalsModule = goalsMdImpl;
export const dailyMd: MdDailyModule = dailyMdImpl;
export const weeklyMd: MdWeeklyModule = weeklyMdImpl;
export const reportMd: MdReportModule = reportMdImpl;

// jtt・jira・copilot
export const stopEvents: JttStopEventsModule & StopEventsReaderAddition = stopEventsImpl;
export const jiraConnection: JttJiraConnectionModule = jiraConnectionImpl;
export const jiraService: JiraServiceModule = jiraServiceImpl;
export const copilotRunner: CopilotRunnerModule = copilotRunnerImpl;
export const prompts: CopilotPromptsModule = promptsImpl;
export const textRules: CopilotTextRulesModule & TextRulesAddition = textRulesImpl;

// features
export const goalMapping: GoalMappingModule = goalMappingImpl;
export const morning: MorningModule = morningImpl;
export const stalled: StalledModule = stalledImpl;
export const goalsImport: GoalsImportModule = goalsImportImpl;
export const evening: EveningModule = eveningImpl;
export const stuckDraft: StuckDraftModule = stuckDraftImpl;
export const dailyGenerate: DailyGenerateModule & DailyGenerateAddition = dailyGenerateImpl;
export const scheduler: SchedulerModule = schedulerImpl;
export const weeklyAdvice: Omit<WeeklyAdviceModule, 'validateWeeklyOutput'> &
  WeeklyAdviceAddition & {
    validateWeeklyOutput(
      text: string,
      opts: WeeklyValidateOptsAddition,
    ): ReturnType<WeeklyAdviceModule['validateWeeklyOutput']>;
  } = weeklyAdviceImpl;
export const periodReport: PeriodReportModule = periodReportImpl;

/**
 * 同梱の既定プロンプトの読み出し（設計 2.1 の src/copilot/defaults/。copilot/prompts が公開する。設計 8.5）。
 * DEFAULT_PROMPT_FILES は α と β のすべてのファイル名（α だけは prompts.ALPHA_PROMPT_FILES）。
 */
export const readDefaultPrompt: (name: string) => string = promptsImpl.readDefaultPrompt;
export const DEFAULT_PROMPT_FILES: readonly string[] = promptsImpl.DEFAULT_PROMPT_FILES;
