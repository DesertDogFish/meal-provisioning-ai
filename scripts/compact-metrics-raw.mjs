#!/usr/bin/env node
// k2618: сжатие tasks/metrics-raw.jsonl - окно итераций дословно, старше - агрегаты этапов.
//
// Зачем скрипт, а не ручная правка: таймер дописывает журнал во время работы, и снимок
// руками устаревает. Скрипт читает один снимок, сверяет его перед записью и пишет атомарно.
//
//   node scripts/compact-metrics-raw.mjs
//   node scripts/compact-metrics-raw.mjs --dry-run
//   node scripts/compact-metrics-raw.mjs --json
//
// Идемпотентность: если журнал уже сжат, хвост сверяется с архивом полной истории,
// новые записи дописываются к архиву, и повторный прогон даёт тот же результат.

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const DEFAULTS = {
  file: 'tasks/metrics-raw.jsonl',
  metrics: 'tasks/metrics-log.md',
  archive: 'tasks/archive/2026-12/metrics-raw.full.jsonl',
  window: 10,
};

export const sha256 = (text) => createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex');
export const bytesOf = (text) => Buffer.byteLength(String(text ?? ''), 'utf8');
export const linesOf = (text) => String(text ?? '').split(/\r?\n/).filter(Boolean);
const parseLine = (line) => { try { return JSON.parse(line); } catch { return null; } };
export const isAggregate = (record) => Boolean(record && record.aggregate === true);
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

/** Блок агрегатов в начале журнала отдельно от дословного хвоста. */
export function splitAggregate(lines) {
  const records = lines.map(parseLine);
  let i = 0;
  while (i < lines.length && isAggregate(records[i])) i++;
  const tailLines = lines.slice(i);
  if (tailLines.some((line) => isAggregate(parseLine(line)))) {
    throw new Error('агрегаты должны идти одним блоком в начале журнала');
  }
  return { aggregateLines: lines.slice(0, i), tailLines, aggregate: i > 0 };
}

/** Наибольшее n, при котором архив заканчивается первыми n строками хвоста. */
export function commonSuffixPrefix(archiveLines, tailLines) {
  for (let n = Math.min(archiveLines.length, tailLines.length); n > 0; n--) {
    let ok = true;
    for (let i = 0; i < n; i++) {
      if (archiveLines[archiveLines.length - n + i] !== tailLines[i]) { ok = false; break; }
    }
    if (ok) return n;
  }
  return 0;
}

/** Карточки последнего окна итераций - из журнала метрик (одна строка = итерация). */
export function windowCards(metricsText, window = DEFAULTS.window) {
  const rows = String(metricsText ?? '').split(/\r?\n/).filter((line) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(line));
  if (!rows.length) throw new Error('в журнале метрик нет строк - окно итераций не определить');
  const cards = rows.slice(-window)
    .map((line) => line.split('|').map((cell) => cell.trim())[2])
    .filter((card) => /^k\d+$/.test(card));
  if (!cards.length) throw new Error('в последних строках журнала метрик нет номеров карточек');
  return [...new Set(cards)];
}

/**
 * Граница сжатия. Начинается с первой записи окна и отодвигается назад, пока баланс
 * start/finish в хвосте не совпадёт с исходным: иначе drift.open меняется.
 */
export function findCutoff(records, cards) {
  const set = new Set(cards);
  const windowStart = records.findIndex((record) => record && set.has(record.card));
  if (windowStart < 0) throw new Error('в metrics-raw нет записей карточек окна: ' + cards.join(', '));
  const sourceDelta = records.filter((r) => r && r.kind === 'start').length
    - records.filter((r) => r && r.kind === 'finish').length;
  const deltaAt = new Array(records.length + 1).fill(0);
  let starts = 0;
  let finishes = 0;
  for (let i = records.length - 1; i >= 0; i--) {
    if (records[i] && records[i].kind === 'start') starts++;
    if (records[i] && records[i].kind === 'finish') finishes++;
    deltaAt[i] = starts - finishes;
  }
  let cutoff = windowStart;
  while (cutoff > 0 && deltaAt[cutoff] !== sourceDelta) cutoff--;
  return { cutoff, windowStart, sourceDelta, tailDelta: deltaAt[cutoff] };
}

