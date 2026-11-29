/**
 * features/periodReport（β。テスト設計 2.2.8。TC-PRP-01〜06。06 は手動テストから移した分（Codex 指摘 M-03 の対応））
 * TC-PRP-04 は設計 4.8（D-33）の β の追加語で確かめる。評価語は弾き、事実の記述は通す（テスト設計 3章 #5 は解消済み）。
 */
import { expect, it } from 'vitest';
import { describeBeta } from '../../helpers/beta';
import { makeDeps } from '../../helpers/deps';
import { at, dailyPath, fixture, GOALS_MD, makeConfig, makeDoc, standardGoals, standardPaths, standardWorklogs } from '../../helpers/fixtures';
import { norm } from '../../helpers/memFs';
import { dailyGenerate, dateUtil, morning, periodReport, reportMd, scheduler, state, weeklyAdvice } from '../../subjects';
import type { DailyDoc } from '../../targets/types';

const G1 = (progress: string | null, hours: number) => ({ id: 'G1', name: '設計レビューの質を上げる', progress, work: [{ key: 'PROJ-123', hours }] });
const G2 = { id: 'G2', name: 'テスト自動化を広げる', progress: null, work: [{ key: 'PROJ-200', hours: 1.0 }] };

function docs(): DailyDoc[] {
  return [
    makeDoc('2026-11-24', {
      goals: [G1('観点表を作った', 1.5)],
      learnings: ['L1'],
      ifThens: ['もし朝、最初に計測を始めたときなら、PROJ-123 のテストを書く'],
      raw: { highlights: [{ text: 'PROJ-123 〇〇の実装', goalId: null }], stuck: [{ text: '詰まりの原文S1', origin: 'self' }] },
    }),
    makeDoc('2026-11-25', {
      goals: [G1('指摘が修正に反映された', 2.0), G2],
      outside: [{ key: 'PROJ-456', hours: 0.5 }],
      learnings: ['L2'],
      raw: { highlights: [{ text: '雑務の整理', goalId: null }], stuck: [{ text: '詰まりの原文S2', origin: 'draftAsIs' }] },
    }),
    makeDoc('2026-11-26', { goals: [G2] }),
  ];
}

