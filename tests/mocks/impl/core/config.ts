/**
 * 【モック実装】core/config（設計 2.2・4.1）
 * 本実装 src/core/config.js に置き換わる。テストは tests/subjects.ts 経由でこのモジュールを呼ぶ。
 * ここに書いた振る舞いは「正しい実装の最小形」で、テストが固定する仕様そのもの。
 * 本実装ではここに加えて、ファイルの読み込み・mtime による読み直し（D-08）・警告のログ出力を行う。
 */
import type { CoreConfigModule } from '../../../targets/core';
import type { Config, CopilotPurpose, WeekDay } from '../../../targets/types';

export const DEFAULT_CONFIG: Config = Object.freeze({
  dataDir: null,
  copilot: {
    enabled: false,
    command: 'copilot',
    model: null,
    timeoutSec: 60,
    betaApproved: { periodReport: false, weeklyAdvice: false },
  },
  morning: { notify: true },
  evening: { showAfter: '17:00' },
  stalledGoalDays: 5,
  jtt: { stopEventsFile: null, sharedSettings: null },
  beta: {
    periodReport: { maxMonths: 6 },
    weeklyAdvice: { day: 'fri' },
  },
}) as Config;

const WEEK_DAYS: WeekDay[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function normalizeConfig(raw: unknown): { config: Config; warnings: string[] } {
  const warnings: string[] = [];
  const r = isObj(raw) ? raw : {};
  const d = DEFAULT_CONFIG;

  const pick = <T>(obj: unknown, key: string, ok: (v: unknown) => boolean, def: T, label: string): T => {
    if (!isObj(obj) || !(key in obj) || obj[key] === undefined) return def;
    const v = obj[key];
    if (ok(v)) return v as T;
    warnings.push(`invalid:${label}`);
    return def;
  };
  const isBool = (v: unknown) => typeof v === 'boolean';
  const isStr = (v: unknown) => typeof v === 'string';
  const isStrOrNull = (v: unknown) => v === null || typeof v === 'string';
  const intIn = (min: number, max: number) => (v: unknown) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

  const copilot = isObj(r.copilot) ? r.copilot : {};
  const beta = isObj(r.beta) ? r.beta : {};
  const approved = isObj(copilot.betaApproved) ? copilot.betaApproved : {};

  let dataDir = pick<string | null>(r, 'dataDir', isStrOrNull, d.dataDir, 'dataDir');
  if (dataDir === '') dataDir = null;

  // 未知のキー（Jira の URL・トークン、別製品の連携設定の項目など）は、ここで組み立てないので捨てられる（設計 2.2）
  const config: Config = {
    dataDir,
    copilot: {
      enabled: pick(copilot, 'enabled', isBool, d.copilot.enabled, 'copilot.enabled'),
      command: pick(copilot, 'command', (v) => isStr(v) && (v as string).length > 0, d.copilot.command, 'copilot.command'),
      model: pick<string | null>(copilot, 'model', isStrOrNull, d.copilot.model, 'copilot.model'),
      timeoutSec: pick(copilot, 'timeoutSec', intIn(10, 300), d.copilot.timeoutSec, 'copilot.timeoutSec'),
      betaApproved: {
        periodReport: pick(approved, 'periodReport', isBool, false, 'copilot.betaApproved.periodReport'),
        weeklyAdvice: pick(approved, 'weeklyAdvice', isBool, false, 'copilot.betaApproved.weeklyAdvice'),
      },
    },
    morning: { notify: pick(r.morning, 'notify', isBool, d.morning.notify, 'morning.notify') },
    evening: {
      showAfter: pick(
        r.evening,
        'showAfter',
        (v) => isStr(v) && /^([01]\d|2[0-3]):[0-5]\d$/.test(v as string),
        d.evening.showAfter,
        'evening.showAfter',
      ),
    },
    stalledGoalDays: pick(r, 'stalledGoalDays', intIn(1, 30), d.stalledGoalDays, 'stalledGoalDays'),
    jtt: {
      stopEventsFile: pick<string | null>(r.jtt, 'stopEventsFile', isStrOrNull, null, 'jtt.stopEventsFile'),
      sharedSettings: pick<string | null>(r.jtt, 'sharedSettings', isStrOrNull, null, 'jtt.sharedSettings'),
    },
    beta: {
      periodReport: {
        maxMonths: pick(beta.periodReport, 'maxMonths', intIn(1, 120), d.beta.periodReport.maxMonths, 'beta.periodReport.maxMonths'),
      },
      weeklyAdvice: {
        day: pick<WeekDay>(
          beta.weeklyAdvice,
          'day',
          (v) => WEEK_DAYS.includes(v as WeekDay),
          d.beta.weeklyAdvice.day,
          'beta.weeklyAdvice.day',
        ),
      },
    },
  };
  return { config, warnings };
}

const ALPHA: CopilotPurpose[] = ['goalsExtract', 'stuckDraft', 'daily'];

export function isCopilotAllowed(config: Config, purpose: CopilotPurpose): boolean {
  if (config.copilot.enabled !== true) return false;
  if (ALPHA.includes(purpose)) return true;
  if (purpose === 'periodReport' || purpose === 'weeklyAdvice') {
    return config.copilot.betaApproved[purpose] === true;
  }
  return false;
}

const _check: CoreConfigModule = { DEFAULT_CONFIG, normalizeConfig, isCopilotAllowed };
void _check;
