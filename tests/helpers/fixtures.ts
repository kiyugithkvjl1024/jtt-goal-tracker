/**
 * フィクスチャの読み込みと、標準データ（テスト設計 0.4）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as configMod, dailyMd, goalsMd, paths as pathsMod } from '../subjects';
import type { Config, DailyDoc, Goal, Paths, Worklog } from '../targets/types';

export const FIXTURES_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));

/** 改行は `\n` に揃えて返す（Windows で CRLF に変換されてチェックアウトされても同じ結果にする） */
export function fixture(rel: string): string {
  return readFileSync(join(FIXTURES_DIR, rel), 'utf8').replace(/\r\n/g, '\n');
}

export function fixtureJson<T>(rel: string): T {
  return JSON.parse(fixture(rel)) as T;
}

// ---------------------------------------------------------------------------
// 標準データ
// ---------------------------------------------------------------------------

/** 当日：2026-11-26（木） */
export const TODAY = '2026-11-26';

/** ローカル時刻の Date（月は 1 始まり） */
export function at(date: string, hhmm = '12:00', sec = 0): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, sec);
}

export const GOALS_MD = fixture('goals/goals.md');

export function standardGoals(): Goal[] {
  return goalsMd.parseGoals(GOALS_MD).goals;
}

export function standardWorklogs(): Worklog[] {
  return fixtureJson<Worklog[]>('worklogs/standard.json');
}

/** 既定値に部分的な上書きを足した Config（normalizeConfig を通す） */
export function makeConfig(raw: Record<string, unknown> = {}): Config {
  return configMod.normalizeConfig(raw).config;
}

export const enabledConfig = (extra: Record<string, unknown> = {}): Config =>
  makeConfig({ ...extra, copilot: { enabled: true, ...((extra.copilot as object) ?? {}) } });

/** テストで共通に使うパス：userData=/ud、documents=/docs、appData=/ad、dataDir=/data/gt */
export const BASE = { userData: '/ud', documents: '/docs', appData: '/ad' };
export const DATA_DIR = '/data/gt';

export function standardPaths(cfg: Config = makeConfig({ dataDir: DATA_DIR })): Paths {
  return pathsMod.resolvePaths({ ...BASE, config: { ...cfg, dataDir: cfg.dataDir ?? DATA_DIR } });
}

export function dailyPath(date: string, p: Paths = standardPaths()): string {
  return pathsMod.dailyFile(p, date);
}

/** 部分的な指定から DailyDoc を作る */
export function makeDoc(
  date: string,
  patch: {
    generated?: boolean;
    stuckDraftKeys?: string[];
    morning?: Partial<DailyDoc['morning']>;
    goals?: DailyDoc['results']['goals'];
    outside?: DailyDoc['results']['outside'];
    learnings?: string[];
    ifThens?: string[];
    raw?: Partial<DailyDoc['raw']>;
    extraSections?: DailyDoc['extraSections'];
  } = {},
): DailyDoc {
  const d = dailyMd.emptyDaily(date);
  return {
    ...d,
    generated: patch.generated ?? d.generated,
    stuckDraftKeys: patch.stuckDraftKeys ?? [],
    morning: { ...d.morning, ...(patch.morning ?? {}) },
    results: { goals: patch.goals ?? [], outside: patch.outside ?? [] },
    learnings: patch.learnings ?? [],
    ifThens: patch.ifThens ?? [],
    raw: { ...d.raw, ...(patch.raw ?? {}) },
    extraSections: patch.extraSections ?? [],
  };
}
