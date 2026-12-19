#!/usr/bin/env node
// Приборная панель гипотез: что открыто, сколько наблюдений, где буксует.
//
//   node scripts/hypotheses.mjs               таблица открытых и мёртвых гипотез
//   node scripts/hypotheses.mjs --json        для guard
//   node scripts/hypotheses.mjs --stale 3     считать буксующей, если последнее наблюдение старше 3 итераций
//
// Зачем: к итерации 48 из шести открытых гипотез двигалась одна (H25). Наблюдения
// сыпались на уже подтверждённые (H22, H15), а H24 не получила ни одного. Правило
// «раз в 5 итераций вердикт» этого не видит: формально наблюдения есть.

import fs from 'node:fs';
import path from 'node:path';

import { HYPOTHESIS_STALE_AFTER, VERDICT_N, nextHypothesisId } from '../guard/lib/hypothesis-machine.mjs';
import { REGISTRY_JSON, REGISTRY_MD, duplicateOf, loadRegistry, removedWithNumericObservations, similarHypothesis, writeCache } from '../guard/lib/hypothesis-registry.mjs';
import { hypothesisStatus } from '../guard/lib/hypothesis-status.mjs';
import { openStore } from '../store/index.mjs';
import { resolveDbPath } from '../store/db.mjs';

const CYCLE = REGISTRY_MD;
const RETRO = 'tasks/retro-log.md';

const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const has = (f) => argv.includes('--' + f);
const STALE = Number(arg('stale', String(HYPOTHESIS_STALE_AFTER)));

// Отсутствующий файл — не повод падать: прибор должны вызывать и на полупустом дереве
// (guard, бриф, тесты). Нет реестра — открытых гипотез нет; нет ретро — итерация 0.
const readOr = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return '';
  }
};
const cycle = readOr(CYCLE);
const retro = readOr(RETRO);

// --- store: единственный писатель реестра (k5841), Markdown - его рендер -----------------
// Читающие команды по-прежнему читают Markdown (его видят guard и 11 потребителей), но
// пишут H только через store: строка таблицы и наблюдения - рендер строк store.
const STATUS_TOKEN = /^(проверяется|в проверке|ожидает-ci|ожидает ci|подтверждена|опровергнута|снята|заморожена|отброшена|недостаточно данных)/i;
const OBSERVATION_RE = /^-\s*Наблюдение по (H\d+)\s*\(итерация\s+(\d+)\):\s*(.*)$/;
const ROW_ID_RE = /^\|\s*(H\d+)\s*\|\s*(\d{2}\.\d{2})\s*\|/;
const HEADER_RE = /^\|\s*#\s*\|/;
const ALLOWED_STATUSES = ['подтверждена', 'опровергнута', 'снята', 'ожидает-ci'];

const oneLine = (value) => String(value ?? '').replace(/\|/g, '/').replace(/\r?\n/g, ' ').trim();
const splitRow = (line) => line.split('|').map((cell) => cell.trim());
const registryLines = (mdText = cycle) => String(mdText ?? '').split(/\r?\n/);

/** Шапка таблицы реестра: индексы колонок, а не «последняя минус два». */
function registryHeader(lines) {
  const line = lines.find((l) => HEADER_RE.test(l));
  if (!line) return null;
  const cells = splitRow(line);
  const column = (re) => cells.findIndex((cell, i) => i > 0 && re.test(cell));
  return {
    cells,
    text: column(/^гипотез/i),
    prediction: column(/^предсказан/i),
    metric: column(/^метрик/i),
    status: column(/^статус/i),
    evidence: column(/^доказательств/i),
  };
}

