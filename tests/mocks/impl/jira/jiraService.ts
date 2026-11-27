/**
 * 【モック実装】jira/jiraService（設計 3.2.3・3.2.4）
 * 本実装 src/jira/jiraService.js に置き換わる。
 * 独自の HTTP 処理を持たない。書き込み系のメソッドを外に出さない。
 */
import type { JiraServiceModule } from '../../../targets/jtt-jira-copilot';
import type { JiraClientModule, JiraError, ReadOnlyJira, Ticket, Worklog } from '../../../targets/types';
import { addDays, secondsToHours, toDateStr } from '../core/dateUtil';
import { loadConnection } from '../jtt/jiraConnection';

export async function createReadOnlyJira({
  settingsPath,
  sharedModule,
  timeoutMs,
}: {
  settingsPath: string | null;
  sharedModule: JiraClientModule;
  timeoutMs?: number;
}): Promise<ReadOnlyJira> {
  // 接続設定は取得のたびに読み直し、メモリにだけ持つ（設計 3.2.3）
  const connection = await loadConnection({ settingsPath, sharedModule });
  const client = sharedModule.createJiraClient(connection, { timeoutMs: timeoutMs ?? 8000 });
  return Object.freeze({
    getMyself: () => client.getMyself(),
    searchIssues: (q) => client.searchIssues(q),
    getIssueWorklogs: (key, range) => client.getIssueWorklogs(key, range),
  } satisfies ReadOnlyJira);
}

const toHours = (v: unknown): number | null => (typeof v === 'number' ? secondsToHours(v) : null);

export async function fetchInProgress(jira: ReadOnlyJira): Promise<Ticket[]> {
  const issues = await jira.searchIssues({
    jql: 'assignee = currentUser() AND statusCategory = "In Progress" ORDER BY updated DESC',
    fields: ['summary', 'timeoriginalestimate', 'timespent'],
    maxResults: 50,
  });
  return issues.map((i) => ({
    key: i.key,
    summary: String(i.fields.summary ?? ''),
    estimateHours: toHours(i.fields.timeoriginalestimate),
    spentHours: toHours(i.fields.timespent),
  }));
}

/** Jira の `+0900` 形式のオフセットを `+09:00` に直してから読む */
function parseStarted(s: string): Date {
  return new Date(s.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
}

function localMidnight(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function fetchMyWorklogsForDate(jira: ReadOnlyJira, date: string): Promise<Worklog[]> {
  const me = await jira.getMyself();
  const issues = await jira.searchIssues({
    jql: `worklogAuthor = currentUser() AND worklogDate = "${date}"`,
    fields: ['summary', 'timeoriginalestimate'],
    maxResults: 100,
  });
  const range = { startedAfter: localMidnight(date), startedBefore: localMidnight(addDays(date, 1)) };
  const result = await mapLimit(issues, 4, async (issue) => {
    const logs = await jira.getIssueWorklogs(issue.key, range);
    const seconds = logs
      .filter((w) => w.authorAccountId === me.accountId && toDateStr(parseStarted(w.started)) === date)
      .reduce((a, w) => a + w.timeSpentSeconds, 0);
    return {
      key: issue.key,
      summary: String(issue.fields.summary ?? ''),
      estimateHours: toHours(issue.fields.timeoriginalestimate),
      hours: secondsToHours(seconds),
    } satisfies Worklog;
  });
  return result
    .filter((w) => w.hours > 0)
    .sort((a, b) => b.hours - a.hours || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      const e = Object.assign(new Error('timeout'), { name: 'JiraError', kind: 'timeout' }) as JiraError;
      reject(e);
    }, ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

const _check: JiraServiceModule = { createReadOnlyJira, fetchInProgress, fetchMyWorklogsForDate, withTimeout };
void _check;
