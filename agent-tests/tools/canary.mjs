// 認証情報の複製の検査に使う、合成の識別値（カナリア）を作り、値を出さずに探す（agent-tests/README.md §3.8）。
// 本人の認証情報は使わない。隔離した検証用の環境の JTT に、この合成値を「トークン」「接続先のパス」として設定し、
// 新ツール・インストーラがそれをどこかに写していないかを調べる（Codex 指摘 M-04・M-09）。
//
//   node tools/canary.mjs new <canary.json>
//        … 合成値を作る（トークン用・接続先用の2つ）
//   node tools/canary.mjs scan <canary.json> [<dir|file>...] [--list <files.json>] [--out <file.json>]
//        … 合成値を探す。見つかったファイルのパスと形と件数だけを出し、値は出さない。
//          --list は調べるファイルの一覧（JSON の配列、または { files: [ "path" | { path } ] }）。
//          指定した対象が1つでも見つからない・読めない場合は ok: false（終了コード 1）。黙って飛ばさない（修正2周目 M-04）
//   node tools/canary.mjs selftest <canary.json> <空のフォルダ> [--out <file.json>]
//        … 陽性対照：探せると主張する形（下の ENCODINGS）で合成値を埋めたファイルと、値を含まない陰性対照を作り、
//          scan と同じ処理ですべて見つかること・陰性対照で0件であることを確かめる（修正2周目 M-04）。
//          修正3周目 M-04：(A) 固定の合成値（FIXED。どの変換でもバイト列が実際に変わる文字を含む）で、
//          各形のファイルが「その形の探し方でだけ」見つかること（URL エンコードのファイルは plain では見つからず url で見つかる、
//          URL-safe の Base64 のファイルは通常の Base64 では見つからず base64url で見つかる、など）と、
//          Base64 の前置きの剰余 0・1・2 がすべて使われたことを確かめる。変換で値が変わらない（対照が成り立たない）形があれば ok: false。
//          (B) 渡した canary.json の値で、前と同じ陽性・陰性対照を流す（実際の検査に使う値で探せること）。
//          (A)(B) の両方が通ったときだけ ok: true
//
// 探せる形（ENCODINGS）。これ以外の形（暗号化・圧縮・ハッシュ・16進・値の分割など）は検出できない（test-design.md 1.1）：
//   plain        … UTF-8 のそのまま
//   url          … encodeURIComponent
//   utf16le      … UTF-16LE のそのまま
//   base64       … UTF-8 の Base64。値の前に任意の文字が付いた全体（設定全体など）を Base64 にした場合も、
//                  前置きの長さの 3 の剰余 0・1・2 のそれぞれで、値だけで決まる部分を探す
//   base64url    … 同じく URL-safe の Base64（+/ → -_）
//   utf16le-base64 … UTF-16LE の Base64（同じく前置きの剰余 0・1・2）
//
// canary.json は合成値なので秘密ではないが、検査の結果を読みやすくするため証拠には入れない（`hashes.json` に SHA-256 だけ残す）。
// 使う手順書：TC-AGT-08・23・34。未検証：TC-AGT-00d で確かめてから使う。
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [cmd, canaryFile, ...rest] = process.argv.slice(2);
const opt = (name) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : null;
};
const positional = () => {
  const out = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) {
      i++;
      continue;
    }
    out.push(rest[i]);
  }
  return out;
};

/** 前置きの長さの 3 の剰余 s ごとに、値だけで決まる Base64 の部分を返す */
function base64Cores(bytes) {
  const out = [];
  for (let s = 0; s < 3; s++) {
    const total = s + bytes.length;
    const full = Math.floor(total / 3) * 3; // 値の末尾の端数（後ろの文字と混ざる部分）を除く
    const enc = Buffer.concat([Buffer.alloc(s), bytes]).subarray(0, full).toString('base64');
    out.push([s, enc.slice([0, 2, 3][s])]); // 先頭の、前置きと混ざる文字を除く
  }
  return out;
}

/**
 * selftest (A) の固定の合成値（秘密ではない。実際の検査には使わない）。
 * - `~`×8 は Base64 で `fn5+`、`?`×8 は `Pz8/` を含む（前置きの剰余によらず、連続の中に3バイトの組が必ず1つ以上入る）
 *   → 通常の Base64 と URL-safe の Base64（+/ → -_）で必ずバイト列が変わる。UTF-16LE の Base64 でも `~ 00 ~` の組が `fgB+` になる
 * - `?`・`+`・`/`・`=`・空白・`é` は encodeURIComponent で変わる → URL エンコードの形が plain と必ず変わる
 */
const FIXED = { token: 'agtselftesttok-~~~~~~~~????????+/= é', urlPart: 'agtselftesturl' };

