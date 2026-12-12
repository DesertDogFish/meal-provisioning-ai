// Тесты scripts/metrics-report.mjs: агрегат ПО КАРТОЧКЕ, а не по строке, и детект заполнителей.
// Закрывают реальную регрессию: Number(String('нет').replace(/[^\d.]/g,'')) === Number('') === 0,
// из-за чего 25 строк «нет» превращались в измеренные нули и ломали медиану t_code.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir;

const HEADER = '| дата | карточка | t_code, мин | t_review, мин | раунды | гейтов | флейки | файлов | дерево | итог | заметка |\n|---|---|---|---|---|---|---|---|---|---|---|';
const ROW = (date, card, tCode, tReview, files = 5, tree = 10, note = '') =>
  `| ${date} | ${card} | ${tCode} | ${tReview} | 1 | 2 | 0 | ${files} | ${tree} | PASS | ${note} |`;

function makeProject({ rows = [], stages = [] }) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrep-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'metrics-report.mjs'), path.join(dir, 'scripts', 'metrics-report.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'mode-stats.mjs'), path.join(dir, 'scripts', 'mode-stats.mjs'));
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), [HEADER, ...rows].join('\n'), 'utf8');
  const raw = stages.map((s) => JSON.stringify({ kind: 'stage', name: s.name, agent: 'a', sec: s.sec, ...(s.reason ? { reason: s.reason } : {}) }));
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), raw.join('\n'), 'utf8');
}

