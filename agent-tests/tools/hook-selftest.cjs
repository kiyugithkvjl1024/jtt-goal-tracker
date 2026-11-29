// 記録フック（agt-hook.cjs）の、ファイルの読み書きとタイマーの由来の記録を、Electron なしで確かめる（修正3周目 M-01・N3-2）。
// electron を最小の代役に差し替えてフックを読み込み、一時フォルダで書き込み・移動・数値フラグの open・書き込みのストリーム・写し、
// 停止通知の stat／読み取りを、タイマーの外・即時のタイマー・予約し直すタイマー・setInterval・await の後から行って、
// rec() の fileWrites・fileAccess・timerTicks に期待どおりに残るかを見る。値や利用者名は出さない（一時フォルダは最後に消す）。
//
//   node tools/hook-selftest.cjs [--out <file.json>]     … 全件が期待どおりなら ok: true・終了コード 0、1件でも外れたら ok: false・1
//
// アプリの上で働くか（Electron の main プロセス・アプリの fs の使い方）は、これとは別に README §3.7 の 00a (6)・00b (5c)(5d) で確かめる。
'use strict';
const Module = require('module');
const { EventEmitter } = require('events');
const os = require('os');
const path = require('path');

process.env.AGT_TICK_MIN_MS = process.env.AGT_TICK_MIN_MS || '50'; // 1分を待たないよう、記録するタイマーの下限を 50ms にする

// electron の最小の代役（フックが読み込み時に触るものだけ）
class FakeNotification extends EventEmitter {
  constructor(o = {}) {
    super();
    this.title = o.title;
    this.body = o.body;
  }
  show() {}
}
class FakeTray {
  setContextMenu() {}
}
class FakeBrowserWindow {
  static getAllWindows() {
    return [];
  }
  static getFocusedWindow() {
    return null;
  }
}
const powerMonitor = new EventEmitter();
powerMonitor.getSystemIdleTime = () => 0;
const app = new EventEmitter();
app.whenReady = () => Promise.resolve();
const dialog = { showMessageBox: async () => ({}), showMessageBoxSync: () => 0, showErrorBox: () => {} };
const stub = { app, BrowserWindow: FakeBrowserWindow, Notification: FakeNotification, Tray: FakeTray, dialog, powerMonitor };
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  return request === 'electron' ? stub : origLoad.call(this, request, ...rest);
};
require(path.join(__dirname, 'agt-hook.cjs'));

