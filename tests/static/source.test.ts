/**
 * ソース全体の静的検査（テスト設計 2.2.9。TC-STA-01〜09）
 *
 * 調べる場所は helpers/staticScan.ts の SRC_ROOT・APP_ROOT（既定はモックと代役。本実装では環境変数で src/ を指す）。
 * - SRC_ROOT/{core,md,jtt,jira,copilot,features} … ロジック（モック実装）
 * - SRC_ROOT/{main,renderer} … 画面・トレイ・IPC の代役（mocks/impl/main・renderer）
 * - APP_ROOT/package.json … アプリの package.json の代役（mocks/app/package.json）
 * 各検査は、検出器そのものが働くことも小さな例で確かめている（例：赤を含む CSS を検出できる）。
 */
import { extname } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CODE_EXTS, lex, listSrc, readAppPackageJson, readModule, type SrcFile, userFacingText, valueImports } from '../helpers/staticScan';

const code = () => listSrc('', CODE_EXTS);
const BUILD_BETA = process.env.GT_BUILD === 'beta';

// ---------------------------------------------------------------------------
// 色（TC-STA-03）
// ---------------------------------------------------------------------------

const RED_NAMES = [
  'red', 'darkred', 'crimson', 'firebrick', 'indianred', 'tomato', 'orangered', 'salmon', 'darksalmon', 'lightsalmon',
  'lightcoral', 'coral', 'maroon', 'pink', 'lightpink', 'hotpink', 'deeppink', 'palevioletred', 'mediumvioletred',
];

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h *= 60;
  return [h, s, l];
}

const isReddish = ([h, s, l]: [number, number, number]) => (h >= 340 || h <= 20) && s >= 0.2 && l > 0.08 && l < 0.97;

