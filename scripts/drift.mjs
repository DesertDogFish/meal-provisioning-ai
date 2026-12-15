#!/usr/bin/env node
// Один прогон — все расхождения между источниками правды.
//
//   node scripts/drift.mjs              отчёт и вопрос по каждому классу, ничего не меняется
//   node scripts/drift.mjs --json       для guard
//   node scripts/drift.mjs --statuses   только доска ↔ Status файлов задач
//
// Четыре класса:
//   1. доска  ↔ «Status:» в tasks/*.md          (карточка говорит одно, файл — другое)
//   2. ретро  ↔ метрики                          (номер итерации без строки в журнале и наоборот)
//   3. реестр гипотез ↔ инжект                   (какие подтверждённые H не дошли до брифов)
//   4. метрики ↔ сырой журнал                    (строки «~» без замера)
//
// Принцип: скрипт НИЧЕГО не решает сам. Где выбор (колонка правильная или Status), он печатает
// вопрос и команды, а не берёт сторону. Единственное действие — --statuses печатает список
// к выравниванию; применять его — решение оркестратора.
//
// k2914: это ЕДИНСТВЕННАЯ точка отчёта о расхождениях. Сами правила живут в scripts/rules/*.mjs
// (их же используют guard, spawn-guard и iteration-close), а guard читает buildDriftReport()
// отсюда, а не перепроверяет доску/журналы своими копиями.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { boardPath } from './lib/board.mjs';
import { injectDeadIds } from './lib/inject-hygiene.mjs';
import { loadRegistry } from './lib/hypothesis-registry.mjs';
import { analyzeIterations } from './rules/iteration-log.mjs';
import { injectSyncReport, readRuleIds } from './rules/inject-sync.mjs';
import { boardStatusDrift } from './rules/task-status.mjs';
import { analyzeTimerJournal, readTimerJournal } from './rules/timer-journal.mjs';

const argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);

const readIf = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------- 1) доска ↔ файлы
function driftBoard(boardFile = boardPath()) {
  const raw = readIf(boardFile);
  if (raw == null) return { error: 'файл доски не читается' };
  let board;
  try {
    board = JSON.parse(raw);
  } catch (e) {
    // Битая доска — это сам по себе результат проверки, а не повод уронить весь отчёт:
    // остальные три класса должны диагностироваться даже если доска невалидна.
    return { error: 'файл доски невалидный JSON: ' + e.message };
  }
  return boardStatusDrift(board, { readFile: readIf });
}

// ---------------------------------------------------------------- 2) ретро ↔ метрики
function driftIterations() {
  const retro = readIf('tasks/retro-log.md');
  if (retro == null) return { error: 'нет retro-log.md' };
  // Разбор номеров один для drift, guard и iterations.mjs (scripts/rules/iteration-log.mjs).
  const a = analyzeIterations(retro);
  const metrics = readIf('tasks/metrics-log.md') || '';
  const metricsRows = metrics.split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l)).length;
  return {
    entries: a.entriesCount,
    unique: a.unique,
    uniqueLabels: a.uniqueLabels,
    // dups - прежний контракт (номера без суффиксов); dupsLabels - полные метки, как у iterations.mjs.
    dups: a.dups,
    dupsLabels: a.dupsLabels,
    gaps: a.gaps,
    outOfOrder: a.outOfOrder,
    metricsRows,
    last: a.last,
  };
}

// ---------------------------------------------------------------- 3) реестр ↔ инжект
function driftInject() {
  const cycle = readIf('tasks/improvement-cycle.md');
  const inject = readIf('scripts/inject-template.md');
  if (cycle == null || inject == null) return { error: 'нет реестра или инжекта' };
  let rows = [];
  try {
    rows = loadRegistry().rows;
  } catch {
    /* нет реестра - другие правила скажут */
  }
  const archiveText = readIf('tasks/archive/improvement-cycle-history.md') || '';
  const ruleIds = readRuleIds();
  // Ревизия/недостающие/список - одно правило с guard и iteration-close (scripts/rules/inject-sync.mjs).
  const sync = injectSyncReport({ rows, archiveText, injectText: inject, ruleIds });
  const observed = new Set([...cycle.matchAll(/Наблюдение по (H\d+)\s*\(итерация\s+\d+\)/g)].map((x) => x[1]));
  const currentIteration = analyzeIterations(readIf('tasks/retro-log.md') || '').last;
  const dead = injectDeadIds({ injectText: inject, rows, observedIds: observed, currentIteration });
  return { confirmed: sync.confirmed, missing: sync.missing, dead, rev: sync.rev, listed: sync.listed };
}

