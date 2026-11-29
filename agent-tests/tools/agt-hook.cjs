// エージェント実行テスト用の記録フック（agent-tests/README.md §3.3）。
// Electron の main プロセスで、アプリ本体より先に読み込む（`electron -r agt-hook.cjs <appDir>`）。
// 通知・ダイアログ・ウィンドウ・トレイのメニュー・ファイルの読み書き・タイマーの由来を記録するだけで、アプリの振る舞いは変えない（元の関数をそのまま呼ぶ）。
// Playwright からは electronApp.evaluate(() => globalThis.__agt.…) で読む。
// 未検証（アプリの上では）：実装ができた時点で README §3.7 の自己確認で働くことを確かめる。働かなければ手順書はすべて「実施不可（道具）」。
// ファイルの読み書きとタイマーの記録は、Electron なしで tools/hook-selftest.cjs（electron を差し替えて読み込む）で先に確かめられる（修正3周目）。
'use strict';

const electron = require('electron');
const { app, BrowserWindow, Notification, Tray, dialog, powerMonitor } = electron;

const HOOK_LOADED_AT = new Date().toISOString(); // アプリのコードより前。起動からの時間の基準（TC-AGT-10 の手順4）
const rec = { notifications: [], notificationEvents: [], dialogs: [], windows: [], trayMenus: [], power: [], idleQueries: [], fileAccess: [], fileWrites: [], timerTicks: [] };
const shownNotifications = []; // 通知のオブジェクト（clickNotification 用。rec には入れない）
const now = () => new Date().toISOString();
const text = (v) => (v === undefined || v === null ? null : String(v));
let emulating = null; // power()・clickNotification() で出している間だけ 'emulated'。それ以外に届いたイベントは OS から（'os'）

// タイマーの由来（修正3周目 M-01・M-03）。
// setTimeout・setInterval（globalThis と require('timers') の両方）を包み、コールバックを AsyncLocalStorage の中で動かす。
// その中（await・fs のコールバック・その中で予約したタイマーを含む）で起きた fileAccess・fileWrites に `origin` を付ける：
//   origin: null …タイマーの外（起動の処理・IPC・powerMonitor のイベントなど）から呼ばれた
//   origin: { timerId, kind: 'timeout'|'interval', delayMs, armedAt, parentId, rootId }
//     parentId …このタイマーを予約したときに動いていたタイマー（なければ null＝タイマーの外で予約した）
//     rootId   …予約のつながりの先頭のタイマー（setTimeout を自分で予約し直す 1分ごとの処理は、先頭が同じになる）
// これで「起動時の判定」（タイマーの外か、起動時に予約した即時のタイマー）と「1分ごとの処理」（1分ごとに発火するタイマーのつながり）を
// 記録の上で見分ける（TC-AGT-10 #5）。待ち時間が AGT_TICK_MIN_MS（既定 30000）以上のタイマーが発火するたびに timerTicks に残す
// （1分ごとの処理が夜間・週末も動き続けたことの対照。TC-AGT-31 #7）。
// 限界：timers/promises・ワーカー・子プロセス・renderer のタイマーは包めない（その場合 origin は null になり、
// 1分ごとの処理の判定の記録にも origin が付かない。手順書はそれを対照で見つけて「実施不可（道具）」にする）。
// 元の関数をそのまま呼び、引数・戻り値（Timeout）・例外・this は変えない。
const { AsyncLocalStorage } = require('async_hooks');
const util = require('util');
const timerCtx = new AsyncLocalStorage();
const TICK_MIN_MS = Number(process.env.AGT_TICK_MIN_MS) || 30000;
const TICK_MAX_ENTRIES = 50000;
let timerSeq = 0;
let timerTicksDropped = 0;
const origin = () => {
  const s = timerCtx.getStore();
  return s ? { timerId: s.id, kind: s.kind, delayMs: s.delayMs, armedAt: s.armedAt, parentId: s.parentId, rootId: s.rootId } : null;
};
function wrapTimer(holder, name, kind) {
  const orig = holder && holder[name];
  if (typeof orig !== 'function') return;
  const wrapped = function (fn, delay, ...rest) {
    if (typeof fn !== 'function') return orig.call(this, fn, delay, ...rest);
    const parent = timerCtx.getStore();
    const id = ++timerSeq;
    const info = { id, kind, delayMs: Math.max(0, Number(delay) || 0), armedAt: now(), parentId: parent ? parent.id : null, rootId: parent ? parent.rootId : id };
    function cb(...a) {
      if (info.delayMs >= TICK_MIN_MS) {
        if (rec.timerTicks.length < TICK_MAX_ENTRIES) rec.timerTicks.push({ at: now(), timerId: info.id, kind: info.kind, delayMs: info.delayMs, parentId: info.parentId, rootId: info.rootId });
        else timerTicksDropped++;
      }
      return timerCtx.run(info, () => fn.apply(this, a));
    }
    return orig.call(this, cb, delay, ...rest);
  };
  if (orig[util.promisify.custom]) wrapped[util.promisify.custom] = orig[util.promisify.custom];
  holder[name] = wrapped;
}
{
  const timers = require('timers');
  for (const h of [globalThis, timers]) {
    wrapTimer(h, 'setTimeout', 'timeout');
    wrapTimer(h, 'setInterval', 'interval');
  }
}

