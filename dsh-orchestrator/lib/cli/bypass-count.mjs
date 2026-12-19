#!/usr/bin/env node
// Счётчик обходов процесса по журналам (критерий 5 §19: «ускорители живут
// 5 итераций без ручных обходов»). Это измеритель, а не ощущение.
//
//   node scripts/bypass-count.mjs [--window N] [--since N] [--json] [--root <dir>]
//
// Читает tasks/retro-log.md, tasks/metrics-log.md, tasks/improvement-cycle.md и
// считает вхождения маркеров обхода: обход, owner-ok, stages-na, force-reason,
// no-verify, ownerApprovals. Окно - последние N итераций (по умолчанию 20) или
// всё начиная с --since <номер>.
//
// Exit 0 - в последних 5 итерациях окна маркеров нет (критерий выполнен);
// exit 1 - маркер есть (критерий не выполнен); exit 2 - ошибка входа.
//
// Как строка попадает в итерацию:
//   retro-log.md      - по заголовку «## Итерация N»;
//   metrics-log.md    - по карточке kNNNN строки (номер берётся из ретро),
//                       незнакомая карточка - позицией от конца журнала;
//   improvement-cycle - по номеру итерации в заголовке раздела или в самой строке.
// Строки без номера (шапки, реестр гипотез) не считаются: обход без итерации
// нечего приписывать.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { analyzeIterations } from '../guard/rules/iteration-log.mjs';

export const JOURNALS = {
  retro: 'tasks/retro-log.md',
  metrics: 'tasks/metrics-log.md',
  improvement: 'tasks/improvement-cycle.md',
};

/** Маркеры обхода: имя в отчёте и литерал, который ищется в журнале (без учёта регистра). */
export const MARKERS = [
  { marker: 'обход', source: 'обход' },
  { marker: 'owner-ok', source: 'owner-ok' },
  { marker: 'stages-na', source: 'stages-na' },
  { marker: 'force-reason', source: 'force-reason' },
  { marker: 'no-verify', source: 'no-verify' },
  { marker: 'ownerApprovals', source: 'ownerApprovals' },
];

/** Порог критерия: маркер в последних стольких итерациях окна = критерий не выполнен. */
export const THRESHOLD_ITERATIONS = 5;

const DEFAULT_WINDOW = 20;

function countOccurrences(text, source) {
  if (!text) return 0;
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- source - литерал маркера из константы MARKERS этого файла, не пользовательский ввод
  return (text.match(new RegExp(source, 'gi')) ?? []).length;
}

/** Записи ретро: заголовок «## Итерация N · kNNNN» открывает запись до следующего заголовка. */
function splitRetro(text) {
  const entries = analyzeIterations(text).entries;
  const lines = String(text ?? '').split(/\r?\n/);
  return entries.map((entry, i) => ({
    journal: 'retro',
    iteration: entry.number,
    card: entry.tail.match(/k\d+/)?.[0] ?? null,
    text: lines.slice(entry.line, entries[i + 1]?.line ?? lines.length).join('\n'),
  }));
}

/** Строки таблицы метрик: номер итерации - по карточке из ретро, иначе позиция от конца. */
function splitMetrics(text, cardToIteration, lastIteration) {
  const rows = String(text ?? '').split(/\r?\n/).filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l));
  const records = new Array(rows.length);
  let expected = lastIteration;
  for (let i = rows.length - 1; i >= 0; i--) {
    const card = rows[i].split('|')[2]?.trim() ?? '';
    const mapped = cardToIteration.get(card);
    const iteration = mapped != null && mapped <= expected ? mapped : expected;
    records[i] = { journal: 'metrics', iteration: iteration >= 1 ? iteration : null, card, text: rows[i] };
    expected = iteration >= 1 ? iteration - 1 : expected - 1;
  }
  return records;
}

/** Номера итераций, упомянутые в строке: «итерация 348», «итерации 341-345». */
function iterationNumbers(text) {
  const out = [];
  for (const m of String(text).matchAll(/итераци[а-яё]*\s*№?\s*(\d+)(?:\s*[-–—]\s*(\d+))?/giu)) {
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    for (let n = from; n <= to && n - from < 1000; n++) out.push(n);
  }
  return out;
}

