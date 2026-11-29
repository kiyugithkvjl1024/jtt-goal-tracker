// 指定チケットの、指定日の本人の worklog を「開始時刻・秒数」だけで出す（agent-tests/README.md §3.4）。
// 使う手順書：TC-AGT-06（S3）・22（S11）・24（S16）・34（S17）。最初に使う S3 の前に TC-AGT-00a で確かめる。
//
//   node tools/jira-worklogs.mjs <ISSUE-KEY> [--date YYYY-MM-DD] [--out <file.json>]
//
// - 共有モジュール @jtt/jira-client（設計 3.2.2）の readJiraConnection・createJiraClient と、読み取りの
//   getMyself・getIssueWorklogs だけを使う。worklog の登録・変更の API は呼ばない。
// - 共有モジュールは、JTT の feature ブランチ版のソース（環境変数 JTT_FEATURE_DIR）の shared/jira-client から読む。
//   S3 で共有モジュールを作った後に使える。本線版の JTT で計測した worklog も、Jira 側の記録なので同じ方法で読める
//   （本線版は共有モジュールを持たないが、この道具は JTT を動かさずに Jira を読むだけなので、どの版の記録でも同じ経路になる）。
// - 出力に接続設定・トークン・利用者の ID を含めない。author は「本人かどうか」だけを出す。
// 未検証：TC-AGT-00a の自己確認で確かめてから使う。
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const key = args.find((a) => !a.startsWith('--'));
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
if (!key || !/^[A-Z][A-Z0-9]+-\d+$/.test(key)) {
  console.error('usage: node tools/jira-worklogs.mjs <ISSUE-KEY> [--date YYYY-MM-DD] [--out file.json]');
  process.exit(2);
}
const date = opt('--date') ?? new Date().toLocaleDateString('sv-SE'); // ローカル日付 YYYY-MM-DD
const featureDir = process.env.JTT_FEATURE_DIR;
if (!featureDir) {
  console.error('JTT_FEATURE_DIR（JTT の feature ブランチ版のソース）を指定してください');
  process.exit(2);
}

const require = createRequire(import.meta.url);
const jira = require(resolve(join(featureDir, 'shared', 'jira-client')));

const start = new Date(`${date}T00:00:00`).getTime();
const end = start + 24 * 60 * 60 * 1000;
try {
  const conn = await jira.readJiraConnection({ settingsPath: process.env.JTT_SETTINGS_PATH ?? null });
  const client = jira.createJiraClient(conn, { timeoutMs: 8000 });
  const me = await client.getMyself();
  const all = await client.getIssueWorklogs(key, { startedAfter: start, startedBefore: end });
  const mine = all.filter((w) => w.authorAccountId === me.accountId).map((w) => ({ started: w.started, seconds: w.timeSpentSeconds }));
  const out = { key, date, ok: true, count: mine.length, totalSeconds: mine.reduce((s, w) => s + w.seconds, 0), worklogs: mine, othersCount: all.length - mine.length };
  const text = JSON.stringify(out, null, 2);
  if (opt('--out')) writeFileSync(opt('--out'), text);
  console.log(text);
} catch (e) {
  // エラーの本文に接続先が入ることがあるため、種類（code・name）だけを出す
  const out = { key, date, ok: false, error: e?.code ?? e?.name ?? 'error' };
  if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out));
  process.exit(1);
}
