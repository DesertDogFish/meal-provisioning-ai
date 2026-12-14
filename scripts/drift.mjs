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

import fs from 'node:fs';

import { injectDeadIds } from './lib/inject-hygiene.mjs';
import { loadRegistry } from './lib/hypothesis-registry.mjs';

const argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);

const readIf = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};

const COL_OK = { c1: ['READY'], c2: ['IN_PROGRESS'], c3: ['REVIEW'], c4: ['DONE'] };
const COL_NAME = { c1: 'Todo', c2: 'In Progress', c3: 'Review', c4: 'Done' };

function normStatus(line) {
  const s = String(line || '').toUpperCase().replace(/\*/g, '');
  const m = s.match(/^\s*([A-Z]+(?:\s+[A-Z]+)?)/);
  if (!m) return '';
  const head = m[1].replace(/[\s-]+/g, '_');
  if (head === 'IN' || head === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (head === 'IN_REVIEW' || head === 'REVIEW') return 'REVIEW';
  if (head === 'DONE' || head === 'CLOSED' || head === 'COMPLETE') return 'DONE';
  if (head === 'READY') return 'READY';
  return '';
}

function statusOfFile(path) {
  const t = readIf(path);
  if (!t) return null;
  const i = t.search(/^Status:/m);
  if (i < 0) return null;
  const line = t.slice(i).split(/\r?\n/)[0].replace(/^Status:\s*/, '');
  return normStatus(line) || null;
}

// ---------------------------------------------------------------- 1) доска ↔ файлы
function driftBoard() {
  const raw = readIf('.dsh-kanban.json');
  if (!raw) return { error: 'файл доски не читается' };
  let board;
  try {
    board = JSON.parse(raw);
  } catch (e) {
    // Битая доска — это сам по себе результат проверки, а не повод уронить весь отчёт:
    // остальные три класса должны диагностироваться даже если доска невалидна.
    return { error: 'файл доски невалидный JSON: ' + e.message };
  }
  const byFile = new Map();
  for (const c of board.cards) {
    const m = (c.note || '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/);
    if (!m) continue;
    byFile.set(m[0], [...(byFile.get(m[0]) || []), c]);
  }
  const items = [];
  for (const [path, cards] of byFile) {
    if (cards.length > 1) continue; // пачка багов: один файл на 1–10 карточек
    if (/tasks\/done\//.test(path)) continue; // файл уже закрыт
    const st = statusOfFile(path);
    if (!st) continue; // нет Status: — не о чем спорить
    const ok = COL_OK[cards[0].columnId] || [];
    if (!ok.includes(st)) {
      items.push({
        card: cards[0].id,
        column: cards[0].columnId,
        columnName: COL_NAME[cards[0].columnId],
        file: path.replace('tasks/', ''),
        fileStatus: st,
        cardAhead: cards[0].columnId === 'c4' && st !== 'DONE', // карточка впереди файла
      });
    }
  }
  return { items, cards: board.cards.length };
}

// ---------------------------------------------------------------- 2) ретро ↔ метрики
function driftIterations() {
  const retro = readIf('tasks/retro-log.md');
  const metrics = readIf('tasks/metrics-log.md');
  if (!retro) return { error: 'нет retro-log.md' };
  // «## Итерация 13b» — законная пометка вставленной задним числом записи, а НЕ второй дубль 13.
  // Раньше drift ловил \d+ и считал 13b повтором 13, расходясь с scripts/iterations.mjs,
  // который суффикс понимает: два прибора орали разное об одном состоянии.
  const entries = [...retro.matchAll(/^## Итерация (\d+)([a-z]?)/gm)].map((m) => ({ number: Number(m[1]), suffix: m[2] || '' }));
  const seen = new Map();
  const dups = [];
  entries.forEach((e, i) => {
    if (e.suffix) return; // помеченные суффиксом записи дублями не считаются
    if (seen.has(e.number)) dups.push({ number: e.number, first: seen.get(e.number) + 1, second: i + 1 });
    else seen.set(e.number, i);
  });
  const metricsRows = (metrics || '').split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l)).length;
  const nums = entries.map((e) => e.number);
  return { entries: entries.length, unique: seen.size, dups, metricsRows, last: nums.length ? Math.max(...nums) : 0 };
}

// ---------------------------------------------------------------- 3) реестр ↔ инжект
function driftInject() {
  const cycle = readIf('tasks/improvement-cycle.md');
  const inject = readIf('scripts/inject-template.md');
  if (!cycle || !inject) return { error: 'нет реестра или инжекта' };
  const confirmed = [];
  for (const line of cycle.split(/\r?\n/)) {
    const m = line.match(/^\|\s*(H\d+)\s*\|\s*\d{2}\.\d{2}\s*\|/);
    if (!m) continue;
    const nonEmpty = line.split('|').map((c) => c.trim()).filter(Boolean);
    // статус — ПОСЛЕДНЯЯ непустая ячейка; в предсказании тоже бывает слово «подтверждена»,
    // так что искать по всей строке нельзя (так счётчик показывал 17 вместо реальных).
    const status = nonEmpty[nonEmpty.length - 1] || '';
    if (/^подтверждена/.test(status)) confirmed.push(m[1]);
  }
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- h - id гипотезы из реестра репозитория
  // process-14.12: подтверждённые гипотезы стали правилами в scripts/confirmed-rules.json.
  const rules = new Set();
  try {
    const data = JSON.parse(fs.readFileSync('scripts/confirmed-rules.json', 'utf8'));
    for (const r of data.rules || []) rules.add(r.id);
  } catch { /* реестр правил ещё не собран */ }
  const missing = confirmed.filter((h) => !new RegExp(`\\b${h}\\b`).test(inject) && !rules.has(h));
  // process-14.12 (P1-2): симметричная проверка — мёртвые H НЕ должны уйти в бриф.
  const observed = new Set([...cycle.matchAll(/Наблюдение по (H\d+)\s*\(итерация\s+\d+\)/g)].map((x) => x[1]));
  const retro = readIf('tasks/retro-log.md') || '';
  const currentIteration = Math.max(0, ...[...retro.matchAll(/^## Итерация (\d+)/gm)].map((x) => Number(x[1])));
  const dead = injectDeadIds({ injectText: inject, rows: loadRegistry().rows, observedIds: observed, currentIteration });
  const rev = Number((inject.match(/Ревизия инжекта после итерации:\s*(\d+)/) || [])[1] || 0);
  return { confirmed: confirmed.length, missing, dead, rev };
}

// ---------------------------------------------------------------- 4) метрики ↔ сырой журнал
function driftMetrics() {
  const metrics = readIf('tasks/metrics-log.md') || '';
  const rows = metrics.split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l));
  const approximate = rows.filter((l) => /^\|[^|]*\|[^|]*\|\s*~/.test(l)).length;
  const raw = readIf('tasks/metrics-raw.jsonl');
  let starts = 0;
  let finishes = 0;
  // k2230: открытые старты нужны не только числом: при закрытии итерации чужой замер
  // не должен блокировать свою карточку. Ведём незакрытые старты по агентам, потом группируем по карточкам.
  const openByAgent = new Map();
  const anonymousOpen = [];
  if (raw) {
    for (const line of raw.split('\n').filter(Boolean)) {
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        continue;
      }
      if (r.kind === 'start') {
        starts++;
        if (r.agent) {
          const list = openByAgent.get(r.agent) || [];
          list.push(r);
          openByAgent.set(r.agent, list);
        } else anonymousOpen.push(r);
      }
      if (r.kind === 'finish') {
        finishes++;
        if (r.agent) {
          const list = openByAgent.get(r.agent) || [];
          list.pop(); // finish закрывает последний старт этого агента
          if (list.length) openByAgent.set(r.agent, list);
          else openByAgent.delete(r.agent);
        }
      }
    }
  }
  const openByCard = {};
  for (const r of [...[...openByAgent.values()].flat(), ...anonymousOpen]) {
    const key = r.card || '';
    openByCard[key] = (openByCard[key] || 0) + 1;
  }
  return { rows: rows.length, approximate, starts, finishes, open: Math.max(0, starts - finishes), openByCard };
}

const report = {
  board: driftBoard(),
  iterations: driftIterations(),
  inject: driftInject(),
  metrics: driftMetrics(),
};

if (has('json')) {
  process.stdout.write(JSON.stringify(report) + '\n');
  process.exit(0);
}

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
  console.log(`      команды: node scripts/kanban.mjs move <id> cN   |   поправить Status в файле`);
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
if (has('strict') && problems > 0) process.exit(1);
process.exit(0);
