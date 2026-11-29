// エージェント実行テストの共通の関数（agent-tests/README.md §3.3）。Playwright の Electron 起動を使う。
// 未検証：実装ができた時点で README §3.7 の自己確認（TC-AGT-00a〜00d）で確かめる。
// 1件ごとに beginCase(id, 合否基準の行) → check(no, …) → saveResult(…) の順に呼ぶ。checks はケースごとに消える。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const HOOK = resolve(fileURLToPath(new URL('./agt-hook.cjs', import.meta.url)));
const checks = [];
/** 実行中のケース（beginCase で作り、saveResult で消す） */
let current = null;

/**
 * アプリをソースから、記録フックつきで起動する。
 * インストール版は executablePath を渡す（フックは NODE_OPTIONS で読み込む。README §3.3）。
 * @param {{ name: string, appDir?: string, executablePath?: string, evidenceDir: string, env?: Record<string,string> }} o
 */
export async function launchApp(o) {
  mkdirSync(join(o.evidenceDir, 'recorder'), { recursive: true });
  const env = { ...process.env, GT_RECORDER_DIR: join(o.evidenceDir, 'recorder'), ...(o.env ?? {}) };
  const app = o.executablePath
    ? await electron.launch({ executablePath: o.executablePath, args: [], env: { ...env, NODE_OPTIONS: `--require "${HOOK}"` } })
    : await electron.launch({ args: ['-r', HOOK, o.appDir], cwd: o.appDir, env });
  const startedAt = Date.now();
  return {
    app,
    startedAt,
    rec: () => app.evaluate(() => globalThis.__agt.rec()),
    tray: (label) => app.evaluate((_e, l) => globalThis.__agt.clickTray(l), label),
    power: (ev) => app.evaluate((_e, n) => globalThis.__agt.power(n), ev),
    clickNotification: (i) => app.evaluate((_e, n) => globalThis.__agt.clickNotification(n), i),
    /** 自己確認用：main プロセスで通知を1件出す（renderer の Notification ではない。README §3.7） */
    notifyFromMain: (title) =>
      app.evaluate(({ Notification }, t) => {
        new Notification({ title: t }).show();
        return true;
      }, title),
    /** 自己確認用：main プロセスでメッセージボックスを出し、1秒後に閉じる（AbortSignal。dialogs に記録されることを見る） */
    dialogFromMain: (title) =>
      app.evaluate(({ dialog }, t) => {
        const ac = new AbortController();
        setTimeout(() => ac.abort(), 1000);
        return dialog.showMessageBox({ title: t, message: t, buttons: ['OK'], signal: ac.signal }).then(() => true);
      }, title),
    /** URL かタイトルが pattern に合う画面が開くまで待つ（既定 10 秒） */
    async waitWindow(pattern, timeoutMs = 10_000) {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        for (const w of app.windows()) if (pattern.test(w.url()) || pattern.test(await w.title())) return w;
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error(`window not opened: ${pattern}`);
    },
    async saveRec(evidenceDir, file = `rec-${o.name}.json`) {
      writeFileSync(join(evidenceDir, file), JSON.stringify(await app.evaluate(() => globalThis.__agt.rec()), null, 2));
    },
    close: () => app.close(),
  };
}

export async function shot(page, evidenceDir, name) {
  const file = `${name}.png`;
  await page.screenshot({ path: join(evidenceDir, file), fullPage: true });
  return file;
}

export const text = (page) => page.innerText('body');

/** selector に当たる要素の色・太字・アイコンの有無 */
export const styles = (page, selector) =>
  page.$$eval(selector, (els) =>
    els.map((e) => {
      const s = getComputedStyle(e);
      return { text: e.innerText, color: s.color, background: s.backgroundColor, fontWeight: s.fontWeight, className: e.className, hasIcon: !!e.querySelector('img,svg,i') };
    }),
  );

/**
 * 1件の手順書を始める。前のケースの checks を消し、合否基準の表の行（# と「確かめること」）を期待する行として覚える。
 * saveResult はこの行がすべて1回ずつ記録されたときだけ「合格」にする（Codex 指摘 M-08）。
 * @param {string} id  例 'TC-AGT-10'
 * @param {{ no: number, name: string }[]} rows  手順書の合否基準の表の全行
 */
export function beginCase(id, rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('beginCase: 合否基準の行を渡してください');
  checks.length = 0;
  current = { id, rows: rows.map((r) => ({ no: Number(r.no), name: String(r.name) })), startedAt: new Date().toISOString() };
  return current;
}

/**
 * 合否基準の1行を記録する。no は合否基準の表の # と同じ番号。
 * 例：check(2, '停止から60秒以内に出る', '0 < 秒 <= 60', `${sec} 秒`, sec > 0 && sec <= 60, ['timing.json'])
 */
