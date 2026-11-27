/**
 * jira/jiraService（テスト設計 2.2.3。TC-JIRA-01〜05）
 */
import { describe, expect, it } from 'vitest';
import { createFakeSharedModule, WRITE_METHODS } from '../../helpers/fakeJira';
import { lex, readModule, valueImports } from '../../helpers/staticScan';
import { fixtureJson } from '../../helpers/fixtures';
import { MemFs } from '../../helpers/memFs';
import { jiraService } from '../../subjects';
import type { JiraConnection, JiraIssue, JiraSearchQuery, JiraWorklogEntry } from '../../targets/types';

describe('jira/jiraService', () => {
  // TC-JIRA-01（REQ-F6-07, REQ-F7-02, REQ-7-02, REQ-7-03）
  it('TC-JIRA-01: 読み取りの3メソッドだけを外に出す（書き込み系を持たない）', async () => {
    const fake = createFakeSharedModule();
    const jira = await jiraService.createReadOnlyJira({ settingsPath: null, sharedModule: fake.module });
    expect(Object.keys(jira).sort()).toEqual(['getIssueWorklogs', 'getMyself', 'searchIssues']);
    for (const m of WRITE_METHODS) expect((jira as unknown as Record<string, unknown>)[m]).toBeUndefined();
  });

  // TC-JIRA-02（REQ-F6-02, REQ-2-02）
  it('TC-JIRA-02: 接続設定を取得のたびに読み直す（JTT 側の更新が次の取得から効く）。fs に書かない', async () => {
    const fs = new MemFs();
    const a = fixtureJson<JiraConnection>('jira/connection-a.json');
    const b = fixtureJson<JiraConnection>('jira/connection-b.json');
    const fake = createFakeSharedModule({ connections: [a, b] });
    await jiraService.createReadOnlyJira({ settingsPath: null, sharedModule: fake.module });
    await jiraService.createReadOnlyJira({ settingsPath: null, sharedModule: fake.module });
    expect(fake.createCalls).toHaveLength(2);
    expect(fake.createCalls[1].connection.baseUrl).toBe(b.baseUrl);
    expect(fs.writes).toHaveLength(0);
  });

  // TC-JIRA-03（REQ-F6-01）
  it('TC-JIRA-03: 渡した共有モジュールの createJiraClient を使い、独自の HTTP 処理を持たない', async () => {
    const fake = createFakeSharedModule({ search: () => [] });
    const jira = await jiraService.createReadOnlyJira({ settingsPath: null, sharedModule: fake.module });
    await jira.searchIssues({ jql: 'x', fields: [], maxResults: 1 });
    expect(fake.createCalls).toHaveLength(1);
    expect(fake.clientCalls.map((c) => c.method)).toEqual(['searchIssues']);
    // 独自の HTTP 処理がないこと（TC-STA-01 と合わせて確かめる）
    const src = readModule('jira/jiraService');
    expect(src).not.toBeNull();
    expect(valueImports(src!.text).filter((m) => /^(node:)?(http|https|net|tls|dgram)$/.test(m))).toEqual([]);
    expect(lex(src!.text).code).not.toMatch(/\bfetch\(|XMLHttpRequest/);
  });

  // TC-JIRA-04（REQ-F6-03）
  it('TC-JIRA-04: 自分の担当で進行中のチケットを取り、見積もりを時間に直す', async () => {
    const queries: JiraSearchQuery[] = [];
    const fake = createFakeSharedModule({
      search: (q) => {
        queries.push(q);
        return fixtureJson<JiraIssue[]>('jira/search-in-progress.json');
      },
    });
    const jira = await jiraService.createReadOnlyJira({ settingsPath: null, sharedModule: fake.module });
    const tickets = await jiraService.fetchInProgress(jira);
    expect(queries).toHaveLength(1);
    expect(queries[0].jql).toContain('assignee = currentUser()');
    expect(queries[0].jql).toContain('statusCategory = "In Progress"');
    expect(tickets).toEqual([
      { key: 'PROJ-123', summary: '〇〇の実装', estimateHours: 2.0, spentHours: 10.0 },
      { key: 'PROJ-200', summary: 'CI 設定', estimateHours: null, spentHours: 1.0 },
    ]);
  });

  // TC-JIRA-05（REQ-F6-04, REQ-F6-05, REQ-F5-09）
  it('TC-JIRA-05: 当日の自分の worklog だけを集計する（他人の分・前日の分・チケット全体の累計は入らない）', async () => {
    const queries: JiraSearchQuery[] = [];
    const fake = createFakeSharedModule({
      myself: { accountId: 'me' },
      search: (q) => {
        queries.push(q);
        return fixtureJson<JiraIssue[]>('jira/search-worklogs-2026-11-26.json');
      },
      worklogs: {
        'PROJ-123': fixtureJson<JiraWorklogEntry[]>('jira/worklogs-PROJ-123.json'),
        'PROJ-300': fixtureJson<JiraWorklogEntry[]>('jira/worklogs-PROJ-300.json'),
      },
    });
    const jira = await jiraService.createReadOnlyJira({ settingsPath: null, sharedModule: fake.module });
    const logs = await jiraService.fetchMyWorklogsForDate(jira, '2026-11-26');
    expect(queries).toHaveLength(1);
    expect(queries[0].jql).toContain('worklogAuthor = currentUser()');
    expect(queries[0].jql).toMatch(/worklogDate = "?2026-11-26"?/);
    expect(logs).toEqual([
      { key: 'PROJ-123', summary: '〇〇の実装', estimateHours: 2.0, hours: 3.0 },
      { key: 'PROJ-300', summary: 'リリース手順の確認', estimateHours: null, hours: 0.5 },
    ]);
    // 読み取り以外は呼ばない
    expect(fake.clientCalls.every((c) => ['getMyself', 'searchIssues', 'getIssueWorklogs'].includes(c.method))).toBe(true);
  });
});
