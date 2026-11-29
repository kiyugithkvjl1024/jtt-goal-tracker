// JTT の停止通知ファイル（stop-events.jsonl。設計 2.5・3.1.1）の操作ごとの前後差分を取る（agent-tests/README.md §3.4）。
// 停止通知の行は {v,type,at} だけで、認証情報を含まない（設計 2.5）。それ以外のキーがあっても値は出さず、キー名だけを出す。
//
//   node tools/stop-lines.mjs snap <stop-events.jsonl> <out.json>         … 存在・サイズ・全行（パースした形）を記録
//   node tools/stop-lines.mjs diff <before.json> <after.json> [<out.json>] … 増えた行・消えた行・変わった行を出す
//
// 使う手順書：TC-AGT-06・10・22・34。未検証：TC-AGT-00a で確かめてから使う。
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const [cmd, a, b, c] = process.argv.slice(2);

function parseLine(line, i) {
  try {
    const o = JSON.parse(line);
    const keys = Object.keys(o).sort();
    const known = keys.every((k) => ['v', 'type', 'at'].includes(k));
    return known ? { no: i + 1, keys, v: o.v, type: o.type, at: o.at } : { no: i + 1, keys, note: '想定外のキーがあるため値は出さない' };
  } catch {
    return { no: i + 1, keys: null, note: 'JSON として読めない行' };
  }
}

if (cmd === 'snap') {
  const snap = { file: a, takenAt: new Date().toISOString(), exists: existsSync(a) };
  if (snap.exists) {
    const text = readFileSync(a, 'utf8');
    const lines = text.split(/\r?\n/).filter((l) => l.length);
    Object.assign(snap, { size: statSync(a).size, readOnly: !(statSync(a).mode & 0o200), count: lines.length, lines: lines.map(parseLine) });
  }
  writeFileSync(b, JSON.stringify(snap, null, 2));
  console.log(JSON.stringify({ exists: snap.exists, count: snap.count ?? 0 }));
} else if (cmd === 'diff') {
  const before = JSON.parse(readFileSync(a, 'utf8'));
  const after = JSON.parse(readFileSync(b, 'utf8'));
  const bl = before.lines ?? [];
  const al = after.lines ?? [];
  const same = (x, y) => JSON.stringify({ ...x, no: 0 }) === JSON.stringify({ ...y, no: 0 });
  // 追記だけなら、before の行は after の先頭にそのまま残る
  const prefixKept = bl.every((l, i) => al[i] && same(l, al[i]));
  const out = {
    before: { exists: before.exists, count: bl.length },
    after: { exists: after.exists, count: al.length },
    appendedOnly: prefixKept && al.length >= bl.length,
    added: prefixKept ? al.slice(bl.length) : null,
    changedOrRemoved: prefixKept ? [] : bl.filter((l, i) => !al[i] || !same(l, al[i])).map((l) => l.no),
  };
  if (c) writeFileSync(c, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} else {
  console.error('usage: snap <file> <out.json> | diff <before.json> <after.json> [out.json]');
  process.exit(2);
}