export function check(no, name, expected, actual, pass, evidence = []) {
  if (!current) throw new Error('check: 先に beginCase を呼んでください');
  if (typeof pass !== 'boolean') throw new Error(`check #${no}: pass には真偽値を渡してください（受け取った型：${typeof pass}）`);
  checks.push({ no: Number(no), name, expected: String(expected), actual: typeof actual === 'string' ? actual : JSON.stringify(actual), pass, evidence });
  return pass;
}

/**
 * result.json を書く。
 * - 合否基準の行がそろっていない（欠け・重複・表にない行）、または1行でも pass が false なら「不合格」。
 * - verdict に渡せるのは '実施不可' だけ（道具・前提の問題）。'合格' を外から指定することはできない。
 */
export function saveResult(evidenceDir, id, { verdict, notes = '' } = {}) {
  if (!current || current.id !== id) throw new Error(`saveResult: beginCase('${id}', …) で始めたケースではありません`);
  if (verdict !== undefined && verdict !== '実施不可') throw new Error("saveResult: verdict に指定できるのは '実施不可' だけです");
  const expectedNos = current.rows.map((r) => r.no);
  const got = checks.map((c) => c.no);
  const missing = expectedNos.filter((n) => !got.includes(n));
  const duplicated = [...new Set(got.filter((n, i) => got.indexOf(n) !== i))];
  const unknown = got.filter((n) => !expectedNos.includes(n));
  const complete = !missing.length && !duplicated.length && !unknown.length;
  const v = verdict ?? (complete && checks.every((c) => c.pass) ? '合格' : '不合格');
  const problems = [
    missing.length ? `合否基準の行が欠けている：#${missing.join(', #')}` : '',
    duplicated.length ? `同じ行を2回以上記録した：#${duplicated.join(', #')}` : '',
    unknown.length ? `合否基準の表にない行：#${unknown.join(', #')}` : '',
  ].filter(Boolean);
  const out = {
    id,
    date: new Date().toISOString().slice(0, 10),
    startedAt: current.startedAt,
    finishedAt: new Date().toISOString(),
    verdict: v,
    expectedRows: current.rows,
    complete,
    checks: [...checks].sort((a, b) => a.no - b.no),
    notes: [notes, ...problems].filter(Boolean).join(' / '),
  };
  writeFileSync(join(evidenceDir, 'result.json'), JSON.stringify(out, null, 2));
  current = null;
  checks.length = 0;
  return out;
}

const ms = (t) => (typeof t === 'number' ? t : Date.parse(t));

/**
 * rec().windows から、ウィンドウ ID ごとの画面の種類（その ID の記録のうち最初の null でない kind）を返す。
 * 'created' は URL の読み込みの前に記録されるので kind が null になる。kind は ID で引く（修正2周目 M-08）
 */
export function kindById(windows) {
  const m = new Map();
  for (const w of windows) if (w.kind && !m.has(w.id)) m.set(w.id, w.kind);
  return m;
}

/**
 * kind の画面（ID で引く。kind が null なら種類を問わない）の記録のうち、event が events に含まれ、
 * 時刻が since 以上 until 未満のものを返す。例：windowEvents(ws, null, t1, t2, ['created']) …その間に作られたウィンドウすべて
 */
export function windowEvents(windows, kind, since = 0, until = Infinity, events = ['created', 'show', 'visible']) {
  const kinds = kindById(windows);
  const t0 = ms(since);
  const t1 = until === Infinity ? Infinity : ms(until);
  return windows.filter((w) => events.includes(w.event) && (kind === null || kinds.get(w.id) === kind) && ms(w.at) >= t0 && ms(w.at) < t1);
}

/**
 * rec().windows から、kind の画面が since 以降に最初に実際に表示された記録（'show' か 'visible'）を返す。
 * 'loaded'（読み込み完了）は表示されていなくても来るので数えない（修正2周目 M-01）。kind は ID で引く
 */
export function firstShown(windows, kind, since = 0) {
  return windowEvents(windows, kind, since, Infinity, ['show', 'visible'])[0] ?? null;
}

/**
 * 時刻の並び（ISO 文字列か ms）の間隔（秒）を返す。1分ごとの処理の間隔の確かめに使う（TC-AGT-02・10）
 */
export function intervalsSec(times) {
  const t = times.map(ms).sort((a, b) => a - b);
  return t.slice(1).map((v, i) => (v - t[i]) / 1000);
}

/**
 * rec().fileAccess を「判定の記録」にまとめる。mergeSec 秒以内に続く記録（1回の判定の stat と読み取り）を1件にし、
 * 時刻と origin はまとめた中の最初の記録のものにする（TC-AGT-10。修正3周目 M-01）
 * @returns {{ at: string, lastAt: string, origin: object|null, count: number }[]}
 */
export function judgments(fileAccess, mergeSec = 2) {
  const a = [...fileAccess].sort((x, y) => ms(x.at) - ms(y.at));
  const out = [];
  for (const r of a) {
    const last = out[out.length - 1];
    if (last && ms(r.at) - ms(last.lastAt) <= mergeSec * 1000) {
      last.lastAt = r.at;
      last.count++;
      continue;
    }
    out.push({ at: r.at, lastAt: r.at, origin: r.origin ?? null, count: 1 });
  }
  return out;
}