/** Реестр Markdown целиком: полный текст строк (parseRegistry обрезает до 70) и наблюдения. */
function parseRegistryEntries(mdText) {
  const lines = registryLines(mdText);
  const header = registryHeader(lines);
  const rows = [];
  const observations = [];
  for (const line of lines) {
    const observed = line.match(OBSERVATION_RE);
    if (observed) {
      observations.push({ hypothesisId: observed[1], iteration: Number(observed[2]), text: observed[3].trim() });
      continue;
    }
    const matched = line.match(ROW_ID_RE);
    if (!matched) continue;
    const cells = splitRow(line);
    const nonEmpty = cells.filter(Boolean);
    const byColumn = Boolean(header) && cells.length === header.cells.length;
    const at = (index, fallback) => (byColumn && index > 0 ? cells[index] : fallback);
    const last = nonEmpty[nonEmpty.length - 1] || '';
    const prev = nonEmpty[nonEmpty.length - 2] || '';
    const fallbackStatus = STATUS_TOKEN.test(last) || !STATUS_TOKEN.test(prev) ? last : prev;
    const columnStatus = at(header?.status, '');
    rows.push({
      id: matched[1],
      date: matched[2],
      text: at(header?.text, nonEmpty[2] || ''),
      prediction: at(header?.prediction, nonEmpty[3] || ''),
      metric: at(header?.metric, ''),
      status: STATUS_TOKEN.test(columnStatus) ? columnStatus : (columnStatus || fallbackStatus),
      evidence: at(header?.evidence, last && last !== fallbackStatus ? last : ''),
    });
  }
  return { rows, observations };
}

const registryDate = (iso) => {
  const date = new Date(iso);
  return String(date.getDate()).padStart(2, '0') + '.' + String(date.getMonth() + 1).padStart(2, '0');
};

/** дд.мм -> ISO: год такой, чтобы дата не оказалась в будущем (реестр - текущий цикл). */
function createdAtFromDate(ddmm, now = new Date()) {
  const [day, month] = ddmm.split('.').map(Number);
  const date = new Date(now.getFullYear(), month - 1, day, 12);
  if (date > now) date.setFullYear(now.getFullYear() - 1);
  return date.toISOString();
}

function formatRow(entry, originalLine, header) {
  const cells = originalLine ? splitRow(originalLine) : new Array(header.cells.length).fill('');
  while (cells.length < header.cells.length) cells.push('');
  cells[0] = '';
  cells[cells.length - 1] = '';
  cells[1] = entry.id;
  cells[2] = registryDate(entry.createdAt);
  if (header.text > 0) cells[header.text] = oneLine(entry.text);
  if (header.prediction > 0) cells[header.prediction] = oneLine(entry.prediction);
  if (header.metric > 0) cells[header.metric] = oneLine(entry.metric);
  if (header.status > 0) cells[header.status] = oneLine(entry.status);
  if (header.evidence > 0) cells[header.evidence] = oneLine(entry.evidence);
  return '| ' + cells.slice(1, -1).map((cell) => String(cell ?? '').trim()).join(' | ') + ' |';
}

const observationLine = (o) => '- Наблюдение по ' + o.hypothesisId + ' (итерация ' + o.iteration + '): ' + oneLine(o.text);

