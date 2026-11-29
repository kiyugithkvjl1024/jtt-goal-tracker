// TimeTracker AX の画面に到達し、指定日のチケットの記録を抽出する（agent-tests/README.md §3.4。Codex 指摘 M-11）。
//
//   node tools/ttax-records.mjs <ISSUE-KEY> --evidence <$EV> --name <01-ttax-before> [--date YYYY-MM-DD]
//
// - ブラウザは、本人が事前にログインしておいたテスト用のブラウザプロファイル（環境変数 TTAX_PROFILE_DIR）を
//   Playwright の launchPersistentContext で開く。ログインの操作・認証情報の入力はしない。ログイン画面が出たら「実施不可」を返す。
// - 画面の場所と抽出のしかたは `tools/ttax.config.json`（S3 で本人と決めて書く。下の形）で与える。URL・セレクタは
//   ソースに書かない（会社の URL を手順書に残さないため）。ttax.config.json は Git に入れない（.gitignore）。
//     { "url": "<当日の記録の画面の URL。{date} を日付に置き換える>", "rowSelector": "<1件の記録の行>",
//       "loginMarker": "<ログイン画面にだけある要素のセレクタ>", "waitMs": 3000 }
// - 出力：行のうち ISSUE-KEY を含むものの件数と、各行の文字（チケットキー・時刻・時間の列）。スクリーンショットも残す。
// 未検証：TC-AGT-00a で確かめてから使う。
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const key = args[0] && !args[0].startsWith('--') ? args[0] : undefined; // 最初の引数がチケットキー
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const ev = opt('--evidence');
const name = opt('--name') ?? 'ttax';
const date = opt('--date') ?? new Date().toLocaleDateString('sv-SE');
if (!key || !ev || !process.env.TTAX_PROFILE_DIR) {
  console.error('usage: TTAX_PROFILE_DIR=<dir> node tools/ttax-records.mjs <ISSUE-KEY> --evidence <dir> --name <name> [--date YYYY-MM-DD]');
  process.exit(2);
}
const cfg = JSON.parse(readFileSync(fileURLToPath(new URL('./ttax.config.json', import.meta.url)), 'utf8'));
const ctx = await chromium.launchPersistentContext(process.env.TTAX_PROFILE_DIR, { headless: false });
let out;
try {
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(cfg.url.replace('{date}', date));
  await page.waitForTimeout(cfg.waitMs ?? 3000);
  if (cfg.loginMarker && (await page.$(cfg.loginMarker))) {
    out = { key, date, ok: false, verdictHint: '実施不可', reason: 'ログイン画面が出た（本人が事前にログインしていない）' };
  } else {
    const rows = await page.$$eval(cfg.rowSelector, (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    const matched = rows.filter((r) => r.includes(key));
    await page.screenshot({ path: join(ev, `${name}.png`), fullPage: true });
    out = { key, date, ok: true, totalRows: rows.length, count: matched.length, rows: matched, screenshot: `${name}.png` };
  }
} finally {
  await ctx.close();
}
writeFileSync(join(ev, `${name}.json`), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
