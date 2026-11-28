/**
 * 【モック実装】jtt/stopEvents（設計 2.5・3.1.2）
 * 本実装 src/jtt/stopEvents.js に置き換わる。
 * このファイルに書き込む処理を持たない（設計 1.4・3.1.2）。
 */
import type { JttStopEventsModule } from '../../../targets/jtt-jira-copilot';
import type { StopEventsReaderAddition } from '../../../targets/proposed';
import type { AppState, Config, DailyDoc, Deps, StopEvent } from '../../../targets/types';
import { minutesOfDay, parseHHMM, toDateStr } from '../core/dateUtil';
import { hasRawSection } from '../md/dailyMd';

export function parseStopEvents(text: string): { events: StopEvent[]; skipped: number } {
  const events: StopEvent[] = [];
  let skipped = 0;
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    if (!line.trim()) continue;
    try {
      const o = JSON.parse(line) as { v?: unknown; type?: unknown; at?: unknown };
      const at = typeof o.at === 'string' ? new Date(o.at) : null;
      if (o.v !== 1 || o.type !== 'stop' || !at || Number.isNaN(at.getTime())) {
        skipped++;
        continue;
      }
      events.push({ at });
    } catch {
      skipped++; // 書き込み途中の最終行も読み飛ばす
    }
  }
  return { events, skipped };
}

export function hasEveningTrigger(events: StopEvent[], today: string, showAfterMin: number): boolean {
  return events.some((e) => toDateStr(e.at) === today && minutesOfDay(e.at) >= showAfterMin);
}

export function shouldCheckEvening({
  now,
  config,
  state,
  todayDoc,
}: {
  now: Date;
  config: Config;
  state: AppState;
  todayDoc: DailyDoc | null;
}): boolean {
  const today = toDateStr(now);
  if (minutesOfDay(now) < parseHHMM(config.evening.showAfter, '17:00')) return false;
  if (state.eveningAutoShownDate === today) return false;
  if (todayDoc && hasRawSection(todayDoc)) return false;
  return true;
}

/** 設計 8.5 の readStopEvents（型は targets/proposed.ts）。ファイルがない・読めない場合は events [] */
export async function readStopEvents(path: string, fs: Deps['fs']): Promise<{ events: StopEvent[]; skipped: number }> {
  try {
    const st = await fs.stat(path);
    if (!st) return { events: [], skipped: 0 };
    const text = await fs.readText(path);
    if (text === null) return { events: [], skipped: 0 };
    return parseStopEvents(text);
  } catch {
    return { events: [], skipped: 0 };
  }
}

const _check: JttStopEventsModule & StopEventsReaderAddition = {
  parseStopEvents,
  hasEveningTrigger,
  shouldCheckEvening,
  readStopEvents,
};
void _check;
