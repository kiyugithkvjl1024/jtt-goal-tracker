/**
 * 【モック実装】features/scheduler（設計 5.1.1・D-37）
 * 本実装 src/features/scheduler.js に置き換わる。
 * 本実装では、ここに加えて1分ごとの判定ループ（夕の自動表示の判定を含む）と powerMonitor の契機の受け取りを main 側で行う。
 */
import type { MorningTrigger, SchedulerModule } from '../../../targets/features';
import type { AppState, Config } from '../../../targets/types';
import { toDateStr } from '../core/dateUtil';

export function shouldNotifyMorning({
  now,
  config,
  state,
  idleSec,
  trigger,
}: {
  now: Date;
  config: Config;
  state: AppState;
  idleSec: number;
  trigger: MorningTrigger;
}): boolean {
  if (config.morning.notify !== true) return false;
  if (state.morningNotifiedDate === toDateStr(now)) return false; // 1日1回
  // 時刻では打ち切らない。その日最初の操作が夕方以降でも1回出す（要件 F2・D-37）
  // 1分ごとの処理（tick）は、PC を操作している（アイドル 60 秒未満）ときだけ。
  // 日付が変わった時点でアイドルでも、その日まだ出していなければ、その後の最初の操作の tick で拾う（5.1.1）
  if (trigger === 'tick' && !(idleSec < 60)) return false;
  return true;
}

const _check: SchedulerModule = { shouldNotifyMorning };
void _check;
