/**
 * 静的検査（TC-STA）の共通部品。ソースファイルを文字列として読み込んで調べる。
 *
 * 調べる場所
 * - GT_SRC_ROOT（既定：tests/mocks/impl。src/ の代役）… src/** に当たるフォルダ
 * - GT_APP_ROOT（既定：tests/mocks/app）… アプリの package.json があるフォルダ
 * 本実装ができたら、環境変数で src/ とアプリのフォルダを指す（例：GT_SRC_ROOT=../src GT_APP_ROOT=..）。
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SRC_ROOT = process.env.GT_SRC_ROOT
  ? resolve(process.env.GT_SRC_ROOT)
  : fileURLToPath(new URL('../mocks/impl/', import.meta.url));
export const APP_ROOT = process.env.GT_APP_ROOT
  ? resolve(process.env.GT_APP_ROOT)
  : fileURLToPath(new URL('../mocks/app/', import.meta.url));

export const CODE_EXTS = ['.js', '.cjs', '.mjs', '.ts'];

export interface SrcFile {
  /** SRC_ROOT からの相対パス（`/` 区切り） */
  rel: string;
  abs: string;
  text: string;
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (name === 'node_modules') return [];
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** SRC_ROOT/sub の配下のファイル（拡張子で絞る） */
export function listSrc(sub = '', exts?: string[]): SrcFile[] {
  return walk(join(SRC_ROOT, sub))
    .filter((p) => !exts || exts.includes(extname(p)))
    .map((abs) => ({ abs, rel: relative(SRC_ROOT, abs).replace(/\\/g, '/'), text: readFileSync(abs, 'utf8') }));
}

/** 拡張子なしのモジュール名（例 `jira/jiraService`）から .js / .ts を探して読む */
export function readModule(relNoExt: string): SrcFile | null {
  for (const ext of CODE_EXTS) {
    const abs = join(SRC_ROOT, relNoExt + ext);
    if (existsSync(abs)) return { abs, rel: relNoExt + ext, text: readFileSync(abs, 'utf8') };
  }
  return null;
}

export function readAppPackageJson(): { dependencies?: Record<string, string> } {
  return JSON.parse(readFileSync(join(APP_ROOT, 'package.json'), 'utf8'));
}

// ---------------------------------------------------------------------------
// JS/TS の簡易な字句分け（コメント・文字列・正規表現リテラルを見分ける）
// ---------------------------------------------------------------------------

export interface Lexed {
  /** コメントを除いたコード（文字列はそのまま残す） */
  code: string;
  /** 文字列リテラルの中身（テンプレートリテラルを含む） */
  strings: string[];
  /** コメントの中身 */
  comments: string[];
}

const REGEX_PREV = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);

export function lex(src: string): Lexed {
  let code = '';
  const strings: string[] = [];
  const comments: string[] = [];
  let i = 0;
  let lastSig = ''; // 直前の意味のある文字（正規表現か割り算かの判定用）
  let lastWord = '';
  // テンプレートリテラルの `${ … }` の入れ子。各要素はその式の中の `{` の深さ
  const exprStack: number[] = [];

  /** i はテンプレートの文字列部分の先頭。`${` か閉じの ` で止まる */
  const readTemplateChunk = () => {
    let s = '';
    while (i < src.length) {
      const ch = src[i];
      if (ch === '\\') {
        s += src[i + 1] ?? '';
        code += src.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === '`') {
        code += ch;
        i++;
        strings.push(s);
        lastSig = '`';
        lastWord = '';
        return;
      }
      if (ch === '$' && src[i + 1] === '{') {
        strings.push(s);
        code += '${';
        i += 2;
        exprStack.push(0);
        lastSig = '{';
        lastWord = '';
        return;
      }
      s += ch;
      code += ch;
      i++;
    }
    strings.push(s);
  };

  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (exprStack.length && (c === '{' || c === '}')) {
      if (c === '{') exprStack[exprStack.length - 1]++;
      else if (exprStack[exprStack.length - 1] === 0) {
        // `${ … }` の終わり。テンプレートの文字列部分に戻る
        exprStack.pop();
        code += '}';
        i++;
        readTemplateChunk();
        continue;
      } else exprStack[exprStack.length - 1]--;
    }
    if (c === '`') {
      code += c;
      i++;
      readTemplateChunk();
      continue;
    }
    if (c === '/' && n === '/') {
      const end = src.indexOf('\n', i);
      const stop = end < 0 ? src.length : end;
      comments.push(src.slice(i + 2, stop));
      i = stop;
      continue;
    }
    if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? src.length : end + 2;
      comments.push(src.slice(i + 2, stop - 2));
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\') {
          s += src[j + 1] ?? '';
          j += 2;
          continue;
        }
        if (src[j] === '\n') break;
        s += src[j];
        j++;
      }
      strings.push(s);
      code += src.slice(i, j + 1);
      i = j + 1;
      lastSig = c;
      lastWord = '';
      continue;
    }
    if (c === '/' && (lastSig === '' || REGEX_PREV.has(lastSig) || ['return', 'typeof', 'case', 'of', 'in'].includes(lastWord))) {
      // 正規表現リテラル
      let j = i + 1;
      let inClass = false;
      while (j < src.length && src[j] !== '\n') {
        if (src[j] === '\\') {
          j += 2;
          continue;
        }
        if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) break;
        j++;
      }
      j++;
      while (j < src.length && /[a-z]/i.test(src[j])) j++;
      code += src.slice(i, j);
      i = j;
      lastSig = ')';
      lastWord = '';
      continue;
    }
    code += c;
    if (!/\s/.test(c)) {
      lastSig = c;
      if (/[A-Za-z_$]/.test(c)) {
        let j = i;
        while (j < src.length && /[\w$]/.test(src[j])) j++;
        lastWord = src.slice(i, j);
        code += src.slice(i + 1, j);
        lastSig = 'a';
        i = j;
        continue;
      }
      lastWord = '';
    }
    i++;
  }
  return { code, strings, comments };
}

/** 値として読み込む import / require のモジュール名（`import type` は除く） */
export function valueImports(src: string): string[] {
  const { code } = lex(src);
  const out: string[] = [];
  for (const m of code.matchAll(/\bimport\s+(?!type\b)(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/g)) out.push(m[1]);
  for (const m of code.matchAll(/\bexport\s+(?!type\b)[^'";]*?\sfrom\s*['"]([^'"]+)['"]/g)) out.push(m[1]);
  for (const m of code.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]);
  for (const m of code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]);
  return out;
}

/** HTML・CSS は全文、JS/TS は文字列リテラルだけを「画面と通知の文言」として返す */
export function userFacingText(file: SrcFile): string[] {
  const ext = extname(file.rel);
  if (ext === '.html' || ext === '.css') return [file.text];
  return lex(file.text).strings;
}