describeBeta('features/periodReport（β）', () => {
  // TC-PRP-01（REQ-F8-11）
  it('TC-PRP-01: 期間は当日以前で、終了日から maxMonths か月まで', () => {
    const base = { today: '2026-11-27', maxMonths: 6 };
    expect(periodReport.validateRange({ ...base, from: '2026-05-27', to: '2026-11-27' })).toBe(true); // (a)
    expect(periodReport.validateRange({ ...base, from: '2026-05-26', to: '2026-11-27' })).toBe(false); // (b)
    expect(periodReport.validateRange({ ...base, from: '2026-11-01', to: '2026-11-28' })).toBe(false); // (c)
  });

  // TC-PRP-02（REQ-F8-02, 03, 04, 05）
  it('TC-PRP-02: 目標ごとに日付つきの前進・ハイライト原文・関連作業の合計を並べ、分かったことは共通に置く', () => {
    const r = periodReport.collectReport({ from: '2026-11-24', to: '2026-11-26', goals: standardGoals(), docs: docs() });
    const g1 = r.goals.find((g) => g.id === 'G1')!;
    expect(g1.progress).toEqual([
      { date: '2026-11-24', text: '観点表を作った' },
      { date: '2026-11-25', text: '指摘が修正に反映された' },
    ]);
    expect(g1.highlights).toEqual([{ date: '2026-11-24', text: 'PROJ-123 〇〇の実装' }]);
    expect(g1.work).toEqual([{ key: 'PROJ-123', hours: 3.5 }]);
    const text = reportMd.serializeReport(r);
    expect(text).toContain('- PROJ-123（3.5h）');
    const g2part = text.split('## G2: テスト自動化を広げる')[1].split('\n## ')[0];
    expect(g2part).toContain('この期間は前進の記録がありません');
    expect(r.commonLearnings.items).toEqual([
      { date: '2026-11-24', text: 'L1' },
      { date: '2026-11-25', text: 'L2' },
    ]);
    expect(text.split('## 分かったこと（共通）')[0]).not.toMatch(/L1|L2/); // 目標別には入らない
    expect(r.outside.highlights).toEqual([{ date: '2026-11-25', text: '雑務の整理' }]);
  });

  // TC-PRP-03（REQ-F8-10）
  it('TC-PRP-03: 入力は ID・名前・目印、前進・関連作業・分かったこと・ハイライトだけ（なぜ・詰まり・if-then・仮案そのままの日の分かったことは除く）', () => {
    const d = docs();
    const r = periodReport.collectReport({ from: '2026-11-24', to: '2026-11-26', goals: standardGoals(), docs: d });
    const text = periodReport.buildReportInput(r, standardGoals(), d);
    for (const s of ['G1', '設計レビューの質を上げる', 'レビュー指摘が採用され修正につながった', '観点表を作った', 'PROJ-123（3.5h）', 'L1', 'PROJ-123 〇〇の実装']) {
      expect(text, s).toContain(s);
    }
    for (const s of ['手戻りを減らしたいから', '詰まりの原文S1', '詰まりの原文S2', 'もし朝', 'L2']) expect(text, s).not.toContain(s);
  });

  // TC-PRP-04（REQ-F8-06, REQ-F8-07）
  it('TC-PRP-04: 前進のない目標の要約、評価語（達成した・不足している）、達成率の表記を含む出力は不合格', () => {
    const opts = { goalIds: ['G1', 'G2'], goalsWithProgress: ['G1'], allowedKeys: ['PROJ-123', 'PROJ-200', 'PROJ-456'] };
    const ok = '### G1\n- 前進の要約: 観点表ができ、指摘が修正に反映された\n## 分かったこと（共通）\n- 要約: 環境差分の確認を先にすると進めやすい';
    expect(periodReport.validateReportOutput(ok, opts).ok).toBe(true); // (a)
    expect(periodReport.validateReportOutput(`${ok}\n### G2\n- 前進の要約: CI を整えた`, opts).ok).toBe(false); // (b)
    expect(periodReport.validateReportOutput(ok.replace('観点表ができ、指摘が修正に反映された', 'G1 を達成した'), opts).ok).toBe(false); // (c)
    expect(periodReport.validateReportOutput(ok.replace('環境差分の確認を先にすると進めやすい', 'レビューが不足している'), opts).ok).toBe(false); // (d)
    expect(periodReport.validateReportOutput(ok.replace('観点表ができ、指摘が修正に反映された', '達成率 80%'), opts).ok).toBe(false); // (e)
    // (f) 事実の記述（％・「不足分」）は評価語として弾かない（設計 4.8・D-33）
    expect(periodReport.validateReportOutput(ok.replace('観点表ができ、指摘が修正に反映された', 'カバレッジを 80% にし、不足分のテストを足した'), opts).ok).toBe(true);
  });

  // TC-PRP-05（REQ-F8-09）
  it('TC-PRP-05: AI の要約の有無で見出しの並びは同じで、要約なしでも日別の記録はそろう', () => {
    const base = periodReport.collectReport({ from: '2026-11-24', to: '2026-11-26', goals: standardGoals(), docs: docs() });
    const withAi = {
      ...base,
      generated: true,
      goals: base.goals.map((g) => (g.id === 'G1' ? { ...g, summary: '観点表ができた' } : g)),
      commonLearnings: { ...base.commonLearnings, summary: '確認を先にする' },
    };
    const a = reportMd.serializeReport(base);
    const b = reportMd.serializeReport(withAi);
    const heads = (t: string) => t.split('\n').filter((l) => /^#{1,3} /.test(l));
    expect(heads(a)).toEqual(heads(b));
    expect(a.split('\n')).toContain('- 要約:');
    for (const s of ['- 2026-11-24: 観点表を作った', '- 2026-11-25: 指摘が修正に反映された', '- 2026-11-24: PROJ-123 〇〇の実装', '- PROJ-123（3.5h）', '- 2026-11-24: L1']) {
      expect(a, s).toContain(s);
    }
  });
});

// ---------------------------------------------------------------------------
// 手動テストから移した分（Codex 指摘 M-03。TC-MAN-31 の「1週間ふだんどおりに使っても自動では生成しない」のうち、
// 時計を進めて features の自動の流れで確かめられる部分）。main の契機（起動・復帰・再起動）とつながった実際の版は TC-AGT-31。
// F9 の loadWeeklyCandidates も毎日呼ぶので、実装ガイドでは F9 を作る S19 の完了条件（修正2周目。S18 では F9 がモックのまま）。
// ---------------------------------------------------------------------------

describeBeta('features/periodReport（β・TC-MAN から移した分）', () => {
  const P = standardPaths();
  const OK_DAILY = fixture('copilot/daily-output-ok.md');
  const WEEKLY_OUT = '### G1\n- 候補: 観点表を使うと、目印に近づく可能性がある\n- 根拠: 2026-11-26「前進」PROJ-123';

  // TC-PRP-06（REQ-F8-01）
  it('TC-PRP-06: β の2用途を承認済みにして、週をまたぐ7日間（11-26〜12-02）に朝・夕・F9 の自動の流れを毎日流しても、期間レポートの生成・書き込みはない', async () => {
    const config = makeConfig({ copilot: { enabled: true, betaApproved: { periodReport: true, weeklyAdvice: true } } });
    const t = makeDeps({
      now: at('2026-11-26', '08:30'),
      config,
      files: { [P.goalsFile]: GOALS_MD },
      copilot: (req) =>
        req.purpose === 'daily'
          ? { ok: true, text: OK_DAILY }
          : req.purpose === 'weeklyAdvice'
            ? { ok: true, text: WEEKLY_OUT }
            : { ok: true, text: '- 要約: X' },
    });
    const days = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'];
    expect([...new Set(days.map((d) => dateUtil.isoWeekId(d)))]).toEqual(['2026-W48', '2026-W49']); // 週をまたぐ
    let st = state.parseState('');
    for (const d of days) {
      // 朝：起動・ロック解除・1分ごとの処理の判定（main が自動で呼ぶ）と、朝の確定（本人の操作で呼ぶ保存）
      t.deps.clock.now = () => at(d, '08:30');
      for (const trigger of ['startup', 'unlock', 'tick'] as const) {
        if (scheduler.shouldNotifyMorning({ now: at(d, '08:30'), config, state: st, idleSec: 5, trigger })) st = { ...st, morningNotifiedDate: d };
      }
      expect(await morning.commitMorning({ selected: ['PROJ-123 〇〇の実装'], rewrites: [] }, t.deps)).toEqual({ ok: true });
      // 夕：記録 → 日次生成 → F9 の候補の生成と導線の判定。main は設定曜日だけ呼ぶが、ここでは毎日呼んで広く確かめる
      t.deps.clock.now = () => at(d, '17:40');
      const submitted = await dailyGenerate.submitEvening(
        { highlights: [{ text: 'PROJ-123 〇〇の実装', goalId: null }], stuck: null, ifThen: null, shownDraftKeys: [] },
        standardWorklogs(),
        t.deps,
      );
      if (submitted.needsAi) await dailyGenerate.generateDaily(d, standardWorklogs(), t.deps, submitted.sessionStuck);
      await weeklyAdvice.loadWeeklyCandidates(t.deps);
      st = { ...st, eveningAutoShownDate: d };
    }
    // 7日分の daily md ができ、F9 の生成も呼ばれている（自動の流れが実際に動いた）
    for (const d of days) expect(t.fs.get(dailyPath(d)), d).not.toBeNull();
    expect(t.copilotCalls.some((c) => c.purpose === 'weeklyAdvice')).toBe(true);
    // 期間レポートは自動では作らない：reports/ への書き込みがなく、期間レポートの用途で Copilot を呼んでいない
    expect(t.fs.writtenPaths().filter((p) => p.startsWith(norm(P.reportsDir)))).toEqual([]);
    expect(t.copilotCalls.filter((c) => c.purpose === 'periodReport' || c.templateName === 'period-report')).toEqual([]);
  });
});