/** Наблюдения store, которых ещё нет строками Markdown, дописываются в раздел наблюдений. */
function appendObservations(lines, observations) {
  const missing = observations.filter((o) => !lines.some((line) => {
    const matched = line.match(OBSERVATION_RE);
    return matched && matched[1] === o.hypothesisId && Number(matched[2]) === o.iteration;
  }));
  if (!missing.length) return lines;
  const rendered = missing.map(observationLine);
  const section = lines.findIndex((line) => /^###\s+Наблюдения/i.test(line));
  if (section < 0) {
    let last = -1;
    lines.forEach((line, i) => { if (OBSERVATION_RE.test(line)) last = i; });
    if (last < 0) lines.forEach((line, i) => { if (ROW_ID_RE.test(line)) last = i; });
    lines.splice(last < 0 ? lines.length : last + 1, 0, ...(last < 0 ? rendered : ['', ...rendered]));
    return lines;
  }
  let end = lines.findIndex((line, i) => i > section && /^#{2,3}\s/.test(line));
  if (end < 0) end = lines.length;
  const placeholder = lines.findIndex((line, i) => i > section && i < end && /^-\s*\(нет\)/.test(line.trim()));
  if (placeholder >= 0) lines.splice(placeholder, 1, ...rendered);
  else lines.splice(end, 0, ...rendered, '');
  return lines;
}

/** Markdown из store: H-строки переписываются, проза и чужие строки остаются как есть. */
function renderRegistry(mdText, entries) {
  const lines = registryLines(mdText);
  const header = registryHeader(lines);
  if (!header) throw new Error('не нашёл реестр гипотез (строки «| Hn |») в ' + CYCLE);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const rendered = new Set();
  let lastRow = -1;
  const out = lines.map((line, index) => {
    const matched = line.match(ROW_ID_RE);
    if (!matched) return line;
    lastRow = index;
    const entry = byId.get(matched[1]);
    if (!entry) return line;
    rendered.add(entry.id);
    return formatRow(entry, line, header);
  });
  const missing = entries.filter((entry) => !rendered.has(entry.id));
  if (missing.length) {
    const after = lastRow >= 0 ? lastRow + 1 : lines.findIndex((line) => /^\|---/.test(line.trim())) + 1;
    out.splice(after, 0, ...missing.map((entry) => formatRow(entry, null, header)));
  }
  const observations = entries.flatMap((entry) => entry.observations.map((o) => ({ ...o, hypothesisId: entry.id })));
  return appendObservations(out, observations).join('\n');
}

/** Расхождения Markdown против store: id, статус, текст и наблюдения. */
function registryDiscrepancies(mdText, entries) {
  const parsed = parseRegistryEntries(mdText);
  const md = new Map(parsed.rows.map((row) => [row.id, row]));
  const stored = new Map(entries.map((entry) => [entry.id, entry]));
  const problems = [];
  for (const id of md.keys()) if (!stored.has(id)) problems.push(id + ': есть в Markdown, нет в store');
  for (const id of stored.keys()) if (!md.has(id)) problems.push(id + ': есть в store, нет в Markdown');
  for (const [id, row] of md) {
    const entry = stored.get(id);
    if (!entry) continue;
    if (row.status !== entry.status) problems.push(id + ': статус Markdown «' + row.status + '» не равен store «' + entry.status + '»');
    if (row.text !== entry.text) problems.push(id + ': текст расходится');
  }
  const tally = (list) => list.reduce((map, key) => map.set(key, (map.get(key) || 0) + 1), new Map());
  const mdObservations = tally(parsed.observations.map((o) => o.hypothesisId + '|' + o.iteration + '|' + o.text));
  const storeObservations = tally(entries.flatMap((entry) => entry.observations.map((o) => entry.id + '|' + o.iteration + '|' + o.text)));
  for (const [key, n] of mdObservations) if (n > (storeObservations.get(key) || 0)) problems.push('наблюдение только в Markdown: ' + key);
  for (const [key, n] of storeObservations) if (n > (mdObservations.get(key) || 0)) problems.push('наблюдение только в store: ' + key);
  return problems;
}

let registryStoreHandle = null;
const registryStore = () => {
  if (!registryStoreHandle) registryStoreHandle = openStore({ file: resolveDbPath() });
  return registryStoreHandle;
};

function backupRegistry(mdText) {
  if (!mdText.trim()) return null;
  const dir = path.join(path.dirname(resolveDbPath()), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'improvement-cycle-' + new Date().toISOString().replace(/[:.]/g, '-') + '.md');
  fs.writeFileSync(file, mdText);
  return file;
}

/** Импорт Markdown в store: полная замена в одной транзакции, сверка H и наблюдений N -> N. */
function importRegistry(store, mdText) {
  const parsed = parseRegistryEntries(mdText);
  const backup = backupRegistry(mdText);
  const entries = parsed.rows.map((row) => ({
    ...row,
    createdAt: createdAtFromDate(row.date),
    updatedAt: createdAtFromDate(row.date),
    observations: parsed.observations
      .filter((o) => o.hypothesisId === row.id)
      .map((o) => ({ iteration: o.iteration, text: o.text })),
  }));
  const imported = store.hypotheses.replaceAll(entries);
  const observations = store.hypotheses.list().reduce((n, entry) => n + entry.observations.length, 0);
  if (imported !== parsed.rows.length || observations !== parsed.observations.length) {
    throw new Error('импорт не сошёлся: H ' + parsed.rows.length + ' -> ' + imported + ', наблюдений ' + parsed.observations.length + ' -> ' + observations);
  }
  return { imported, observations, backup };
}

/** Store с реестром: пустой store впервые наполняется из Markdown (Markdown - в бэкап). */
function registryWithData() {
  const store = registryStore();
  if (!store.hypotheses.count()) {
    try {
      importRegistry(store, cycle);
    } catch (error) {
      console.error('реестр не импортирован в store: ' + (error?.message ?? error));
      process.exit(2);
    }
    return store;
  }
  // Markdown правили в обход store (руками или старым писателем): молча затереть нельзя.
  const problems = registryDiscrepancies(cycle, store.hypotheses.list());
  if (problems.length) {
    console.error('Markdown разошёлся со store (' + problems.length + '): ' + problems.slice(0, 3).join('; '));
    console.error('сначала реши, кто прав: node scripts/hypotheses.mjs import (Markdown -> store) или render (store -> Markdown)');
    process.exit(2);
  }
  return store;
}

/** Мутация реестра: store в транзакции, Markdown пишется только после успешного коммита. */
function registryMutation(change) {
  const store = registryWithData();
  const { result, markdown } = store.transaction(() => {
    const result = change(store.hypotheses);
    return { result, markdown: renderRegistry(cycle, store.hypotheses.list()) };
  });
  fs.writeFileSync(CYCLE, markdown);
  return result;
}

if (argv[0] === 'add') {
  const text = arg('text', '').trim();
  const prediction = arg('prediction', '').trim();
  if (!text || !prediction) {
    console.error('нужно: node scripts/hypotheses.mjs add --text "гипотеза" --prediction "что и по какой метрике"');
    process.exit(2);
  }
  if (!registryHeader(registryLines())) {
    console.error('не нашёл реестр гипотез (строки «| Hn |») в ' + CYCLE);
    process.exit(4);
  }
  const rows = registryWithData().hypotheses.list();
  const dup = duplicateOf(rows, text);
  if (dup) {
    console.error('гипотеза дословно дублирует ' + dup + ' — дай вердикт или наблюдение по ней: node scripts/hypotheses.mjs verdict ' + dup + ' --status <...> --evidence "…"');
    process.exit(3);
  }
  const similar = similarHypothesis(rows, text);
  if (similar) {
    console.error('гипотеза почти дублирует ' + similar.id + ' (Jaccard ' + similar.score + ') — дай вердикт или наблюдение по ней, новую не заводим');
    process.exit(3);
  }
  const id = nextHypothesisId(rows.map((row) => row.id));
  const cardId = arg('card', '') || null;
  registryMutation((hypotheses) => hypotheses.create({ id, text, prediction, cardId }));
  console.log(id + ' добавлена: ' + text);
  process.exit(0);
}

if (argv[0] === 'verdict') {
  const id = (argv[1] || '').trim().toUpperCase();
  const status = arg('status', '');
  const evidence = arg('evidence', '').trim();
  if (!/^H\d+$/.test(id)) {
    console.error('нужно: node scripts/hypotheses.mjs verdict H<n> --status <...> --evidence "..."');
    process.exit(2);
  }
  if (!ALLOWED_STATUSES.includes(status)) {
    console.error('--status: ' + ALLOWED_STATUSES.join(' | '));
    process.exit(2);
  }
  if (!evidence) {
    console.error('нужно --evidence "<числа/факт, на чём основан вердикт>"');
    process.exit(2);
  }
  const store = registryWithData();
  if (!store.hypotheses.get(id)) {
    console.error(id + ' нет в живом реестре (итоговые H лежат в архиве и не редактируются)');
    process.exit(2);
  }
  if (status === 'снята' && !/причин|план|замер|почему|невозможно проверить/i.test(evidence)) {
    console.error('снята требует --evidence с причиной и планом замера: почему гипотеза не проверяется и что вместо неё будет измеряться');
    process.exit(2);
  }
  try {
    registryMutation((hypotheses) => hypotheses.setStatus(id, { status, evidence }));
  } catch (error) {
    console.error(error?.message ?? String(error));
    process.exit(2);
  }
  console.log(id + ': ' + status + ' · ' + evidence);
  process.exit(0);
}

if (argv[0] === 'observe') {
  const id = (argv[1] || '').trim().toUpperCase();
  const iteration = Number(arg('iteration', ''));
  const text = arg('text', '').trim();
  const status = arg('status', '');
  if (!/^H\d+$/.test(id) || !Number.isInteger(iteration) || iteration < 0 || !text || (status && !ALLOWED_STATUSES.includes(status))) {
    console.error('нужно: node scripts/hypotheses.mjs observe H<n> --iteration <номер> --text "что увидел: число/где" [--status <вердикт>]');
    process.exit(2);
  }
  try {
    const result = registryMutation((hypotheses) => {
      if (!hypotheses.get(id)) throw new Error(id + ' нет в живом реестре (итоговые H лежат в архиве и не редактируются)');
      return hypotheses.addObservation({ hypothesisId: id, iteration, text, status: status || null });
    });
    console.log(id + ': наблюдений ' + result.observations.length + ' · итерация ' + iteration + (status ? ' · статус ' + status : ''));
  } catch (error) {
    console.error(error?.message ?? String(error));
    process.exit(2);
  }
  process.exit(0);
}

if (argv[0] === 'import') {
  const store = registryStore();
  try {
    const result = importRegistry(store, cycle);
    fs.writeFileSync(CYCLE, renderRegistry(cycle, store.hypotheses.list()));
    console.log('импорт: H ' + result.imported + ', наблюдений ' + result.observations + (result.backup ? ' · бэкап Markdown: ' + result.backup : ''));
  } catch (error) {
    console.error('импорт не выполнен: ' + (error?.message ?? error));
    process.exit(1);
  }
  process.exit(0);
}

if (argv[0] === 'render') {
  if (!fs.existsSync(resolveDbPath())) {
    console.error('store нет: сначала импорт: node scripts/hypotheses.mjs import');
    process.exit(4);
  }
  const store = registryStore();
  if (!store.hypotheses.count()) {
    console.error('store пуст: сначала импорт: node scripts/hypotheses.mjs import');
    process.exit(4);
  }
  fs.writeFileSync(CYCLE, renderRegistry(cycle, store.hypotheses.list()));
  console.log('реестр отрендерен из store: H ' + store.hypotheses.count());
  process.exit(0);
}

if (argv[0] === 'check') {
  if (!fs.existsSync(resolveDbPath())) {
    console.error('store нет: нечего сверять (сначала import)');
    process.exit(4);
  }
  const store = registryStore();
  const problems = registryDiscrepancies(cycle, store.hypotheses.list());
  if (!problems.length) {
    console.log('0 расхождений: Markdown равен store (H ' + store.hypotheses.count() + ')');
    process.exit(0);
  }
  for (const problem of problems) console.log(problem);
  console.error('расхождений ' + problems.length + ': Markdown и store разошлись');
  process.exit(1);
}

const loaded = loadRegistry({ mdPath: CYCLE, jsonPath: REGISTRY_JSON });
const mdRegistry = loaded.rows;
if (has('next-id') || argv[0] === 'next-id') {
  console.log(nextHypothesisId(mdRegistry.map((r) => r.id)));
  process.exit(0);
}

if (argv[0] === 'reconcile') {
  const list = removedWithNumericObservations(mdRegistry, cycle);
  if (!list.length) console.log('снятых гипотез с числовыми наблюдениями нет');
  for (const x of list) console.log(`${x.id}: снята при наблюдении с числами — пересмотри вердикт: ${x.observations.join(' | ').slice(0, 160)}`);
  if (has('strict') && list.length) process.exit(1);
  process.exit(0);
}

if (has('sync')) {
  // Кэш всегда собирается из Markdown и подписывается штампом этого Markdown.
  const stamp = writeCache(loaded.mdText, mdRegistry, { mdPath: CYCLE, jsonPath: REGISTRY_JSON });
  console.log(`реестр синхронизирован: ${REGISTRY_JSON} · H ${mdRegistry.length} · штамп ${stamp.sourceHash.slice(0, 12)}`);
  process.exit(0);
}
// Источник выбирает штамп, а не mtime: без совпадения штампа решения читают Markdown.
const registry = loaded.registry;
const registrySource = loaded.source;

// Статусы распознаются одной лексикой из scripts/lib/hypothesis-registry.mjs:
// «проверяется» - это статус ячейки, а не строка наблюдения с укушенным словом
// (\b перед кириллицей в JS-регэкспе не работает).

const status = hypothesisStatus({
  registry,
  cycleText: cycle,
  retroText: retro,
  staleAfter: STALE,
});

if (has('json')) {
  process.stdout.write(
    JSON.stringify({
      lastIter: status.lastIter,
      registrySource,
      staleAfter: status.staleAfter,
      open: status.open,
      dead: status.dead,
      fresh: status.fresh,
      stuck: status.stuck,
      moving: status.moving,
      noData: status.noData,
      waitingCi: status.waitingCi,
      overdue: status.overdue,
      extended: status.extended,
    }) + '\n',
  );
  process.exit(0);
}

const { open, moving, stuck, dead, fresh } = status;
console.log(`итерация ${status.lastIter} · открытых ${open.length}: движется ${moving.length}, буксует ${stuck.length}, мёртвых ${dead.length}, новых ${fresh.length}`);
// A-5 (k4541): moving/stuck/dead/fresh приходят id-строками (hypothesis-status.mjs:136-140),
// а fmt писался под строку реестра - r.id у строки undefined и padEnd падал.
// Разрешаем id в строку реестра, недостающие поля - безопасными значениями.
const rowById = new Map(status.rows.map((r) => [r.id, r]));
const fmt = (r) => {
  const row = typeof r === 'string' ? rowById.get(r) : r;
  if (!row) return `  ${String(r)}`;
  const extension = row.extension;
  return `  ${String(row.id ?? '?').padEnd(4)} n=${String(row.n ?? 0).padEnd(2)} последнее=${String(row.lastObs ?? '—').padEnd(3)} без движения=${String(row.idle ?? '—').padEnd(3)} дедлайн=${row.deadline ?? '—'}${row.overdue ? ' ПРОСРОЧЕН' : ''}${extension != null ? ' продлён(n=' + extension + ')' : ''} ${row.text ?? ''}`;
};
if (moving.length) {
  console.log(`движутся (n<${VERDICT_N} — идут к вердикту):`);
  for (const r of moving) console.log(fmt(r));
}
if (stuck.length) {
  console.log(`буксуют (последнее наблюдение старше ${STALE} итераций):`);
  for (const r of stuck) console.log(fmt(r));
}
if (dead.length) {
  console.log('мёртвые (нет ни одного наблюдения):');
  for (const r of dead) console.log(fmt(r));
}
console.log(`всего в реестре ${status.rows.length}, с вердиктом ${status.verdicts}`);
