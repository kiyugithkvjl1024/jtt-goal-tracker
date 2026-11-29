// JTT の設定ファイルから、真偽値の項目1つ（例：goalLinkStopEvents）の値だけを出す（agent-tests/README.md §3.4）。
// JTT の設定ファイルは「開かない・中身を表示しない」（README §6）。この道具はその例外で、指定した1つのキーについて
// 「ない／true／false／真偽値でない」のどれかだけを出す。ほかのキー・値、真偽値でない値の中身は出さない。
//
//   node tools/jtt-setting-flag.mjs <JTT の設定ファイル> <キー（ドット区切り可）> [--out <file.json>]
//
// 使う手順書：TC-AGT-06・34。キーの場所（入れ子かどうか）は S0a の照合記録（J-04）で確かめた値を使う。
// 未検証：TC-AGT-00a で確かめてから使う。
import { readFileSync, writeFileSync } from 'node:fs';

const [file, keyPath, flag, outFile] = process.argv.slice(2);
if (!file || !keyPath) {
  console.error('usage: node tools/jtt-setting-flag.mjs <settings.json> <key> [--out file.json]');
  process.exit(2);
}
let result;
try {
  let cur = JSON.parse(readFileSync(file, 'utf8'));
  for (const k of keyPath.split('.')) cur = cur && typeof cur === 'object' && k in cur ? cur[k] : undefined;
  result = cur === undefined ? { key: keyPath, state: 'absent' } : typeof cur === 'boolean' ? { key: keyPath, state: String(cur) } : { key: keyPath, state: 'not-boolean', type: typeof cur };
} catch (e) {
  result = { key: keyPath, state: 'unreadable', error: e?.code ?? e?.name ?? 'error' };
}
if (flag === '--out' && outFile) writeFileSync(outFile, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