/** Агрегаты этапов: сумма секунд по (name, reason) - metrics-report получает те же итоги. */
export function stageAggregates(records, cutoff) {
  const groups = new Map();
  for (let i = 0; i < cutoff; i++) {
    const r = records[i];
    if (!r || r.kind !== 'stage') continue;
    const sec = Number(r.sec) || 0;
    if (sec <= 0) continue;
    const key = (r.name || 'other') + '\u0000' + (r.reason || '');
    const g = groups.get(key) || { name: r.name || 'other', reason: r.reason || '', sec: 0, n: 0 };
    g.sec += sec;
    g.n += 1;
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => b.sec - a.sec || a.name.localeCompare(b.name))
    .map((g) => ({
      kind: 'stage',
      aggregate: true,
      name: g.name,
      ...(g.reason ? { reason: g.reason } : {}),
      sec: g.sec,
      n: g.n,
      note: 'сводка среза k2618',
    }));
}

/** Сводная запись сжатой части: счётчики, минуты и период. */
export function summaryRecord(records, cutoff, archivePath) {
  const prefix = records.slice(0, cutoff);
  const dates = prefix.map((r) => r && r.ts).filter(Boolean).sort();
  const sum = (list, key) => round1(list.reduce((s, r) => s + (Number(r[key]) || 0), 0));
  const ofKind = (kind) => prefix.filter((r) => r && r.kind === kind);
  return {
    kind: 'archive',
    aggregate: true,
    version: 1,
    records: prefix.length,
    starts: ofKind('start').length,
    finishes: ofKind('finish').length,
    estimates: ofKind('estimate').length,
    stageRecords: ofKind('stage').length,
    stageMin: round1(sum(ofKind('stage'), 'sec') / 60),
    totalMin: sum(ofKind('finish'), 'total_min'),
    workMin: sum(ofKind('finish'), 'work_min'),
    period: dates.length ? dates[0] + '…' + dates[dates.length - 1] : '',
    note: 'полная история: ' + archivePath,
  };
}

/**
 * План сжатия без записи на диск. Чистая функция: тест проверяет те же числа,
 * что печатает CLI.
 */
export function planCompaction({ liveText, metricsText, archiveText = null, window = DEFAULTS.window, archivePath = DEFAULTS.archive }) {
  const liveLines = linesOf(liveText);
  const live = splitAggregate(liveLines);
  let fullLines;
  if (live.aggregate) {
    if (archiveText == null) throw new Error('журнал уже сжат, а архива нет: восстановить историю нечем');
    const archiveLines = linesOf(archiveText);
    if (archiveLines.some((line) => isAggregate(parseLine(line)))) throw new Error('архив содержит агрегаты - он не полная история');
    const n = commonSuffixPrefix(archiveLines, live.tailLines);
    if (!n) throw new Error('хвост сжатого журнала не сходится с архивом - снимок устарел или архив чужой');
    fullLines = [...archiveLines, ...live.tailLines.slice(n)];
  } else {
    fullLines = liveLines;
    if (archiveText != null) {
      const archiveLines = linesOf(archiveText);
      const prefixOk = archiveLines.length <= fullLines.length
        && archiveLines.every((line, i) => line === fullLines[i]);
      if (!prefixOk) throw new Error('архив не является началом живого журнала - гонка или чужой архив');
    }
  }

  const records = fullLines.map(parseLine);
  const cards = windowCards(metricsText, window);
  const { cutoff, windowStart, sourceDelta, tailDelta } = findCutoff(records, cards);
  const archiveFullText = fullLines.join('\n') + '\n';
  const archiveStats = {
    path: archivePath,
    lines: fullLines.length,
    bytes: bytesOf(archiveFullText),
    sha256: sha256(archiveFullText),
    updated: archiveFullText !== (archiveText ?? ''),
  };

  if (cutoff === 0) {
    return {
      outputText: liveText,
      archiveText: archiveFullText,
      stats: {
        file: { before: { lines: liveLines.length, bytes: bytesOf(liveText) }, after: { lines: liveLines.length, bytes: bytesOf(liveText) }, ratio: 1 },
        window: { iterations: cards.length, cards, start: cards[0], end: cards[cards.length - 1], tailRecords: fullLines.length, extendedBy: 0 },
        aggregates: { stages: 0, records: 0 },
        archive: archiveStats,
        balance: { sourceDelta, tailDelta },
        noop: true,
      },
    };
  }

  const stages = stageAggregates(records, cutoff);
  const summary = summaryRecord(records, cutoff, archivePath);
  const tailLines = fullLines.slice(cutoff);
  const outputLines = [JSON.stringify(summary), ...stages.map((s) => JSON.stringify(s)), ...tailLines];
  const outputText = outputLines.join('\n') + '\n';
  return {
    outputText,
    archiveText: archiveFullText,
    stats: {
      file: {
        before: { lines: liveLines.length, bytes: bytesOf(liveText) },
        after: { lines: outputLines.length, bytes: bytesOf(outputText) },
        ratio: round2(bytesOf(liveText) / bytesOf(outputText)),
      },
      window: {
        iterations: cards.length,
        cards,
        start: cards[0],
        end: cards[cards.length - 1],
        tailRecords: tailLines.length,
        extendedBy: windowStart - cutoff,
      },
      aggregates: { stages: stages.length, records: summary.records },
      archive: archiveStats,
      balance: { sourceDelta, tailDelta },
      noop: false,
    },
  };
}