/** Строки цикла улучшений: раздел задаёт итерацию, явное упоминание в строке - уточняет. */
function splitImprovement(text) {
  const records = [];
  let section = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (/^#{2,4}\s+/.test(line)) {
      const numbers = iterationNumbers(line);
      section = numbers.length ? numbers[numbers.length - 1] : null;
    }
    const numbers = iterationNumbers(line);
    records.push({ journal: 'improvement', iteration: numbers.length ? numbers[numbers.length - 1] : section, text: line });
  }
  return records;
}

/**
 * Отчёт по журналам: окно итераций, вхождения маркеров и вердикт порога.
 * journals - тексты журналов ({ retro, metrics, improvement }).
 */
export function countBypasses({ journals = {}, window = DEFAULT_WINDOW, since = null } = {}) {
  const retro = splitRetro(journals.retro ?? '');
  const lastIteration = retro.reduce((max, r) => Math.max(max, r.iteration), 0);
  const cardToIteration = new Map();
  for (const r of retro) if (r.card) cardToIteration.set(r.card, r.iteration);
  const records = [
    ...retro,
    ...splitMetrics(journals.metrics ?? '', cardToIteration, lastIteration),
    ...splitImprovement(journals.improvement ?? ''),
  ];

  const from = since != null ? since : Math.max(1, lastIteration - window + 1);
  const until = lastIteration;
  const inWindow = (n) => n != null && n >= from && n <= until;
  const thresholdIterations = [];
  for (let n = Math.max(from, until - THRESHOLD_ITERATIONS + 1); n <= until; n++) thresholdIterations.push(n);

  const markers = MARKERS.map((m) => ({ marker: m.marker, count: 0, outside: 0, iterations: [] }));
  const byName = new Map(markers.map((m) => [m.marker, m]));
  for (const record of records) {
    for (const def of MARKERS) {
      const occurrences = countOccurrences(record.text, def.source);
      if (!occurrences) continue;
      const agg = byName.get(def.marker);
      if (inWindow(record.iteration)) {
        agg.count += occurrences;
        if (!agg.iterations.includes(record.iteration)) agg.iterations.push(record.iteration);
      } else {
        agg.outside += occurrences;
      }
    }
  }
  for (const m of markers) m.iterations.sort((a, b) => a - b);

  const hits = [];
  for (const m of markers) {
    for (const iteration of m.iterations) {
      if (thresholdIterations.includes(iteration)) hits.push({ marker: m.marker, iteration });
    }
  }
  hits.sort((a, b) => a.iteration - b.iteration || a.marker.localeCompare(b.marker));

  return {
    window: { from, until, size: Math.max(0, until - from + 1), last: lastIteration, requested: since != null ? null : window, since },
    markers,
    threshold: { iterations: thresholdIterations, hits, failed: hits.length > 0 },
    exitCode: hits.length ? 1 : 0,
  };
}

/** Таблица отчёта для человека. */
export function renderTable(report) {
  const w = report.window;
  const lines = [];
  const windowText = w.requested != null
    ? 'последние ' + w.requested + ' (' + w.size + ')'
    : w.since != null ? 'с ' + w.from + ' (' + w.size + ')' : String(w.size);
  lines.push('Окно: итерации ' + w.from + '–' + w.until + ' · ' + windowText + ' · всего итераций ' + w.last);
  const width = Math.max(...report.markers.map((m) => m.marker.length), 'маркер'.length) + 2;
  lines.push('маркер'.padEnd(width) + 'всего   итерации');
  for (const m of report.markers) {
    const iterations = m.iterations.length ? m.iterations.join(', ') : '—';
    lines.push(m.marker.padEnd(width) + String(m.count).padEnd(8) + iterations);
  }
  const outside = report.markers.reduce((sum, m) => sum + m.outside, 0);
  if (outside) lines.push('вне окна или без номера итерации: ' + outside + ' вхождений (в счёт и порог не идут)');
  const span = report.threshold.iterations;
  const spanText = span.length ? span[0] + '–' + span[span.length - 1] : '—';
  if (report.threshold.failed) {
    const hits = report.threshold.hits.map((h) => h.marker + '@' + h.iteration).join(', ');
    lines.push('Порог ' + THRESHOLD_ITERATIONS + ' итераций (' + spanText + '): ' + hits + ' → критерий НЕ выполнен (exit 1)');
  } else {
    lines.push('Порог ' + THRESHOLD_ITERATIONS + ' итераций (' + spanText + '): маркеров нет → критерий выполнен (exit 0)');
  }
  return lines.join('\n');
}