// 通知。show() の呼び出しに加え、OS が表示したこと（'show'）・OS からのクリック（'click'）・表示の失敗（'failed'）を記録する。
// リスナーを足すだけで、アプリのリスナーとその順序は変えない（Codex 指摘 M-05）
const origShow = Notification.prototype.show;
Notification.prototype.show = function (...args) {
  const index = shownNotifications.length;
  rec.notifications.push({ at: now(), index, title: text(this.title), body: text(this.body) });
  shownNotifications.push(this);
  for (const ev of ['show', 'click', 'close', 'failed']) {
    this.on(ev, () => rec.notificationEvents.push({ at: now(), index, event: ev, source: emulating ?? 'os' }));
  }
  return origShow.apply(this, args);
};

// powerMonitor の契機（ロック解除・復帰など）。OS から届いたものと power() で出したものを分けて記録する
// getSystemIdleTime の呼び出し時刻も記録する。設計 5.1.1・実装ガイド S10 では、朝の通知をまだ出していない日の
// 1分ごとの処理（tick）がこれを呼ぶので、tick がいつ走ったかの証拠になる（TC-AGT-02 の #4。修正2周目 M-05）
app.whenReady().then(() => {
  for (const ev of ['unlock-screen', 'lock-screen', 'resume', 'suspend', 'user-did-become-active']) {
    powerMonitor.on(ev, () => rec.power.push({ at: now(), event: ev, source: emulating ?? 'os' }));
  }
  const origIdle = powerMonitor.getSystemIdleTime;
  if (typeof origIdle === 'function') {
    powerMonitor.getSystemIdleTime = function (...args) {
      const v = origIdle.apply(this, args);
      rec.idleQueries.push({ at: now(), value: v });
      return v;
    };
  }
});

