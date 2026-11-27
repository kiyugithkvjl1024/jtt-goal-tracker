/**
 * 【モック実装】jtt/jiraConnection（設計 3.3）
 * 本実装 src/jtt/jiraConnection.js に置き換わる。
 * 共有モジュールの readJiraConnection() を呼ぶだけの薄い層。JTT の設定ファイルの形式を知らない。
 * 接続設定のうち baseUrl・auth だけを扱う。書き込みをしない。
 */
import type { JttJiraConnectionModule } from '../../../targets/jtt-jira-copilot';
import type { JiraClientModule, JiraConnection } from '../../../targets/types';

export async function loadConnection({
  settingsPath,
  sharedModule,
}: {
  settingsPath: string | null;
  sharedModule: JiraClientModule;
}): Promise<JiraConnection> {
  // JiraConfigError はそのまま呼び出し元へ伝える（設計 3.3.3）
  const c = await sharedModule.readJiraConnection({ settingsPath });
  return { baseUrl: c.baseUrl, auth: c.auth };
}

const _check: JttJiraConnectionModule = { loadConnection };
void _check;