// ---------------------------------------------------------------- 4) метрики ↔ сырой журнал
function driftMetrics() {
  const metrics = readIf('tasks/metrics-log.md') || '';
  const rows = metrics.split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l));
  const approximate = rows.filter((l) => /^\|[^|]*\|[^|]*\|\s*~/.test(l)).length;
  // Открытые старты - одно правило с guard/spawn-guard/iteration-close (scripts/rules/timer-journal.mjs).
  const journal = analyzeTimerJournal(readTimerJournal(readIf('tasks/metrics-raw.jsonl') || ''));
  return {
    rows: rows.length,
    approximate,
    starts: journal.starts,
    finishes: journal.finishes,
    open: journal.open,
    openByCard: journal.openByCard,
  };
}

/** Машиночитаемый отчёт: единственный вход для guard и других потребителей. */
export function buildDriftReport({ boardFile = boardPath() } = {}) {
  return {
    board: driftBoard(boardFile),
    iterations: driftIterations(),
    inject: driftInject(),
    metrics: driftMetrics(),
  };
}

function printReport(report) {
  let problems = 0;

  console.log('=== 1. доска ↔ Status: файлов задач');
  if (report.board.error) {
    console.log('  ✗ ' + report.board.error);
    problems++;
  } else if (!report.board.items.length) {
    console.log('  ✓ расхождений нет');
  } else {
    problems += report.board.items.length;
    console.log(`  ✗ ${report.board.items.length} расхождений из ${report.board.cards} карточек`);
    for (const d of report.board.items) {
      console.log(`      ${d.card}: доска=${d.columnName}, файл=${d.fileStatus} (${d.file})${d.cardAhead ? ' ← карточка впереди файла' : ''}`);
    }
    console.log('      вопрос: где правда — в колонке или в файле? (скрипт не решает)');
    console.log('      команды: node scripts/kanban.mjs move <id> cN   |   поправить Status в файле');
  }

  console.log('=== 2. ретро ↔ метрики');
  if (report.iterations.error) {
    console.log('  ✗ ' + report.iterations.error);
    problems++;
  } else {
    const i = report.iterations;
    if (i.dups.length) {
      problems += i.dups.length;
      for (const d of i.dups) console.log(`  ✗ дубль итерации ${d.number}: записи ${d.first} и ${d.second} → пометить вторую как «${d.number}b»`);
    } else {
      console.log(`  ✓ номера уникальны: ${i.unique} итераций, последняя ${i.last}`);
    }
    if (i.outOfOrder) {
      problems++;
      console.log('  ✗ номера итераций идут не по возрастанию в retro-log.md');
    }
    console.log(`  журнал метрик: строк ${i.metricsRows} (одна карточка может занимать несколько строк)`);
  }

  console.log('=== 3. реестр гипотез ↔ инжект');
  if (report.inject.error) {
    console.log('  ✗ ' + report.inject.error);
    problems++;
  } else {
    const j = report.inject;
    if (j.missing.length) {
      problems += j.missing.length;
      console.log(`  ✗ подтверждены, но не в инжекте: ${j.missing.join(', ')}`);
    } else {
      console.log(`  ✓ все ${j.confirmed} подтверждённых гипотез есть в инжекте`);
    }
    if (j.dead?.length) {
      problems += j.dead.length;
      console.log(`  ✗ мёртвые H без наблюдений в инжекте: ${j.dead.join(', ')} (node scripts/inject-clean.mjs --apply)`);
    }
    console.log(`  строка ревизии инжекта: ${j.rev}`);
  }

  console.log('=== 4. метрики ↔ сырой журнал');
  const m = report.metrics;
  if (m.approximate) console.log(`  ! строки с «~» (оценочные, не измеренные): ${m.approximate} из ${m.rows}`);
  if (m.open) console.log(`  ! открытых стартов без finish: ${m.open} (агент отчитался?)`);
  if (!m.approximate && !m.open) console.log(`  ✓ ${m.rows} строк, стартов ${m.starts}, закрыто ${m.finishes}`);

  console.log(problems ? `\nИТОГО проблем: ${problems}` : '\nрасхождений нет');
  // --strict: проблемы классов 1–3 валят CI; варнинги класса 4 (открытые старты, «~») — нет.
  return has('strict') && problems > 0 ? 1 : 0;
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  const self = fileURLToPath(import.meta.url);
  const norm = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  return norm(entry) === norm(self);
}

if (isMainModule()) {
  const report = buildDriftReport();
  if (has('json')) {
    process.stdout.write(JSON.stringify(report) + '\n');
    process.exit(0);
  }
  process.exit(printReport(report));
}
