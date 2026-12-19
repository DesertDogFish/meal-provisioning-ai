// Тесты scripts/metrics-report.mjs: агрегат ПО КАРТОЧКЕ, а не по строке, и детект заполнителей.
// Закрывают реальную регрессию: Number(String('нет').replace(/[^\d.]/g,'')) === Number('') === 0,
// из-за чего 25 строк «нет» превращались в измеренные нули и ломали медиану t_code.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copyScriptsFixture, openScriptsFixture } from './lib/test-fixtures.mjs';
import { median, nearestRankPercentile, percentile } from './lib/metrics/queries.mjs';
import { parseMetricLines } from '../dsh-orchestrator/lib/services/iteration-journal.mjs';
import { openStore } from './lib/store/index.mjs';

const fixture = openScriptsFixture({ id: import.meta.url, files: ['metrics-report.mjs'] });
let dir;

const HEADER = '| дата | карточка | t_code, мин | t_review, мин | раунды | гейтов | флейки | файлов | дерево | итог | заметка |\n|---|---|---|---|---|---|---|---|---|---|---|';
const ROW = (date, card, tCode, tReview, files = 5, tree = 10, note = '') =>
  `| ${date} | ${card} | ${tCode} | ${tReview} | 1 | 2 | 0 | ${files} | ${tree} | PASS | ${note} |`;

function makeProject({ rows = [], stages = [] }) {
  dir = fixture.reset('metrics-report').dir;
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  // k5887: рантайм читает журнал метрик из store, markdown - рендер; тест сеет тем же импортом.
  const metricsText = [HEADER, ...rows].join('\n');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), metricsText, 'utf8');
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try { store.journals.iterations.importRows(parseMetricLines(metricsText)); } finally { store.close(); }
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
    if (dir && dir !== fixture.dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('«нет» и «~» — это отсутствие данных, а НЕ нули (регресс медианы)', () => {
    makeProject({ rows: [ROW('2026-12-12', 'k1', 'нет', 'нет'), ROW('2026-12-12', 'k2', '30', 'нет'), ROW('2026-12-12', 'k3', '40', '~')] });
    const j = JSON.parse(run().out);
    expect(j.tCode.median).toBe(35);
    expect(j.tCode.n).toBe(2);
  });

  it('медиана и p90 - из queries.mjs: ожидания считаются теми же функциями, а не вручную', () => {
    const values = [10, 20, 30, 41];
    makeProject({ rows: values.map((v, i) => ROW('2026-12-12', `k${i}`, String(v), '4')) });
    const j = JSON.parse(run().out);
    expect(j.tCode.median).toBe(median(values));
    expect(j.tCode.p90).toBe(nearestRankPercentile([...values].sort((a, b) => a - b), 0.9));
    expect(j.tCode.n).toBe(values.length);
  });

  it('p90 - ближайший ранг (значение из выборки), а не интерполяция: вывод отчёта не меняется', () => {
    const sorted = [10, 20, 30, 40];
    expect(nearestRankPercentile(sorted, 0.9)).toBe(40);
    expect(percentile(sorted, 0.9)).toBe(37);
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
        ROW('2026-12-12', 'k3', '10', '5'), 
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

  it('§14.2 derived: читает store и печатает метрики; без store — честное нет данных', () => {
    makeProject({ rows: [ROW('2026-12-12', 'k1', '20', '5')] });
    const now = Date.now();
    const iso = (ms) => new Date(ms).toISOString();
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      store.columns.save({ id: 'todo', title: 'Todo', position: 1 });
      store.columns.save({ id: 'in_progress', title: 'In Progress', position: 2 });
      store.columns.save({ id: 'done', title: 'Done', position: 3 });
      store.cards.create({
        id: 'k1', columnId: 'done', title: 'Готовая', status: 'done',
        createdAt: iso(now - 3 * 3600_000), doneAt: iso(now - 3600_000),
      });
      store.events.append({
        kind: 'column_enter', ts: iso(now - 2.5 * 3600_000), cardId: 'k1', actor: 'agent',
        payload: { from: 'todo', to: 'in_progress', reason: null },
      });
      store.measurements.add({
        cardId: 'k1', agent: 'coder-1', startTs: iso(now - 2.5 * 3600_000), finishTs: iso(now - 1.5 * 3600_000),
        stages: [{ name: 'implement', sec: 3600 }],
      });
    } finally {
      store.close();
    }
    const j = JSON.parse(run(['--json', '--days', '30']).out);
    expect(j.derived.status).toBe('ok');
    expect(j.derived.window).toBeTruthy();
    expect(j.derived.metrics.flowEfficiency).toMatchObject({ status: 'ok', value: 66.7, n: 1 });
    expect(j.derived.metrics.throughput).toMatchObject({ status: 'ok', n: 1 });
    expect(j.derived.metrics.changeFailureRate.status).toBe('no-data');
    const text = run(['--days', '30']).out;
    expect(text).toMatch(/§14\.2 производные метрики/);
    expect(text).toMatch(/Flow efficiency/);

    fs.rmSync(path.join(dir, '.dsh'), { recursive: true, force: true });
    const noStore = JSON.parse(run(['--json']).out);
    expect(noStore.derived.status).toBe('no-data');
    expect(noStore.derived.reason).toMatch(/БД store не найдена/);
  });

  it('нет файлов вообще — отчёт не падает', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrep-empty-'));
    copyScriptsFixture(dir, ['metrics-report.mjs']);
    const r = run();
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out).rows).toBe(0);
  });
});