const fs = require('fs');
const util = require('util');
const C = fs.constants;
const sleep = (ms) => new Promise((r) => setImmediate(() => setTimeout(r, ms)));

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agt-hook-selftest-'));
  const d = (...p) => path.join(tmp, ...p);
  for (const sub of ['reports', 'other']) fs.mkdirSync(d(sub)); // mkdir は記録の対象外
  const stop = d('stop-events.jsonl');
  fs.writeFileSync(stop, '{"v":1,"type":"stop","at":"2026-11-26T08:42:10.123Z"}\n');
  const checks = [];
  const check = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail ?? null });
  const rec = () => globalThis.__agt.rec();
  const writes = (file) => rec().fileWrites.filter((w) => w.file === file || (w.to && w.to.file === file));
  const accessesSince = (n) => rec().fileAccess.slice(n);

  // --- 書き込み（fileWrites） ---
  fs.writeFileSync(d('reports', 'w1.md'), 'x');
  check('W1 writeFileSync を reports への書き込みとして記録', writes('w1.md').some((w) => w.dir === 'reports' && w.ok && w.op === 'sync.writeFileSync'));

  fs.writeFileSync(d('other', 'w2.tmp'), 'x');
  fs.renameSync(d('other', 'w2.tmp'), d('reports', 'w2.md'));
  check('W2 reports の外からの renameSync を移動先（to.dir = reports）で記録', writes('w2.md').some((w) => w.op === 'sync.renameSync' && w.dir === 'other' && w.to && w.to.dir === 'reports' && w.ok));

  await fs.promises.writeFile(d('other', 'w3.tmp'), 'x');
  await fs.promises.rename(d('other', 'w3.tmp'), d('reports', 'w3.md'));
  check('W3 fs.promises.rename を移動先で記録', writes('w3.md').some((w) => w.op === 'promise.rename' && w.to && w.to.dir === 'reports' && w.ok));

  fs.closeSync(fs.openSync(d('reports', 'w4.md'), C.O_WRONLY | C.O_CREAT));
  check('W4 数値のフラグ（O_WRONLY|O_CREAT）の openSync を書き込みとして記録', writes('w4.md').some((w) => w.op === 'sync.openSync' && w.dir === 'reports' && w.ok));

  await new Promise((res, rej) => fs.open(d('reports', 'w5.md'), C.O_RDWR | C.O_CREAT, (e, fd) => (e ? rej(e) : fs.close(fd, () => res()))));
  check('W5 数値のフラグ（O_RDWR|O_CREAT）のコールバックの open を書き込みとして記録', writes('w5.md').some((w) => w.op === 'cb.open' && w.dir === 'reports' && w.ok));

  const fh = await fs.promises.open(d('reports', 'w6.md'), 'w');
  await fh.close();
  check('W6 fs.promises.open（w）を書き込みとして記録', writes('w6.md').some((w) => w.op === 'promise.open' && w.dir === 'reports' && w.ok));

  await new Promise((res, rej) => {
    const s = fs.createWriteStream(d('reports', 'w7.md'));
    s.on('error', rej);
    s.end('x', res);
  });
  check('W7 createWriteStream を書き込みとして記録', writes('w7.md').some((w) => w.op === 'stream.createWriteStream' && w.dir === 'reports' && w.ok));

  fs.writeFileSync(d('other', 'src.txt'), 'x');
  fs.copyFileSync(d('other', 'src.txt'), d('reports', 'w8.md'));
  check('W8 copyFileSync を写し先（to.dir = reports）で記録', writes('w8.md').some((w) => w.op === 'sync.copyFileSync' && w.to && w.to.dir === 'reports' && w.ok));

  let thrown = null;
  try {
    fs.writeFileSync(d('nope', 'w9.md'), 'x');
  } catch (e) {
    thrown = e.code;
  }
  check('W9 失敗した書き込みを ok: false とエラーコードで記録し、例外はそのまま投げる', thrown === 'ENOENT' && writes('w9.md').some((w) => w.ok === false && w.code === 'ENOENT' && w.dir === 'nope'));

  const nW = rec().fileWrites.length;
  const nA = rec().fileAccess.length;
  fs.closeSync(fs.openSync(d('reports', 'w1.md'), C.O_RDONLY));
  fs.readFileSync(d('reports', 'w1.md'));
  check('N1 読み取りだけの open（O_RDONLY）・readFile は書き込みに数えず、停止通知以外の読み取りも記録しない', rec().fileWrites.length === nW && rec().fileAccess.length === nA);

  // --- 停止通知の読み取り（fileAccess）とタイマーの由来（origin） ---
  let n = rec().fileAccess.length;
  fs.statSync(stop);
  const r1 = accessesSince(n);
  check('R1 タイマーの外の statSync は origin: null', r1.length === 1 && r1[0].origin === null, r1);

  n = rec().fileAccess.length;
  await new Promise((res) => setTimeout(() => (fs.statSync(stop), res()), 0));
  const r2 = accessesSince(n);
  check('R2 タイマーの外で予約した即時の setTimeout の中は kind: timeout・delayMs: 0・parentId: null', r2.length === 1 && r2[0].origin && r2[0].origin.kind === 'timeout' && r2[0].origin.delayMs === 0 && r2[0].origin.parentId === null, r2);

  n = rec().fileAccess.length;
  const ticksBefore = rec().timerTicks.length;
  await new Promise((res) =>
    setTimeout(function first() {
      setTimeout(() => fs.promises.stat(stop).then(() => res()), 60);
    }, 60),
  );
  const r3 = accessesSince(n);
  const t3 = rec().timerTicks.slice(ticksBefore);
  check(
    'R3 タイマーの中で予約し直したタイマーは parentId・rootId が最初のタイマー。timerTicks に同じ rootId で2件',
    r3.length === 1 && r3[0].origin && r3[0].origin.parentId !== null && r3[0].origin.rootId === r3[0].origin.parentId && t3.filter((t) => t.rootId === r3[0].origin.rootId).length === 2,
    { r3, t3 },
  );

  n = rec().fileAccess.length;
  await new Promise((res) => {
    let k = 0;
    const h = setInterval(() => {
      k++;
      fs.stat(stop, () => {
        if (k === 2) {
          clearInterval(h);
          res();
        }
      });
    }, 60);
  });
  const r4 = accessesSince(n);
  check('R4 setInterval の中は kind: interval・同じ timerId で2件', r4.length === 2 && r4.every((a) => a.origin && a.origin.kind === 'interval') && r4[0].origin.timerId === r4[1].origin.timerId, r4);

  n = rec().fileAccess.length;
  await new Promise((res) =>
    setTimeout(async () => {
      await new Promise((r) => setImmediate(r));
      await fs.promises.readFile(stop);
      res();
    }, 0),
  );
  const r5 = accessesSince(n);
  // readFile が内部で open を呼ぶ版では2件になるので、件数は1件以上で見る
  check('R5 タイマーの中で await した後の読み取りも同じタイマーの origin', r5.length >= 1 && r5.every((a) => a.origin && a.origin.kind === 'timeout'), r5);

  n = rec().fileAccess.length;
  await new Promise((res) => setImmediate(() => (fs.statSync(stop), res())));
  const r6 = accessesSince(n);
  check('R6 setImmediate（タイマーではない）の中は origin: null', r6.length === 1 && r6[0].origin === null, r6);

  // --- タイマーの振る舞いを変えていないこと ---
  let fired = false;
  const t = setTimeout(() => (fired = true), 30);
  const isTimeout = typeof t.unref === 'function' && typeof t.ref === 'function';
  clearTimeout(t);
  await sleep(80);
  check('T1 setTimeout の戻り値は Timeout のままで、clearTimeout で止まる', isTimeout && !fired);
  const v = await util.promisify(setTimeout)(10, 'v');
  check('T2 util.promisify(setTimeout) が値を返す', v === 'v');

  fs.rmSync(tmp, { recursive: true, force: true });
  return checks;
}

main().then(
  (checks) => {
    const ok = checks.length > 0 && checks.every((c) => c.pass);
    const out = { ok, node: process.version, checks: checks.map((c) => (c.pass ? { name: c.name, pass: true } : c)) };
    const i = process.argv.indexOf('--out');
    if (i >= 0 && process.argv[i + 1]) require('fs').writeFileSync(process.argv[i + 1], JSON.stringify(out, null, 2));
    console.log(JSON.stringify(out, null, 2));
    process.exit(ok ? 0 : 1);
  },
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
