/**
 * test-design.md 2.1 の表の「略号」と「件数」（自動のみ）。自動ケースは全 125件（うち β 21件）。
 * test-design.md を改訂したら、ここも合わせて直す。
 */
export const AUTO_CASE_COUNTS: Record<string, number> = {
  CFG: 6,
  PATH: 2,
  DATE: 2,
  GMD: 4,
  DMD: 5,
  WMD: 2,
  RMD: 1,
  STP: 5,
  CON: 2,
  JIRA: 5,
  CPL: 7,
  PRM: 3,
  TXT: 2,
  MAP: 2,
  MOR: 12,
  STL: 2,
  GIM: 5,
  EVE: 11,
  STK: 7,
  DGN: 15,
  SCH: 3,
  WAD: 8,
  PRP: 5,
  STA: 9,
};

/** 種別が「自動（β）」のケース（test-design.md 2.2） */
export const BETA_CASES = [
  'TC-CFG-06',
  'TC-DATE-02',
  'TC-WMD-01',
  'TC-WMD-02',
  'TC-RMD-01',
  'TC-CPL-07',
  'TC-MOR-08',
  'TC-MOR-09',
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `TC-WAD-0${n}`),
  ...[1, 2, 3, 4, 5].map((n) => `TC-PRP-0${n}`),
];

export function allAutoCaseIds(): string[] {
  return Object.entries(AUTO_CASE_COUNTS).flatMap(([mod, n]) =>
    Array.from({ length: n }, (_, i) => `TC-${mod}-${String(i + 1).padStart(2, '0')}`),
  );
}
