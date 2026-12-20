#!/usr/bin/env node
/**
 * k5073: отчёт по агенту из store - события, замеры, ошибки и последняя активность.
 *
 *   node scripts/agent-report.mjs --agent coder-2at
 *   node scripts/agent-report.mjs --agent coder-2at --days 7 --json
 *   node scripts/agent-report.mjs --agent lead --arm 1
 *
 * БД - .dsh/orchestrator.db главного checkout (resolveDbPath): из worktree вторая база не появляется.
 * Нет БД или нет записей за период - честное «нет данных», а не нулевая строка.
 */
import fs from 'node:fs';

import { agentActivity, windowRange } from '../process/metrics/queries.mjs';
import { openDatabase, resolveDbPath } from '../store/db.mjs';

const USAGE = 'использование: node scripts/agent-report.mjs --agent <id> [--days 7] [--arm 0|1] [--json]';

const argv = process.argv.slice(2);
const has = (name) => argv.includes('--' + name);
const value = (name) => {
  const index = argv.indexOf('--' + name);
  if (index < 0) return undefined;
  const next = argv[index + 1];
  return next && !next.startsWith('--') ? next : null;
};
const fail = (message) => {
  console.error(message + '\n' + USAGE);
  process.exit(2);
};

const agent = value('agent');
if (!agent) fail('--agent обязателен');
const daysText = value('days');
if (daysText === null) fail('--days: нужно число дней');
const days = daysText === undefined ? undefined : Number(daysText);
if (days !== undefined && (!Number.isFinite(days) || days <= 0)) fail('--days: положительное число дней');
const armText = value('arm');
if (armText === null) fail('--arm: нужно 0 или 1');
const arm = armText === undefined ? undefined : Number(armText);
if (arm !== undefined && arm !== 0 && arm !== 1) fail('--arm: 0 или 1');

const file = resolveDbPath();
const { since, until } = windowRange(days === undefined ? {} : { days });
const armLabel = arm === undefined ? '' : ' · arm ' + arm;
if (!fs.existsSync(file)) {
  console.log(`агент ${agent}${armLabel}: нет данных - БД ${file} не найдена`);
  process.exit(0);
}

let db;
try {
  db = openDatabase({ file });
} catch (error) {
  console.error('БД не открылась (' + file + '): ' + (error?.message ?? error));
  process.exit(1);
}
let activity;
try {
  activity = agentActivity(db, { agentId: agent, since, until, arm });
} finally {
  db.close();
}

if (has('json')) {
  console.log(JSON.stringify({ agent, arm: arm ?? null, since, until, ...activity }, null, 2));
  process.exit(0);
}

/** Таблица по объектам: заголовки - ключи первой строки, ширина по самой длинной ячейке. */
const renderTable = (rows) => {
  const keys = Object.keys(rows[0]);
  const widths = Object.fromEntries(keys.map((key) => [key, Math.max(key.length, ...rows.map((row) => String(row[key]).length))]));
  const line = (row) => keys.map((key) => String(row[key]).padEnd(widths[key])).join('  ').trimEnd();
  return [line(Object.fromEntries(keys.map((key) => [key, key]))), ...rows.map(line)].join('\n');
};
const indented = (text) => text.split('\n').map((line) => '  ' + line).join('\n');

const totalEvents = activity.events.reduce((sum, event) => sum + event.count, 0);
const totalErrors = activity.errors.reduce((sum, event) => sum + event.count, 0);
if (!totalEvents && !activity.measures.count && !activity.lastAt) {
  console.log(`агент ${agent}${armLabel}: нет данных за ${since} → ${until}`);
  process.exit(0);
}

console.log(renderTable([{
  агент: agent,
  событий: totalEvents,
  замеров: activity.measures.count,
  минут: activity.measures.totalMin,
  ошибок: totalErrors,
  'последняя активность': activity.lastAt ?? '—',
}]));
if (activity.events.length) {
  console.log('разбивка по типам:');
  console.log(indented(renderTable(activity.events.map((event) => ({ тип: event.type, событий: event.count })))));
}
if (activity.errors.length) {
  console.log('ошибки:');
  console.log(indented(renderTable(activity.errors.map((event) => ({ ошибка: event.type, событий: event.count })))));
}
console.log(`период: ${since} → ${until}${armLabel}`);