/** Атомарная запись: временный файл рядом и rename поверх цели. */
export function writeAtomic(file, content) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, '.' + path.basename(file) + '.tmp-' + process.pid);
  try {
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

/** Запись только если файл не изменился с момента снимка (иначе - гонка, ничего не пишем). */
export function writeAtomicIfUnchanged(file, content, expectedSha) {
  const current = fs.readFileSync(file, 'utf8');
  if (sha256(current) !== expectedSha) {
    throw new Error(file + ': файл изменился во время сжатия - перезапусти скрипт');
  }
  writeAtomic(file, content);
}

const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

function printHuman(plan, opts) {
  const s = plan.stats;
  console.log('файл:  ' + opts.file);
  console.log('до:    ' + fmt(s.file.before.lines) + ' строк / ' + fmt(s.file.before.bytes) + ' байт');
  console.log('после: ' + fmt(s.file.after.lines) + ' строк / ' + fmt(s.file.after.bytes) + ' байт (' + s.file.ratio + 'x)');
  console.log('окно:  ' + s.window.iterations + ' итераций (' + s.window.start + '…' + s.window.end + '), хвост дословно ' + fmt(s.window.tailRecords) + ' записей'
    + (s.window.extendedBy ? ' (+' + s.window.extendedBy + ' назад ради баланса start/finish)' : ''));
  console.log('агрегаты этапов: ' + s.aggregates.stages + ' записей, свёрнуто ' + fmt(s.aggregates.records) + ' записей');
  console.log('архив: ' + s.archive.path + (s.archive.updated ? ' (обновлён)' : ' (без изменений)'));
  console.log('       ' + fmt(s.archive.lines) + ' строк / ' + fmt(s.archive.bytes) + ' байт · sha256 ' + s.archive.sha256);
  if (s.noop) console.log('журнал уже сжат и архив актуален - ничего не меняю');
}

function parseArgs(argv) {
  const value = (name, fallback) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
  };
  const has = (name) => argv.includes('--' + name);
  return {
    file: value('file', DEFAULTS.file),
    metrics: value('metrics', DEFAULTS.metrics),
    archive: value('archive', DEFAULTS.archive),
    window: Number(value('window', DEFAULTS.window)),
    dryRun: has('dry-run'),
    json: has('json'),
    help: has('help'),
  };
}

export function main(argv = process.argv.slice(2)) {
  try {
    const opts = parseArgs(argv);
    if (opts.help) {
      console.log('node scripts/compact-metrics-raw.mjs [--file путь] [--metrics путь] [--archive путь] [--window N] [--dry-run] [--json]');
      return;
    }
    if (!Number.isInteger(opts.window) || opts.window < 1) throw new Error('--window должен быть целым >= 1');
    const liveText = fs.readFileSync(opts.file, 'utf8');
    const liveSha = sha256(liveText);
    const metricsText = fs.readFileSync(opts.metrics, 'utf8');
    const archiveExists = fs.existsSync(opts.archive);
    const archiveText = archiveExists ? fs.readFileSync(opts.archive, 'utf8') : null;
    const archiveSha = archiveExists ? sha256(archiveText) : null;
    const plan = planCompaction({ liveText, metricsText, archiveText, window: opts.window, archivePath: opts.archive });
    if (opts.json) console.log(JSON.stringify(plan.stats));
    else printHuman(plan, opts);
    if (opts.dryRun) return;
    if (plan.stats.archive.updated) {
      const nowExists = fs.existsSync(opts.archive);
      const nowSha = nowExists ? sha256(fs.readFileSync(opts.archive, 'utf8')) : null;
      if (nowSha !== archiveSha) throw new Error(opts.archive + ': архив изменился во время сжатия - перезапусти скрипт');
      writeAtomic(opts.archive, plan.archiveText);
    }
    if (plan.outputText !== liveText) writeAtomicIfUnchanged(opts.file, plan.outputText, liveSha);
  } catch (error) {
    console.error('compact-metrics-raw: ' + (error && error.message ? error.message : error));
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
