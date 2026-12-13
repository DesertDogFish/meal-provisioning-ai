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

import {
  boardData, parseMetricsRows, parseRetroIterations, renderDashboard, sectionBoard, sectionSnapshot,
} from './lib/dashboard-sections.mjs';

const FILE = 'docs/dashboard.md';
const argv = process.argv.slice(2);
const write = argv.includes('--write');

const read = (path) => {
  try { return fs.readFileSync(path, 'utf8'); } catch { return ''; }
};

const retro = parseRetroIterations(read('tasks/retro-log.md'));
const metrics = parseMetricsRows(read('tasks/metrics-log.md'));
let board = {};
try { board = JSON.parse(read('.dsh-kanban.json') || '{}'); } catch { board = {}; }

const inProgressColumn = (board.columns ?? []).find((c) => c.title === 'In Progress')?.id;
const inProgress = boardData(board).cards.filter((c) => c.columnId === inProgressColumn);
const out = renderDashboard({
  date: new Date().toISOString().slice(0, 10),
  sections: [
    sectionSnapshot({ iteration: retro.at(-1)?.label ?? null, date: metrics.at(-1)?.date ?? null, inProgress, metrics }),
    sectionBoard(board),
  ],
});

if (write) {
  fs.writeFileSync(FILE, out, 'utf8');
  console.log('dashboard: записал ' + FILE + ' (' + out.split('\n').length + ' строк)');
} else {
  process.stdout.write(out);
}