/** Аргументы CLI: окно/граница, JSON и корень проекта. */
export function parseArgs(argv) {
  const opts = { window: DEFAULT_WINDOW, since: null, json: false, root: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--window' || arg === '--since' || arg === '--root') {
      const value = argv[++i];
      if (value == null || value.startsWith('--')) return { error: arg + ' требует значение' };
      if (arg === '--root') {
        opts.root = path.resolve(value);
        continue;
      }
      const number = Number(value);
      if (!Number.isInteger(number) || number < 1) return { error: arg + ': нужно целое ≥ 1, получено «' + value + '»' };
      if (arg === '--window') opts.window = number;
      else opts.since = number;
    } else return { error: 'неизвестный аргумент «' + arg + '» (см. --help)' };
  }
  return opts;
}

const USAGE = [
  'использование: node scripts/bypass-count.mjs [--window N] [--since N] [--json] [--root <dir>]',
  '  --window N   окно из последних N итераций (по умолчанию ' + DEFAULT_WINDOW + ')',
  '  --since N    окно с итерации N (перекрывает --window)',
  '  --json       машиночитаемый отчёт',
  '  --root <dir> корень проекта с tasks/ (по умолчанию текущий каталог)',
  'exit: 0 - маркеров в последних ' + THRESHOLD_ITERATIONS + ' итерациях нет, 1 - есть, 2 - ошибка входа',
].join('\n');

/** Прочитать журналы проекта; отсутствующий файл - пустой текст и запись в missing. */
export function readJournals(root) {
  const journals = {};
  const missing = [];
  for (const [key, rel] of Object.entries(JOURNALS)) {
    try {
      journals[key] = fs.readFileSync(path.join(root, rel), 'utf8');
    } catch {
      journals[key] = '';
      missing.push(rel);
    }
  }
  return { journals, missing };
}

/** Точка входа команды (её же вызывает guard-api подкомандой bypass). Возвращает код выхода. */
export function runBypassCommand(argv, { cwd = process.cwd(), stdout = (s) => process.stdout.write(s), stderr = (s) => process.stderr.write(s) } = {}) {
  const opts = parseArgs(argv);
  if (opts.error) {
    stderr('bypass-count: ' + opts.error + '\n');
    return 2;
  }
  if (opts.help) {
    stdout(USAGE + '\n');
    return 0;
  }
  const { journals, missing } = readJournals(opts.root ?? cwd);
  if (missing.includes(JOURNALS.retro)) {
    stderr('bypass-count: нет ' + JOURNALS.retro + ' - не из чего брать номера итераций\n');
    return 2;
  }
  const report = countBypasses({ journals, window: opts.window, since: opts.since });
  if (!report.window.last) {
    stderr('bypass-count: в ' + JOURNALS.retro + ' нет записей «## Итерация N» - считать нечего\n');
    return 2;
  }
  if (report.window.size === 0) {
    stderr('bypass-count: пустое окно: --since ' + opts.since + ' больше последней итерации ' + report.window.last + '\n');
    return 2;
  }
  const payload = { ...report, missing };
  if (opts.json) stdout(JSON.stringify(payload, null, 2) + '\n');
  else stdout(renderTable(report) + '\n');
  return report.exitCode;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exit(runBypassCommand(process.argv.slice(2)));