// ファイルの読み書き（修正2周目 M-01・M-11、修正3周目 M-01・M-11・N3-2）。
// - fileAccess：停止通知ファイル（名前に stop-events を含むもの）の stat・読み取り・open の時刻と origin。
//   新ツールは起動直後と 1分ごとの処理で停止通知を stat／読む（設計 3.1.2）ので、判定がいつ・どの契機で走ったかの証拠になる（TC-AGT-10）
// - fileWrites：書き込みの時刻・ファイル名・親フォルダ名・成否・エラーコード・origin。対象は
//   writeFile・appendFile・open の書き込みモード（文字のフラグ 'w'・'a'・'+' と、数値のフラグ O_WRONLY・O_RDWR・O_APPEND・O_CREAT・O_TRUNC）、
//   rename・copyFile（移動先・写し先を `to` に残す。移動元が reports の外でも、移動先が reports なら reports への書き込み）、
//   createWriteStream（開けたら ok: true、開けなければ ok: false）。
//   JTT が停止通知を書こうとして失敗したこと（TC-AGT-06 の #7）、新ツールの日次 md の保存が失敗したこと（TC-AGT-22 の #3）、
//   reports への書き込みがないこと（TC-AGT-31）の証拠。パスは名前と親フォルダ名だけを残す（利用者名を含むパスを残さない）
//   ファイル記述子（fd）・FileHandle への書き込み（fs.write・handle.write）は記録しない（開いた open は記録される）。
// 元の関数をそのまま呼び、引数・戻り値・例外は変えない。
const fs = require('fs');
const path = require('path');
const WATCH_READ = /stop-events/i;
const where = (p) => {
  try {
    if (typeof p === 'number' || (p && typeof p === 'object' && !Buffer.isBuffer(p) && !(p instanceof URL) && typeof p.fd === 'number')) return { file: null, dir: null, fd: true };
    const s = typeof p === 'string' ? p : Buffer.isBuffer(p) ? p.toString() : p instanceof URL ? decodeURIComponent(p.pathname) : String(p);
    return { file: path.basename(s), dir: path.basename(path.dirname(s)) };
  } catch {
    return { file: null, dir: null };
  }
};
const C = fs.constants || {};
const WRITE_BITS = (C.O_WRONLY | 0) | (C.O_RDWR | 0) | (C.O_APPEND | 0) | (C.O_CREAT | 0) | (C.O_TRUNC | 0);
const isWriteFlag = (f) => (typeof f === 'string' ? /[wa+]/.test(f) : typeof f === 'number' ? (f & WRITE_BITS) !== 0 : false);
const TWO_PATHS = new Set(['rename', 'renameSync', 'copyFile', 'copyFileSync']);
function wrapFs(target, name, baseKind, how) {
  const orig = target && target[name];
  if (typeof orig !== 'function') return;
  target[name] = function (...args) {
    const p = args[0];
    // open は書き込みモードなら fileWrites、それ以外は（停止通知なら）fileAccess。フラグは文字でも数値でもよい（修正3周目 N3-2）
    const flags = typeof args[1] === 'function' || args[1] === undefined || args[1] === null ? 'r' : args[1];
    const kind = name === 'open' || name === 'openSync' ? (isWriteFlag(flags) ? 'write' : 'read') : baseKind;
    const from = origin(); // 呼び出した時点の由来（コールバック・then の時点ではなく）
    const note = (_p, ok, code, extra) => {
      const w = where(p);
      if (kind === 'read' && !WATCH_READ.test(w.file || '')) return;
      const to = TWO_PATHS.has(name) ? { to: where(args[1]) } : {};
      (kind === 'read' ? rec.fileAccess : rec.fileWrites).push({ at: now(), op: `${how}.${name}`, ...w, ...to, ok, code: code ?? null, origin: from, ...(extra || {}) });
    };
    if (how === 'sync') {
      try {
        const r = orig.apply(this, args);
        note(p, true, null);
        return r;
      } catch (e) {
        note(p, false, e && e.code);
        throw e;
      }
    }
    if (how === 'promise') {
      let r;
      try {
        r = orig.apply(this, args);
      } catch (e) {
        note(p, false, e && e.code);
        throw e;
      }
      return Promise.resolve(r).then(
        (v) => (note(p, true, null), v),
        (e) => {
          note(p, false, e && e.code);
          throw e;
        },
      );
    }
    // callback 形式：最後の引数が関数なら包む
    const cb = args[args.length - 1];
    if (typeof cb === 'function') {
      args[args.length - 1] = function (err, ...rest) {
        note(p, !err, err && err.code);
        return cb.call(this, err, ...rest);
      };
    } else {
      note(p, true, null, { noCallback: true });
    }
    return orig.apply(this, args);
  };
}
for (const n of ['stat', 'readFile', 'open']) wrapFs(fs, n, 'read', 'cb');
for (const n of ['statSync', 'readFileSync', 'openSync']) wrapFs(fs, n, 'read', 'sync');
for (const n of ['stat', 'readFile', 'open']) wrapFs(fs.promises, n, 'read', 'promise');
for (const n of ['writeFile', 'appendFile', 'rename', 'copyFile']) wrapFs(fs, n, 'write', 'cb');
for (const n of ['writeFileSync', 'appendFileSync', 'renameSync', 'copyFileSync']) wrapFs(fs, n, 'write', 'sync');
for (const n of ['writeFile', 'appendFile', 'rename', 'copyFile']) wrapFs(fs.promises, n, 'write', 'promise');
{
  const origStream = fs.createReadStream;
  fs.createReadStream = function (p, ...rest) {
    const w = where(p);
    if (WATCH_READ.test(w.file || '')) rec.fileAccess.push({ at: now(), op: 'stream.createReadStream', ...w, ok: true, code: null, origin: origin() });
    return origStream.call(this, p, ...rest);
  };
  // 書き込みのストリーム（修正3周目 N3-2）。'open'・'error' を emit の包みで見る（リスナーを足すと、エラーの扱いが変わるため足さない）
  const origWStream = fs.createWriteStream;
  if (typeof origWStream === 'function') {
    fs.createWriteStream = function (p, ...rest) {
      const w = where(p);
      const from = origin();
      const s = origWStream.call(this, p, ...rest);
      let noted = false;
      const origEmit = s.emit;
      s.emit = function (ev, ...a) {
        if (!noted && (ev === 'open' || ev === 'error')) {
          noted = true;
          rec.fileWrites.push({ at: now(), op: 'stream.createWriteStream', ...w, ok: ev === 'open', code: ev === 'error' ? (a[0] && a[0].code) ?? null : null, origin: from });
        }
        return origEmit.call(this, ev, ...a);
      };
      return s;
    };
  }
}

