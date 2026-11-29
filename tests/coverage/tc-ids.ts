/**
 * test-design.md 2.1 の表の「略号」と「件数」（自動のみ）。自動ケースは全 144件（うち β 24件）。
 * 手動テストの削減（manual-reduction-log.md）で、TC-MAN から移した 17件（STP-06、CPL-08・09、MOR-13・14、STL-03、GIM-06、
 * EVE-12、STK-08、DGN-16〜21、WAD-09（β）、STA-10）を足した。
 * Codex のレビュー（codex-manual-review.md）の修正1周目で、WAD-10（β。M-02）と PRP-06（β。M-03）を足した。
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
  STP: 6,
  CON: 2,
  JIRA: 5,
  CPL: 9,
  PRM: 3,
  TXT: 2,
  MAP: 2,
  MOR: 14,
  STL: 3,
  GIM: 6,
  EVE: 12,
  STK: 8,
  DGN: 21,
  SCH: 3,
  WAD: 10,
  PRP: 6,
  STA: 10,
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
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `TC-WAD-${String(n).padStart(2, '0')}`),
  ...[1, 2, 3, 4, 5, 6].map((n) => `TC-PRP-0${n}`),
];

export function allAutoCaseIds(): string[] {
  return Object.entries(AUTO_CASE_COUNTS).flatMap(([mod, n]) =>
    Array.from({ length: n }, (_, i) => `TC-${mod}-${String(i + 1).padStart(2, '0')}`),
  );
}
