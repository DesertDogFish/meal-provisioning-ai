#!/usr/bin/env node
/**
 * Метрики работы по доске: сколько карточек открыто, сколько живут, сколько заняло
 * закрытие по меткам, где застревают.
 *
 * Зачем: ретро без чисел — дневник. Считаем цикл «создана → закрыта» по `createdAt` /
 * `completedAt` карточки, плюс возраст открытых. Источник — `.dsh-kanban.json` (схема v6);
 * живую память плагина доски не трогаем.
 *
 * Использование:
 *   node scripts/metrics.mjs            # человекочитаемая сводка
 *   node scripts/metrics.mjs --json     # машинный вывод
 *   node scripts/metrics.mjs --stale 60 # открытые старше 60 минут
 */
import fs from 'node:fs';
import path from 'node:path';

const BOARD = process.env.KANBAN_BOARD_FILE || path.resolve(process.cwd(), '.dsh-kanban.json');
const COLUMNS = { c1: 'Todo', c2: 'In Progress', c3: 'Review', c4: 'Done' };
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const staleIdx = args.indexOf('--stale');
const staleMin = staleIdx >= 0 ? Number(args[staleIdx + 1] || 60) : null;

const board = JSON.parse(fs.readFileSync(BOARD, 'utf8'));
const cards = board.cards || [];
const now = Date.now();
const minutes = (ms) => Math.round(ms / 60000);

const byColumn = {};
for (const c of cards) byColumn[c.columnId] = (byColumn[c.columnId] || 0) + 1;

const completed = cards
  .filter((c) => c.columnId === 'c4' && c.createdAt && c.completedAt)
  .map((c) => ({ id: c.id, label: c.label || '-', min: minutes(Date.parse(c.completedAt) - Date.parse(c.createdAt)) }))
  .filter((c) => Number.isFinite(c.min) && c.min >= 0);

const open = cards
  .filter((c) => c.columnId !== 'c4')
  .map((c) => ({ id: c.id, column: COLUMNS[c.columnId] || c.columnId, label: c.label || '-', ageMin: c.createdAt ? minutes(now - Date.parse(c.createdAt)) : null, title: c.title }))
  .sort((a, b) => (b.ageMin || 0) - (a.ageMin || 0));

const stat = (nums) => {
  if (!nums.length) return { n: 0 };
  const s = [...nums].sort((a, b) => a - b);
  return {
    n: s.length,
    min: s[0],
    median: s[Math.floor(s.length / 2)],
    max: s[s.length - 1],
    avg: Math.round(s.reduce((a, b) => a + b, 0) / s.length),
  };
};

const byLabel = {};
for (const c of completed) (byLabel[c.label] = byLabel[c.label] || []).push(c.min);

const result = {
  board: BOARD,
  total: cards.length,
  byColumn,
  cycleMinutes: stat(completed.map((c) => c.min)),
  byLabel: Object.fromEntries(Object.entries(byLabel).map(([k, v]) => [k, stat(v)])),
  open: {
    count: open.length,
    oldest: open.slice(0, 5).map(({ id, column, label, ageMin, title }) => ({ id, column, label, ageMin, title })),
    stale: staleMin == null ? [] : open.filter((c) => (c.ageMin || 0) >= staleMin).map((c) => `${c.id} (${c.ageMin} мин, ${c.column}) — ${c.title}`),
  },
};

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`доска: ${result.total} карточек — ` + Object.entries(COLUMNS).map(([k, v]) => `${v} ${byColumn[k] || 0}`).join(' / '));
  const cy = result.cycleMinutes;
  if (cy.n) console.log(`цикл «создана → закрыта»: медиана ${cy.median} мин, среднее ${cy.avg}, макс ${cy.max} (закрытых с датами: ${cy.n})`);
  for (const [label, s] of Object.entries(result.byLabel)) {
    if (label === 'Done') continue;
    console.log(`  ${label}: медиана ${s.median} мин (n=${s.n}, макс ${s.max})`);
  }
  console.log(`открытых: ${open.length}`);
  for (const c of result.open.oldest) console.log(`  ${c.id} [${c.column}] ${c.ageMin == null ? '?' : c.ageMin + ' мин'} — ${c.title.slice(0, 70)}`);
  if (staleMin != null) {
    console.log(`застряли ≥ ${staleMin} мин: ${result.open.stale.length}`);
    for (const line of result.open.stale) console.log('  ' + line);
  }
}
