/**
 * 【モック実装】core/state（設計 2.6）
 * 本実装 src/core/state.js に置き換わる。読めない場合は両方 null として扱う。
 */
import type { CoreStateModule } from '../../../targets/core';
import type { AppState } from '../../../targets/types';

const dateOrNull = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export function parseState(text: string): AppState {
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    return {
      morningNotifiedDate: dateOrNull(o?.morningNotifiedDate),
      eveningAutoShownDate: dateOrNull(o?.eveningAutoShownDate),
    };
  } catch {
    return { morningNotifiedDate: null, eveningAutoShownDate: null };
  }
}

export function serializeState(state: AppState): string {
  return JSON.stringify({
    morningNotifiedDate: state.morningNotifiedDate,
    eveningAutoShownDate: state.eveningAutoShownDate,
  });
}

const _check: CoreStateModule = { parseState, serializeState };
void _check;