// ダイアログ（エラー・確認）
for (const name of ['showMessageBox', 'showMessageBoxSync', 'showErrorBox']) {
  const orig = dialog[name];
  if (typeof orig !== 'function') continue;
  dialog[name] = function (...args) {
    const opts = args.find((a) => a && typeof a === 'object' && !(a instanceof BrowserWindow)) || {};
    rec.dialogs.push({ at: now(), kind: name, title: text(opts.title ?? args[0]), message: text(opts.message ?? args[1]) });
    return orig.apply(this, args);
  };
}

// トレイのメニュー
const origSetMenu = Tray.prototype.setContextMenu;
Tray.prototype.setContextMenu = function (menu) {
  rec.trayMenus.push({ at: now(), menu });
  return origSetMenu.call(this, menu);
};

function flatItems(menu) {
  const out = [];
  for (const item of menu ? menu.items : []) {
    if (item.type === 'separator') continue;
    out.push(item);
    if (item.submenu) out.push(...flatItems(item.submenu));
  }
  return out;
}
const lastMenu = () => (rec.trayMenus.length ? rec.trayMenus[rec.trayMenus.length - 1].menu : null);

// ウィンドウ。作成・表示・読み込み完了・終了の時刻と、その時点の URL・タイトル・画面の種類を記録する（Codex 指摘 M-08）。
// 画面の種類（kind）は URL のファイル名（morning.html → morning）。TC-AGT-05・10・11 の「いつ・どの画面が出たか」に使う
const kindOf = (url) => {
  const m = /([A-Za-z0-9_-]+)\.html(?:[?#].*)?$/.exec(url || '');
  return m ? m[1] : null;
};
// 注意：'created' は URL の読み込みの前に記録されるので kind が null になる。画面の種類はウィンドウ ID で引く
// （agt-lib.mjs の kindById・windowEvents。修正2周目 M-08）
app.on('browser-window-created', (_e, win) => {
  const id = win.id;
  const snap = (event) => {
    let url = null;
    let title = null;
    try {
      url = win.webContents.getURL();
      title = win.getTitle();
    } catch {
      /* 終了の後は読めない */
    }
    rec.windows.push({ at: now(), id, event, url, title, kind: kindOf(url) });
  };
  snap('created');
  win.on('show', () => snap('show'));
  win.webContents.on('did-finish-load', () => snap('loaded'));
  win.on('closed', () => rec.windows.push({ at: now(), id, event: 'closed' }));
  // show: true で作られた場合は 'show' が来ないことがあるため、読み込み後に表示中なら 'visible' を記録する
  win.webContents.on('did-finish-load', () => {
    if (win.isVisible()) snap('visible');
  });
});

globalThis.__agt = {
  /** 記録の写し（JSON にできる形だけ） */
  rec() {
    return {
      hookLoadedAt: HOOK_LOADED_AT,
      notifications: rec.notifications,
      notificationEvents: rec.notificationEvents,
      dialogs: rec.dialogs,
      windows: rec.windows,
      power: rec.power,
      idleQueries: rec.idleQueries,
      fileAccess: rec.fileAccess,
      fileWrites: rec.fileWrites,
      timerTicks: rec.timerTicks,
      timerTicksDropped,
      tickMinMs: TICK_MIN_MS,
      trayLabels: flatItems(lastMenu()).map((i) => i.label),
      openWindows: BrowserWindow.getAllWindows().map((w) => ({ id: w.id, title: w.getTitle(), url: w.webContents.getURL(), visible: w.isVisible() })),
    };
  },
  /** トレイのメニュー項目を名前で押す（OS のトレイは触らない） */
  clickTray(label) {
    const item = flatItems(lastMenu()).find((i) => i.label === label);
    if (!item) throw new Error(`tray item not found: ${label}`);
    item.click(undefined, BrowserWindow.getFocusedWindow() ?? undefined);
    return true;
  },
  /** index 番目（0 始まり）に出た通知のクリックの代わりに 'click' イベントを出す */
  clickNotification(index) {
    const n = shownNotifications[index];
    if (!n) throw new Error(`notification not found: ${index}`);
    emulating = 'emulated';
    try {
      n.emit('click');
    } finally {
      emulating = null;
    }
    return true;
  },
  /** powerMonitor のイベントを出す（ロック解除・スリープ復帰の代わり）。rec.power には source: 'emulated' で残る */
  power(eventName) {
    emulating = 'emulated';
    try {
      powerMonitor.emit(eventName);
    } finally {
      emulating = null;
    }
    return true;
  },
};
