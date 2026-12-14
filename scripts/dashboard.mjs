#!/usr/bin/env node
// Генератор дашборда разработки (k2244): пересобирает tasks/dashboard.md с нуля.
//
//   node scripts/dashboard.mjs            # то же, что --print
//   node scripts/dashboard.mjs --print    # в stdout, файл не трогается
//   node scripts/dashboard.mjs --write    # перезаписать tasks/dashboard.md целиком
//
// Источники: tasks/retro-log.md (номер итерации), tasks/metrics-log.md (дата и числа),
// .dsh-kanban.json (доска). Секции - в scripts/lib/dashboard-sections.mjs.
import fs from 'node:fs';
import { execSync } from 'node:child_process';

import { activeAgents, parseRawRecords } from './lib/metrics-raw.mjs';
import { applyTrends } from './lib/dashboard-trend.mjs';
import { contentHash, markerWithHash } from './lib/dashboard-sections.mjs';

import {
  boardData, dashboardLegend, moscowNow, parseMetricsRows, parseRetroIterations, renderDashboard, sectionAcceptance, sectionBoard,
  sectionHypotheses, sectionImprovement, sectionEstimateCalibration, sectionFeedback, sectionInject, sectionMetrics, sectionPractices, sectionSnapshot,
  sectionTails,
} from './lib/dashboard-sections.mjs';

const FILE = 'docs/dashboard.md';
const argv = process.argv.slice(2);
const write = argv.includes('--write');

const read = (path) => {
  try { return fs.readFileSync(path, 'utf8'); } catch { return ''; }
};

const parseJson = (text, fallback) => {
  try { return JSON.parse(text); } catch { return fallback; }
};

const retro = parseRetroIterations(read('tasks/retro-log.md'));
const metrics = parseMetricsRows(read('tasks/metrics-log.md'));
const board = parseJson(read('.dsh-kanban.json') || '{}', {});
const pool = parseJson(read('tmp/coder-pool.json') || 'null', null);
const improvement = read('tasks/improvement-cycle.md');
const inject = read('scripts/inject-template.md');
const feedback = read('tasks/agent-feedback.md');
const reviews = read('tasks/reviews.jsonl').split(/\r?\n/).filter(Boolean).map((l) => parseJson(l, {}));
const retroLines = read('tasks/retro-log.md').split(/\r?\n/).filter((l) => l.trim());
// k2503: сырые замеры нужны для сверки оценки с фактом - в metrics-log этих полей нет.
const rawRecords = parseRawRecords(read('tasks/metrics-raw.jsonl'));
// k2529: занятые слоты пула - те же 15 минут «без движения», что у guard.
const activeCoders = activeAgents(rawRecords, { staleMin: 15 }).filter((a) => a.role === 'coder').map((a) => a.agent);

const columns = new Map((board.columns ?? []).map((c) => [c.id, c.title]));
const cards = boardData(board).cards.map((c) => ({ ...c, columnTitle: columns.get(c.columnId) ?? c.columnId }));
const inProgress = cards.filter((c) => c.columnTitle === 'In Progress');
const currentIteration = Number((String(retro.at(-1)?.label ?? '').match(/\d+/) || [])[0] || 0);
const flakeRuns = metrics.slice(-20).filter((r) => {
  const m = String(r.flakes ?? '').match(/(\d+)\s*из\s*(\d+)/);
  return Boolean(m && Number(m[1]) > 0);
}).length;
const gates = [
  { name: 'guard', protects: 'доска, журналы, итерации, дрейф, дашборд', command: 'node scripts/guard.mjs --strict', scripted: true },
  { name: 'spawn-guard', protects: 'бриф и старт субагента', command: 'node scripts/spawn-guard.mjs --agent … --card … --brief …', scripted: true },
  { name: 'parity', protects: 'сходство UI с макетом', command: 'node scripts/parity/full-diff.mjs', scripted: true },
  { name: 'bundle', protects: 'бюджет размера сборки', command: 'npm run build (бюджет размера)', scripted: false },
];
const flakeSum = metrics.slice(-5).reduce((s, r) => s + (Number(r.flakes) || 0), 0);
// k2244: хвосты - реальный guard, а не заглушка. Из самого guard запускать нельзя (рекурсия).
let guardText = null;
let guardError = null;
if (process.env.DASHBOARD_NO_GUARD) {
  guardError = 'пропущен: генерация вызвана из guard';
} else {
  try {
    guardText = execSync('node scripts/guard.mjs', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    guardText = String((e && e.stdout) || '') + String((e && e.stderr) || '');
  }
}

const now = moscowNow(); // дата и время по Москве: владелец и журналы итераций там (k2423)
const previousText = read(FILE);
const rendered = renderDashboard({
  date: now.date,
  time: now.time,
  sections: [
    dashboardLegend(),
    sectionSnapshot({ iteration: retro.at(-1)?.label ?? null, date: metrics.at(-1)?.date ?? null, inProgress, metrics, today: now.date, now: new Date(now.date + 'T' + now.time) }),
    sectionBoard(board, { today: now.date, poolSize: pool?.size ?? 2 }),
    sectionPractices({ pool, gates, activeCoders }),
    sectionInject(inject),
    sectionHypotheses(improvement, { currentIteration }),
    sectionMetrics(metrics),
    sectionAcceptance({ reviews, cards }),
    sectionImprovement({ cards, lastRetro: retroLines.at(-1) ?? '' }),
    sectionTails({ guardText, guardError, flakeSum, flakeRuns, notRun: ['parity', 'bundle', 'e2e'] }),
    sectionFeedback(feedback, metrics),
    sectionEstimateCalibration(rawRecords, { window: 20 }),
  ],
});
const outLines = applyTrends(rendered, previousText).split('\n');
outLines[0] = markerWithHash(contentHash(outLines.slice(2).join('\n')));
const out = outLines.join('\n');

if (write) {
  fs.writeFileSync(FILE, out, 'utf8');
  console.log('dashboard: записал ' + FILE + ' (' + out.split('\n').length + ' строк)');
} else {
  process.stdout.write(out);
}
