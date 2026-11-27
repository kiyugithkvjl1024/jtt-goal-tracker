/**
 * 共有モジュール @jtt/jira-client の偽物（テスト設計 0.4 の openJira）。
 * 呼び出しをすべて記録する。JTT が使う書き込み系のメソッドも持たせ、新ツールが呼ばないことを確かめる。
 * 接続設定はダミー値（fixtures/jira/connection-*.json）。
 */
import type {
  JiraClient,
  JiraClientModule,
  JiraConnection,
  JiraIssue,
  JiraSearchQuery,
  JiraWorklogEntry,
  JiraWorklogRange,
} from '../targets/types';
import { fixtureJson } from './fixtures';

export interface JiraCall {
  method: string;
  args: unknown[];
}

export const WRITE_METHODS = ['addWorklog', 'updateWorklog', 'transitionIssue'] as const;

export function createFakeSharedModule(opts: {
  connections?: JiraConnection[];
  readError?: Error;
  search?: (q: JiraSearchQuery) => JiraIssue[];
  worklogs?: Record<string, JiraWorklogEntry[]>;
  myself?: { accountId: string };
} = {}): {
  module: JiraClientModule;
  readCalls: { settingsPath?: string | null }[];
  createCalls: { connection: JiraConnection; opts: { timeoutMs?: number } }[];
  clientCalls: JiraCall[];
} {
  const connections = opts.connections ?? [fixtureJson<JiraConnection>('jira/connection-a.json')];
  const readCalls: { settingsPath?: string | null }[] = [];
  const createCalls: { connection: JiraConnection; opts: { timeoutMs?: number } }[] = [];
  const clientCalls: JiraCall[] = [];
  let n = 0;
  const module: JiraClientModule = {
    async readJiraConnection(o) {
      readCalls.push({ ...o });
      if (opts.readError) throw opts.readError;
      const c = connections[Math.min(n, connections.length - 1)];
      n++;
      return structuredClone(c);
    },
    createJiraClient(connection, o) {
      createCalls.push({ connection, opts: o });
      const rec = (method: string, args: unknown[]) => clientCalls.push({ method, args });
      const client: JiraClient = {
        async getMyself() {
          rec('getMyself', []);
          return opts.myself ?? fixtureJson<{ accountId: string }>('jira/myself.json');
        },
        async searchIssues(q: JiraSearchQuery) {
          rec('searchIssues', [q]);
          return opts.search ? opts.search(q) : [];
        },
        async getIssueWorklogs(key: string, range: JiraWorklogRange) {
          rec('getIssueWorklogs', [key, range]);
          return structuredClone(opts.worklogs?.[key] ?? []);
        },
      };
      for (const m of WRITE_METHODS) {
        client[m] = async (...args: unknown[]) => {
          rec(m, args);
          return {};
        };
      }
      return client;
    },
  };
  return { module, readCalls, createCalls, clientCalls };
}

export function makeJiraConfigError(code: 'not_found' | 'unreadable' | 'invalid'): Error {
  return Object.assign(new Error(`jira config ${code}`), { name: 'JiraConfigError', code });
}
