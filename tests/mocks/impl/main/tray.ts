/**
 * 【静的検査用の代役】main/tray（設計 1.5）
 * 本実装 src/main/tray.js に置き換わる。TC-STA-08 がメニュー項目の文字列を抜き出して調べる。
 * Electron の Tray・Menu は使わず、メニューの組み立て（ラベルと動作名）だけを置いている。
 */

export interface TrayItem {
  label: string;
  action: string;
  enabled?: boolean;
}

export function buildTrayMenuTemplate({
  beta,
  configBroken,
  hasTodayDaily,
}: {
  beta: boolean;
  configBroken: boolean;
  hasTodayDaily: boolean;
}): TrayItem[] {
  const items: TrayItem[] = [];
  if (configBroken) {
    items.push({ label: 'config.json を読めないため既定の設定で動いています', action: 'none', enabled: false });
  }
  items.push(
    { label: '朝のブリーフィング', action: 'open-morning' },
    { label: '夕の記録', action: 'open-evening' },
    { label: '今日の記録を表示', action: 'open-today', enabled: hasTodayDaily },
    { label: '目標の取り込み', action: 'open-goals-import' },
  );
  if (beta) {
    // β の項目。α のビルドでは beta=false で、項目自体を出さない
    items.push({ label: '期間レポート', action: 'open-report' }, { label: '来週の候補', action: 'open-weekly' });
  }
  items.push(
    { label: '記録フォルダを開く', action: 'open-data-dir' },
    { label: 'config.json を開く', action: 'open-config' },
    { label: '終了', action: 'quit' },
  );
  return items;
}
