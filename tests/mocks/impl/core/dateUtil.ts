/**
 * 【モック実装】core/dateUtil（設計 0.1・8.3）
 * 本実装 src/core/dateUtil.js に置き換わる。
 * 日付はローカル時刻で扱う（D-02）。営業日は月〜金、祝日なし（D-03）。
 */
import type { CoreDateUtilModule } from '../../../targets/core';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

function parse(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(dateStr: string, n: number): string {
  const d = parse(dateStr);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

export function isBusinessDay(dateStr: string): boolean {
  const wd = parse(dateStr).getDay();
  return wd >= 1 && wd <= 5;
}

export function businessDaysBefore(dateStr: string, n: number): string[] {
  const out: string[] = [];
  let cur = dateStr;
  while (out.length < n) {
    cur = addDays(cur, -1);
    if (isBusinessDay(cur)) out.push(cur);
  }
  return out;
}

/** ISO 週の木曜日を基準に週年と週番号を求める */
export function isoWeekId(dateStr: string): string {
  const d = parse(dateStr);
  const wd = (d.getDay() + 6) % 7; // 月=0 … 日=6
  const thursday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - wd + 3);
  const isoYear = thursday.getFullYear();
  const jan4 = new Date(isoYear, 0, 4);
  const jan4wd = (jan4.getDay() + 6) % 7;
  const week1Monday = new Date(isoYear, 0, 4 - jan4wd);
  const week = Math.round((thursday.getTime() - week1Monday.getTime()) / (7 * 86400000) - 3 / 7) + 1;
  return `${isoYear}-W${pad(week)}`;
}

export function isoWeekRange(weekId: string): { start: string; end: string } {
  const m = /^(\d{4})-W(\d{2})$/.exec(weekId);
  if (!m) throw new Error('invalid weekId');
  const year = Number(m[1]);
  const week = Number(m[2]);
  const jan4 = new Date(year, 0, 4);
  const jan4wd = (jan4.getDay() + 6) % 7;
  const monday = new Date(year, 0, 4 - jan4wd + (week - 1) * 7);
  const start = toDateStr(monday);
  return { start, end: addDays(start, 6) };
}

export function prevWeekId(weekId: string, n: number): string {
  return isoWeekId(addDays(isoWeekRange(weekId).start, -7 * n));
}

export function parseHHMM(text: string, fallback: string): number {
  const re = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const m = re.exec(text) ?? re.exec(fallback);
  if (!m) return 17 * 60;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function secondsToHours(seconds: number): number {
  return Math.round((seconds / 3600) * 10) / 10;
}

export function formatHours(hours: number): string {
  return `${(Math.round(hours * 10) / 10).toFixed(1)}h`;
}

/** 0:00 からの分（ローカル）。モック内部の補助（インターフェース外） */
export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

const _check: CoreDateUtilModule = {
  toDateStr,
  addDays,
  isBusinessDay,
  businessDaysBefore,
  isoWeekId,
  isoWeekRange,
  prevWeekId,
  parseHHMM,
  secondsToHours,
  formatHours,
};
void _check;