/**
 * rec().timerTicks から、1分ごとの処理のタイマーのつながり（rootId）を返す（修正3周目 M-01・M-03）。
 * 同じ rootId の発火の間隔に 55〜65 秒のものが minCount 件以上あり、55 秒より短い間隔がないもの
 * （スリープなどで空いた長い間隔は許す。30 秒ごとなど別の周期のタイマーは入らない）
 */
export function loopRoots(timerTicks, { minSec = 55, maxSec = 65, minCount = 2 } = {}) {
  const by = new Map();
  for (const t of timerTicks) {
    if (!by.has(t.rootId)) by.set(t.rootId, []);
    by.get(t.rootId).push(t.at);
  }
  const roots = [];
  for (const [root, times] of by) {
    const iv = intervalsSec(times);
    if (iv.filter((s) => s >= minSec && s <= maxSec).length >= minCount && iv.every((s) => s >= minSec)) roots.push(root);
  }
  return roots;
}

/**
 * 判定の記録（judgments の1件）の契機を返す（修正3周目 M-01。README §3.3）。
 * - 'startup'：origin が null（タイマーの外＝起動の処理などから呼ばれた）。または、タイマーの外で予約した待ち 1 秒以下の setTimeout
 *   （起動の処理の中で即時に予約した判定。1分ごとの処理の1回目を即時に走らせる作りもこれに入る＝起動直後に同じ判定を1回行っている）。
 *   または、タイマーの外で予約した待ち 10 秒以下の setTimeout で、1分ごとの処理のつながり（roots）でないもの（起動時の判定を少し遅らせる作り）
 * - 'periodic'：1分ごとの処理のつながり（roots）のタイマー、または setInterval の中
 * - 'other'：それ以外（待ちの長い単発のタイマーなど）
 * 壁時計の分にそろえて1回目を予約する作り（待ちが 0〜60 秒で変わる）を 'startup' と取り違えないよう、
 * TC-AGT-10 の手順4 は時計の秒が 10〜50 のときに起動する（待ちが 10 秒以上になり、つながりは roots に入る）。
 */
export function triggerOf(j, roots) {
  const o = j && j.origin;
  if (!o) return 'startup';
  if (o.kind === 'timeout' && o.parentId === null && o.delayMs <= 1000) return 'startup';
  if (o.kind === 'interval' || roots.includes(o.rootId)) return 'periodic';
  if (o.kind === 'timeout' && o.parentId === null && o.delayMs <= 10000) return 'startup';
  return 'other';
}

/**
 * 1分ごとの処理の発火（timerTicks のうち roots のもの）の空きのうち、maxGapSec 秒を超えるものを返す（TC-AGT-31 #7。修正3周目 M-03）。
 * since〜最初の発火、最後の発火〜until の空きも含める。空きの中に power の suspend と resume の両方があれば sleep: true（PC が眠っていた）
 */
export function tickGaps(timerTicks, roots, power = [], { since, until, maxGapSec = 130 } = {}) {
  const t = timerTicks.filter((x) => roots.includes(x.rootId)).map((x) => ms(x.at)).sort((a, b) => a - b);
  const edges = [...(since !== undefined ? [ms(since)] : []), ...t, ...(until !== undefined ? [ms(until)] : [])];
  const gaps = [];
  for (let i = 1; i < edges.length; i++) {
    const sec = (edges[i] - edges[i - 1]) / 1000;
    if (sec <= maxGapSec) continue;
    const inGap = (ev) => power.some((p) => p.event === ev && ms(p.at) >= edges[i - 1] && ms(p.at) <= edges[i]);
    gaps.push({ from: new Date(edges[i - 1]).toISOString(), to: new Date(edges[i]).toISOString(), sec, sleep: inGap('suspend') && inGap('resume') });
  }
  return gaps;
}

/**
 * rec().fileWrites のうち、親フォルダ名が dir か、移動先・写し先（to）の親フォルダ名が dir のもの（since 以上 until 未満）。
 * file を渡すと、ファイル名（または移動先の名前）が file に合うものだけ（文字列は前方一致、RegExp はそのまま。修正3周目 M-11・N3-2）
 */
export function writesInto(fileWrites, dir, { since = 0, until = Infinity, file = null } = {}) {
  const t0 = ms(since);
  const t1 = until === Infinity ? Infinity : ms(until);
  const fileOk = (name) => file === null || (typeof name === 'string' && (file instanceof RegExp ? file.test(name) : name.startsWith(file)));
  return fileWrites.filter((w) => {
    const t = ms(w.at);
    if (t < t0 || t >= t1) return false;
    const here = w.dir === dir && fileOk(w.file);
    const there = w.to && w.to.dir === dir && fileOk(w.to.file);
    return here || there;
  });
}