/** 合成値ごとに、形の探し方の針（バイト列）が、比べる相手の形と実際に違うかを返す（対照が成り立つか。修正3周目 M-04） */
function distinctForms(c) {
  const out = {};
  for (const [name, v] of Object.entries(c)) {
    const u8 = Buffer.from(v, 'utf8');
    const u16 = Buffer.from(v, 'utf16le');
    const b64 = base64Cores(u8);
    const b64u16 = base64Cores(u16);
    out[name] = {
      urlDiffersFromPlain: encodeURIComponent(v) !== v,
      base64urlDiffersFromBase64: b64.map(([s, core]) => [s, core.replace(/\+/g, '-').replace(/\//g, '_') !== core]),
      utf16leBase64DiffersFromBase64: b64u16.map(([s, core]) => [s, !b64.some(([, c8]) => c8 === core)]),
    };
  }
  return out;
}

function needlesFor(c) {
  const needles = [];
  for (const [name, v] of Object.entries(c)) {
    const u8 = Buffer.from(v, 'utf8');
    const u16 = Buffer.from(v, 'utf16le');
    needles.push([`${name}:plain`, u8]);
    needles.push([`${name}:url`, Buffer.from(encodeURIComponent(v), 'utf8')]);
    needles.push([`${name}:utf16le`, u16]);
    for (const [s, core] of base64Cores(u8)) {
      needles.push([`${name}:base64@${s}`, Buffer.from(core, 'utf8')]);
      needles.push([`${name}:base64url@${s}`, Buffer.from(core.replace(/\+/g, '-').replace(/\//g, '_'), 'utf8')]);
    }
    for (const [s, core] of base64Cores(u16)) needles.push([`${name}:utf16le-base64@${s}`, Buffer.from(core, 'utf8')]);
  }
  return needles;
}

/** files（ファイルかフォルダのパス）を調べる。見つからない・読めないものは missing・unreadable に入れる */
function scan(c, files, excludeAbs) {
  const needles = needlesFor(c);
  const hits = [];
  const missing = [];
  const unreadable = [];
  let scanned = 0;
  const walk = (p, top) => {
    let st;
    try {
      st = statSync(p);
    } catch {
      if (top) missing.push(p); // 指定された対象が見つからない（修正2周目 M-04：黙って飛ばさない）
      else unreadable.push(p);
      return;
    }
    if (st.isDirectory()) {
      let names;
      try {
        names = readdirSync(p);
      } catch {
        unreadable.push(p);
        return;
      }
      for (const n of names) walk(join(p, n), false);
      return;
    }
    if (excludeAbs.has(resolve(p))) return;
    let buf;
    try {
      buf = readFileSync(p);
    } catch {
      unreadable.push(p);
      return;
    }
    scanned++;
    for (const [label, n] of needles) {
      let count = 0;
      for (let i = buf.indexOf(n); i >= 0; i = buf.indexOf(n, i + 1)) count++;
      if (count) hits.push({ path: p, kind: label, count });
    }
  };
  for (const t of files) walk(t, true);
  return { scannedFiles: scanned, targets: files.length, missing, unreadable, hits };
}

function readList(file) {
  const j = JSON.parse(readFileSync(file, 'utf8'));
  const arr = Array.isArray(j) ? j : Array.isArray(j.files) ? j.files : null;
  if (!arr) throw new Error('--list の形が違います（配列か { files: [...] }）');
  return arr.map((x) => (typeof x === 'string' ? x : x.path));
}

if (cmd === 'new') {
  const rnd = () => randomBytes(9).toString('base64url');
  // トークンの末尾に、URL エンコード・URL-safe の Base64 で必ず変わる文字を付ける（修正3周目 M-04。前は英数字と -_ だけで、
  // URL エンコードしても1文字も変わらず、URL-safe の Base64 も通常の Base64 と同じになることがあった）。
  // 接続先の urlPart はホスト名に使うので英数字のまま（URL エンコードで変わらない。その形は plain と同じ針で探す）
  const c = { token: `agtcanarytok${rnd()}~~~~~~~~????????+/=`, urlPart: `agtcanaryurl${rnd().toLowerCase().replace(/[^a-z0-9]/g, '')}` };
  writeFileSync(canaryFile, JSON.stringify(c, null, 2));
  console.log(JSON.stringify({ created: canaryFile, sha256: createHash('sha256').update(JSON.stringify(c)).digest('hex'), distinctForms: distinctForms(c) }));
} else if (cmd === 'scan') {
  const c = JSON.parse(readFileSync(canaryFile, 'utf8'));
  const list = opt('--list');
  const files = [...positional(), ...(list ? readList(list) : [])];
  const r = scan(c, files, new Set([resolve(canaryFile)]));
  const ok = files.length > 0 && r.scannedFiles > 0 && r.missing.length === 0 && r.unreadable.length === 0;
  const result = { ok, ...r };
  if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  process.exit(ok ? 0 : 1);
} else if (cmd === 'selftest') {
  const c = JSON.parse(readFileSync(canaryFile, 'utf8'));
  const dir = positional()[0];
  if (!dir) {
    console.error('usage: selftest <canary.json> <空のフォルダ>');
    process.exit(2);
  }
  mkdirSync(dir, { recursive: true });
  if (readdirSync(dir).length) {
    console.error('selftest: フォルダが空ではありません');
    process.exit(2);
  }
  // 名前 k が形 e（剰余つきの base64@1 なども e に含める）に当たるか。'token:base64' は 'token:base64url@…' に当たらない
  const isKind = (k, e) => k === e || k.startsWith(`${e}@`);
  /**
   * 1組の合成値 v で、探せる形ごとの対照のファイルを tag を付けた名前で作り、scan で調べる。
   * strict が true のとき（固定の合成値）は、token について「その形の探し方でだけ見つかる」ことと、Base64 の剰余 0・1・2 がすべて使われたことも見る
   */
  const suite = (v, tag, strict) => {
    // 設定全体に見立てた JSON（値の前に長さの違う前置きを付けて、Base64 の位置の剰余 0・1・2 を作る）
    const settings = (pad) => JSON.stringify({ a: 'x'.repeat(pad), jira: { url: `https://${v.urlPart}.example.invalid/rest`, token: v.token }, b: 1 });
    const cases = [];
    const put = (file, buf, expect, mustNot = []) => {
      writeFileSync(join(dir, `${tag}-${file}`), buf);
      cases.push({ file: `${tag}-${file}`, expect, mustNot: strict ? mustNot : [] });
    };
    put('plain.json', Buffer.from(settings(0), 'utf8'), ['token:plain', 'urlPart:plain']);
    put('url.txt', Buffer.from(`q=${encodeURIComponent(settings(0))}`, 'utf8'), ['token:url', 'urlPart:url'], ['token:plain']);
    put('utf16le.dat', Buffer.from(settings(0), 'utf16le'), ['token:utf16le', 'urlPart:utf16le'], ['token:plain']);
    for (let pad = 0; pad < 3; pad++) {
      const b64 = Buffer.from(settings(pad), 'utf8').toString('base64');
      put(`base64-${pad}.txt`, Buffer.from(b64, 'utf8'), ['token:base64', 'urlPart:base64'], ['token:plain', 'token:base64url']);
      put(`base64url-${pad}.txt`, Buffer.from(b64.replace(/\+/g, '-').replace(/\//g, '_'), 'utf8'), ['token:base64url', 'urlPart:base64url'], ['token:plain', 'token:base64']);
      put(`utf16le-base64-${pad}.txt`, Buffer.from(Buffer.from(settings(pad), 'utf16le').toString('base64'), 'utf8'), ['token:utf16le-base64', 'urlPart:utf16le-base64'], ['token:plain', 'token:base64']);
    }
    put('negative.json', Buffer.from(JSON.stringify({ a: 'agtcanarytok-not-the-value', b: 'agtselftesttok-not-the-value', c: 'example.invalid' }), 'utf8'), []);
    const r = scan(v, cases.map((x) => join(dir, x.file)), new Set([resolve(canaryFile)]));
    const kindsOf = (file) => r.hits.filter((h) => h.path === join(dir, file)).map((h) => h.kind);
    const results = cases.map((x) => {
      const kinds = kindsOf(x.file);
      const found = x.expect.map((e) => ({ expect: e, found: kinds.some((k) => isKind(k, e)) }));
      const wrongly = x.mustNot.filter((e) => kinds.some((k) => isKind(k, e)));
      const pass = x.expect.length === 0 ? kinds.length === 0 : found.every((f) => f.found) && wrongly.length === 0;
      return { file: x.file, positive: x.expect.length > 0, pass, found, foundByOtherForm: wrongly, hitKinds: kinds };
    });
    const extra = {};
    let extraOk = true;
    if (strict) {
      // 変換で token のバイト列が実際に変わること（対照が成り立つこと）
      const d = distinctForms(v).token;
      extra.distinctForms = d;
      extraOk = d.urlDiffersFromPlain && d.base64urlDiffersFromBase64.every(([, x]) => x);
      // Base64 の3つの形で、前置きの剰余 0・1・2 がすべて使われた（3通りの位置で見つけた）こと
      extra.remainders = {};
      for (const form of ['base64', 'base64url', 'utf16le-base64']) {
        const rs = new Set();
        for (let pad = 0; pad < 3; pad++) for (const k of kindsOf(`${tag}-${form}-${pad}.txt`)) if (k.startsWith(`token:${form}@`)) rs.add(Number(k.split('@')[1]));
        extra.remainders[form] = [...rs].sort();
        if (rs.size !== 3) extraOk = false;
      }
    }
    const ok = r.missing.length === 0 && r.unreadable.length === 0 && results.every((x) => x.pass) && extraOk;
    return { ok, strict, cases: results, ...extra };
  };
  const fixed = suite(FIXED, 'A', true); // (A) 固定の合成値で、各形を「その形でだけ」見つけられること
  const given = suite(c, 'B', false); // (B) 実際の検査に使う canary.json の値で、各形を見つけられること
  const ok = fixed.ok && given.ok;
  const out = { ok, dir, fixed, given };
  if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  process.exit(ok ? 0 : 1);
} else {
  console.error('usage: new <canary.json> | scan <canary.json> [<dir|file>...] [--list files.json] [--out file.json] | selftest <canary.json> <空のフォルダ> [--out file.json]');
  process.exit(2);
}