/** 色の指定を抜き出し、赤系（色相 340°〜20° で彩度があるもの・赤系の色名）を返す */
function redColors(text: string): string[] {
  const hits: string[] = [];
  for (const m of text.matchAll(/#([0-9a-f]{3,8})\b/gi)) {
    let hex = m[1];
    if (![3, 4, 6, 8].includes(hex.length)) continue;
    if (hex.length <= 4) hex = [...hex.slice(0, 3)].map((c) => c + c).join('');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    if (isReddish(rgbToHsl(r, g, b))) hits.push(m[0]);
  }
  for (const m of text.matchAll(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/gi)) {
    if (isReddish(rgbToHsl(+m[1], +m[2], +m[3]))) hits.push(m[0]);
  }
  for (const m of text.matchAll(/hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?[\s,]+(\d+(?:\.\d+)?)%[\s,]+(\d+(?:\.\d+)?)%/gi)) {
    const h = ((+m[1] % 360) + 360) % 360;
    if (isReddish([h, +m[2] / 100, +m[3] / 100])) hits.push(m[0]);
  }
  for (const m of text.matchAll(/[a-z-]+/gi)) if (RED_NAMES.includes(m[0].toLowerCase())) hits.push(m[0]);
  return hits;
}

// ---------------------------------------------------------------------------

describe('静的検査', () => {
  // TC-STA-01（REQ-6.1-02, REQ-6.1-06）
  it('TC-STA-01: 依存は共有モジュールだけで、外部通信・自動更新・クラッシュレポートの処理がなく、renderer の CSP は self', () => {
    expect(Object.keys(readAppPackageJson().dependencies ?? {})).toEqual(['@jtt/jira-client']);
    const NET = /^(node:)?(http|https|net|tls|dgram|http2)$/;
    for (const f of code()) {
      expect(valueImports(f.text).filter((m) => NET.test(m)), f.rel).toEqual([]);
      expect(lex(f.text).code, f.rel).not.toMatch(/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bautoUpdater\b|\bcrashReporter\b/);
    }
    const htmls = listSrc('renderer', ['.html']);
    expect(htmls.length).toBeGreaterThan(0);
    for (const h of htmls) expect(h.text, h.rel).toMatch(/Content-Security-Policy"\s+content="default-src 'self'"/);
    // 検出器の確認
    expect(valueImports("import https from 'node:https';")).toEqual(['node:https']);
    expect(valueImports("import type { Agent } from 'node:https';")).toEqual([]);
  });

  // TC-STA-02（REQ-6.1-03, REQ-F3-03, REQ-5.1-03）
  it('TC-STA-02: jtt/* に書き込みの API がなく、名前付きパイプやソケットで JTT につなぐ処理がない', () => {
    const WRITE = /\b(writeFile|writeFileSync|appendFile|appendFileSync|rename|renameSync|unlink|unlinkSync|rm|rmSync|createWriteStream|writeText|truncate)\s*\(/;
    const jtt = listSrc('jtt', CODE_EXTS);
    expect(jtt.length).toBeGreaterThan(0);
    for (const f of jtt) expect(lex(f.text).code, f.rel).not.toMatch(WRITE);
    for (const f of code()) {
      expect(lex(f.text).code, f.rel).not.toMatch(/\bnet\.(connect|createConnection)\s*\(/);
      expect(f.text, f.rel).not.toMatch(/\\\\\.\\pipe|\\\\\\\\\.\\\\pipe/);
    }
    expect(lex('await fs.appendFile(p, x)').code).toMatch(WRITE);
  });

  // TC-STA-03（REQ-3.3-02, REQ-3.1-P5, REQ-7-12）
  it('TC-STA-03: renderer の css・html・js に赤系の色がない', () => {
    const files = listSrc('renderer', ['.css', '.html', '.js', '.ts']);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const text = ['.css', '.html'].includes(extname(f.rel)) ? f.text : lex(f.text).strings.join('\n');
      expect(redColors(text), f.rel).toEqual([]);
    }
    // 検出器の確認
    expect(redColors('a { color: #e53935; background: rgb(200, 30, 40); border-color: hsl(350, 80%, 50%); } .x { color: crimson }')).toHaveLength(4);
    expect(redColors('a { color: #222; background: #2f6fb3; } .ok { color: hsl(140, 60%, 40%); }')).toEqual([]);
  });

  // TC-STA-04（REQ-3.3-01, REQ-3.3-02, REQ-3.1-P5, REQ-3.1-P8, REQ-7-09, REQ-7-12）
  it('TC-STA-04: 画面と通知の文言に禁止語がない', () => {
    const WORDS = ['未達', '遅れ', 'サボ', 'あなた', '連続', 'ストリーク', '未記録', '達成率', '達成度', 'リセット'];
    const files: SrcFile[] = [...listSrc('renderer'), ...listSrc('features', CODE_EXTS), ...listSrc('main', CODE_EXTS)];
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const texts = userFacingText(f).join('\n');
      for (const w of WORDS) expect(texts.includes(w), `${f.rel}: ${w}`).toBe(false);
    }
    expect(lex("const s = '連続記録';").strings).toEqual(['連続記録']);
  });

  // TC-STA-05（REQ-F2-07, REQ-6.3-03）
  it('TC-STA-05: 朝の処理（morning・stalled・IPC の morning:*）から Copilot を使わない', () => {
    for (const name of ['features/morning', 'features/stalled']) {
      const f = readModule(name);
      expect(f, name).not.toBeNull();
      expect(valueImports(f!.text).filter((m) => /copilot\//.test(m)), name).toEqual([]);
      expect(lex(f!.text).code, name).not.toMatch(/\brunCopilot\b|\bstartCopilot\b/);
    }
    const ipc = readModule('main/ipc');
    expect(ipc).not.toBeNull();
    const src = lex(ipc!.text).code;
    const starts = [...src.matchAll(/handle\(\s*['"]morning:[A-Za-z]+['"]/g)].map((m) => m.index!);
    expect(starts.length).toBeGreaterThan(0);
    for (const s of starts) {
      const next = src.slice(s + 1).search(/handle\(\s*['"]/);
      const body = next < 0 ? src.slice(s) : src.slice(s, s + 1 + next);
      expect(body).not.toMatch(/runCopilot|startCopilot|copilot/i);
    }
  });

  // TC-STA-06（REQ-F5-01, REQ-2-01）
  it('TC-STA-06: child_process を読み込むのは copilot/copilotRunner だけで、renderer と preload にはない', () => {
    const importers = code()
      .filter((f) => valueImports(f.text).some((m) => /^(node:)?child_process$/.test(m)))
      .map((f) => f.rel.replace(/\.(c|m)?[jt]s$/, ''));
    expect(importers.filter((r) => r !== 'copilot/copilotRunner')).toEqual([]);
    for (const f of [...listSrc('renderer', CODE_EXTS), ...code().filter((x) => /preload/.test(x.rel))]) {
      expect(f.text, f.rel).not.toMatch(/child_process/);
    }
    expect(valueImports("const { spawn } = require('child_process');")).toEqual(['child_process']);
  });

  // TC-STA-07（REQ-F7-03, REQ-7-04, REQ-5.4-11）
  it('TC-STA-07: 別製品（TimeTracker AX）の名前がなく、jiraConnection は接続設定の baseUrl・auth だけを扱う', () => {
    for (const f of listSrc('')) expect(f.text, f.rel).not.toMatch(/timetracker|ttax/i);
    const jc = readModule('jtt/jiraConnection');
    expect(jc).not.toBeNull();
    const body = lex(jc!.text)
      .code.split('\n')
      .filter((l) => !/^\s*(import|export\s+type|const _check|void _check)/.test(l))
      .join('\n')
      .replace(/(['"`])(?:\\.|(?!\1).)*\1/g, "''");
    const props = [...new Set([...body.matchAll(/\.(\w+)/g)].map((m) => m[1]))];
    expect(props.filter((p) => !['readJiraConnection', 'baseUrl', 'auth', 'exports'].includes(p))).toEqual([]);
  });

  // TC-STA-08（REQ-7-01, REQ-7-11, REQ-7-14, REQ-F7-05, REQ-F8-08）
  it('TC-STA-08: トレイメニューと IPC は設計 1.5・1.6 の α の項目だけで、共有・エクスポート・ランキング・比較・設定画面がない', () => {
    const tray = readModule('main/tray');
    const ipc = readModule('main/ipc');
    expect(tray).not.toBeNull();
    expect(ipc).not.toBeNull();
    const labels = lex(tray!.text).strings.filter((s) => /[ぁ-んァ-ヶ一-龠]/.test(s));
    const ALPHA = ['朝のブリーフィング', '夕の記録', '今日の記録を表示', '目標の取り込み', '記録フォルダを開く', 'config.json を開く', '終了'];
    const BETA = ['期間レポート', '来週の候補'];
    const NOTICE = 'config.json を読めないため既定の設定で動いています';
    expect(labels).toContain('config.json を開く');
    for (const a of ALPHA) expect(labels, a).toContain(a);
    expect(labels.filter((l) => ![...ALPHA, ...BETA, NOTICE].includes(l))).toEqual([]);
    // β の項目は β のビルドだけで出す（α では beta の条件の中にだけ書かれていること）
    if (!BUILD_BETA) {
      for (const b of BETA) {
        const i = tray!.text.indexOf(`'${b}'`) >= 0 ? tray!.text.indexOf(`'${b}'`) : tray!.text.indexOf(`"${b}"`);
        if (i >= 0) expect(tray!.text.slice(Math.max(0, i - 300), i), b).toMatch(/\bif\s*\(\s*[\w.]*beta\b/i);
      }
    }
    const NG = /共有|エクスポート|ランキング|比較|設定画面|share|export|ranking|compare|settings/i;
    for (const l of labels) expect(l, l).not.toMatch(NG);
    const channels = lex(ipc!.text).strings.filter((s) => /^[a-z]+:[A-Za-z]+$/.test(s));
    expect(channels.length).toBeGreaterThan(0);
    for (const c of channels) expect(c, c).not.toMatch(NG);
    if (!BUILD_BETA) expect(channels.filter((c) => /^(report|weekly):/.test(c))).toEqual([]);
  });

  // TC-STA-09（REQ-3.2-01）
  it('TC-STA-09: ソース・同梱プロンプト（コメントを含む）に、使わない根拠の概念の名前がない', () => {
    const NAMES = ['ホーソン', 'ツァイガルニク', 'ザイガルニク', '成長マインドセット', '20秒ルール', 'フレッシュスタート', '社会的証明', 'パブリックコミットメント'];
    const files = listSrc('');
    expect(files.some((f) => f.rel.startsWith('copilot/defaults/'))).toBe(true);
    for (const f of files) for (const n of NAMES) expect(f.text.includes(n), `${f.rel}: ${n}`).toBe(false);
  });
});
