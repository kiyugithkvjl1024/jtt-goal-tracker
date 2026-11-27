/**
 * jtt/jiraConnection（テスト設計 2.2.3。TC-CON-01・02）
 * 接続設定はダミー値（fixtures/jira/connection-*.json）。
 */
import { describe, expect, it } from 'vitest';
import { createFakeSharedModule, makeJiraConfigError } from '../../helpers/fakeJira';
import { MemFs } from '../../helpers/memFs';
import { jiraConnection, jiraService } from '../../subjects';

describe('jtt/jiraConnection', () => {
  // TC-CON-01（REQ-5.4-10, REQ-F6-02, REQ-2-02）
  it('TC-CON-01: 共有モジュールの readJiraConnection に settingsPath をそのまま渡し、新ツールは何も書かない', async () => {
    const fs = new MemFs();
    const fake = createFakeSharedModule();
    await jiraConnection.loadConnection({ settingsPath: null, sharedModule: fake.module }); // (a)
    await jiraConnection.loadConnection({ settingsPath: '/jtt/settings.json', sharedModule: fake.module }); // (b)
    expect(fake.readCalls).toEqual([{ settingsPath: null }, { settingsPath: '/jtt/settings.json' }]);
    expect(fs.writes).toHaveLength(0);
  });

  // TC-CON-02（REQ-6.2-05）
  it('TC-CON-02: 設定が読めないときは JiraConfigError を呼び出し元に伝え、認証の入力を求めず、何も書かない', async () => {
    const fs = new MemFs();
    const fake = createFakeSharedModule({ readError: makeJiraConfigError('unreadable') });
    const caught = async (p: Promise<unknown>) => {
      try {
        await p;
        return null;
      } catch (e) {
        return e as { name?: string; code?: string };
      }
    };
    const e1 = await caught(jiraConnection.loadConnection({ settingsPath: null, sharedModule: fake.module }));
    expect(e1?.name).toBe('JiraConfigError');
    expect(e1?.code).toBe('unreadable');
    const e2 = await caught(jiraService.createReadOnlyJira({ settingsPath: null, sharedModule: fake.module }));
    expect(e2?.name).toBe('JiraConfigError');
    expect(fake.createCalls).toHaveLength(0); // 別の認証でつなぎ直さない
    expect(fs.writes).toHaveLength(0);
  });
});