function run(args = ['--json']) {
  try {
    return { code: 0, out: execFileSync('node', ['scripts/metrics-report.mjs', ...args], { cwd: dir, encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

describe('metrics-report.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('«нет» и «~» — это отсутствие данных, а НЕ нули (регресс медианы)', () => {
    makeProject({ rows: [ROW('2026-12-12', 'k1', 'нет', 'нет'), ROW('2026-12-12', 'k2', '30', 'нет'), ROW('2026-12-12', 'k3', '40', '~')] });
    const j = JSON.parse(run().out);
    // если бы «нет» → 0, медиана t_code упала бы до 0/30/40
    expect(j.tCode.median).toBe(35);
    expect(j.tCode.n).toBe(2);
  });

  it('агрегат по карточке: несколько строк одной карточки не раздувают n', () => {
    makeProject({
      rows: [
        ROW('2026-12-12', 'k1', '10', '5'),
        ROW('2026-12-12', 'k1', '20', '5'),
        ROW('2026-12-12', 'k1', '30', '5'),
        ROW('2026-12-12', 'k2', '50', '5'),
      ],
    });
    const j = JSON.parse(run().out);
    expect(j.cards).toBe(2);
    expect(j.tCode.n).toBe(2);
    // по карточке k1 медиана 20, k2 — 50 → общая медиана 35
    expect(j.tCode.median).toBe(35);
    expect(j.multiLineCards.join()).toContain('k1×3');
  });

  it('t_review с доминирующим заполнителем помечается недостоверным', () => {
    const rows = [];
    for (let i = 0; i < 6; i++) rows.push(ROW('2026-12-12', `k${i}`, '20', '5'));
    rows.push(ROW('2026-12-12', 'k9', '20', '30'));
    makeProject({ rows });
    const j = JSON.parse(run().out);
    expect(j.tReview.reliable).toBe(false);
    expect(j.tReview.fillerValue).toBe(5);
  });

  it('топ-2 этапа по времени считается из этапов', () => {
    makeProject({
      rows: [ROW('2026-12-12', 'k1', '20', '5')],
      stages: [
        { name: 'implement', sec: 600 },
        { name: 'study', sec: 120 },
        { name: 'tests', sec: 60 },
      ],
    });
    const j = JSON.parse(run().out);
    expect(j.top2).toEqual(['implement', 'study']);
    expect(j.stages[0].pct).toBeGreaterThan(70);
  });

  it('разбивка этапов по карточке и тренд долей между итерациями', () => {
    makeProject({
      rows: [
        ROW('2026-12-12', 'k1', '20', '5', 5, 10, '[этапы: study 2 · implement 10 · итого 12]'),
        ROW('2026-12-12', 'k2', '30', '5', 5, 10, '[этапы: study 8 · implement 2 · итого 10]'),
        ROW('2026-12-12', 'k3', '10', '5'), // старая строка без этапов не ломает
      ],
    });
    const j = JSON.parse(run().out);
    expect(j.stagesByCard).toHaveLength(2);
    expect(j.stagesByCard[0]).toMatchObject({ card: 'k1', total: 12, top2: ['implement', 'study'] });
    expect(j.stagesByCard[0].stages[0]).toEqual({ name: 'implement', min: 10, pct: 83 });
    const study = j.stageTrend.find((t) => t.stage === 'study');
    expect(study).toMatchObject({ prevPct: 17, pct: 80, delta: 63 });
  });

  it('блокеры: сумма, доля и топ причин из сырого журнала; interactive отдельно', () => {
    makeProject({
      rows: [ROW('2026-12-12', 'k1', '20', '5')],
      stages: [
        { name: 'implement', sec: 600 },
        { name: 'blocked', reason: 'docker', sec: 300 },
        { name: 'blocked', reason: 'lock', sec: 120 },
        { name: 'interactive', sec: 180 },
      ],
    });
    const j = JSON.parse(run().out);
    // этапы: 1200 с = 20 мин; blocked 420 с = 7 мин (35%); interactive 180 с = 3 мин (15%)
    expect(j.blockers.total).toBe(7);
    expect(j.blockers.share).toBe(35);
    expect(j.blockers.top).toEqual(['docker', 'lock']);
    expect(j.blockers.byReason[0]).toEqual({ reason: 'docker', min: 5, pct: 71 });
    expect(j.blockers.interactive).toEqual({ min: 3, pct: 15 });
  });

  it('blocked без причины в журнале читается как «не указана»', () => {
    makeProject({ stages: [{ name: 'blocked', sec: 60 }] });
    const j = JSON.parse(run().out);
    expect(j.blockers.total).toBe(1);
    expect(j.blockers.byReason[0]).toEqual({ reason: 'не указана', min: 1, pct: 100 });
  });

  it('блокеры по карточке из строки метрики и тренд между карточками', () => {
    makeProject({
      rows: [
        ROW('2026-12-12', 'k1', '20', '5', 5, 10, '[этапы: implement 10 · blocked 2 · итого 12] [блокеры: всего 2 мин из 12 (17%) · docker 2]'),
        ROW('2026-12-12', 'k2', '30', '5', 5, 10, '[этапы: implement 10 · blocked 5 · итого 15] [блокеры: всего 5 мин из 15 (33%) · lock 4 · docker 1]'),
      ],
    });
    const j = JSON.parse(run().out);
    expect(j.blockers.byCard).toHaveLength(2);
    expect(j.blockers.byCard[0]).toMatchObject({ card: 'k1', total: 2, share: 17, top: ['docker'] });
    expect(j.blockers.trend).toMatchObject({ prevCard: 'k1', card: 'k2', prevShare: 17, share: 33, delta: 16 });
    expect(j.blockers.trend.reasons.find((r) => r.reason === 'lock')).toMatchObject({ prevPct: 0, pct: 80, delta: 80 });
  });

  it('текстовый отчёт печатает секцию блокеров', () => {
    makeProject({
      rows: [ROW('2026-12-12', 'k1', '20', '5', 5, 10, '[этапы: implement 10 · blocked 2 · итого 12] [блокеры: всего 2 мин из 12 (17%) · docker 2]')],
      stages: [
        { name: 'implement', sec: 600 },
        { name: 'blocked', reason: 'docker', sec: 120 },
      ],
    });
    const r = run([]);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/блокеры:/);
    expect(r.out).toMatch(/всего 2 мин \(17% времени этапов\)/);
    expect(r.out).toMatch(/interactive \(ожидание руками, НЕ блокер\)/);
  });

  it('нет файлов вообще — отчёт не падает', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrep-empty-'));
    fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'scripts', 'metrics-report.mjs'), path.join(dir, 'scripts', 'metrics-report.mjs'));
  fs.copyFileSync(path.join(ROOT, 'scripts', 'mode-stats.mjs'), path.join(dir, 'scripts', 'mode-stats.mjs'));
    const r = run();
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out).rows).toBe(0);
  });
});
