/**
 * k5887 (срез 3): журналы итераций - store как источник правды, markdown - рендер/экспорт.
 *
 * metrics-log.md и retro-log.md больше не читаются рантаймом: guard, drift, дашборд, тик,
 * metrics-report и spawn-guard берут строки из store (таблицы iterations и retros).
 * Файл остаётся человеческим видом журнала:
 *
 *   dsh-orchestrator journals import [--metrics <файл>] [--retro <файл>] [--store <db>]
 *   dsh-orchestrator journals render [--force] [--store <db>]
 *   dsh-orchestrator journals check            сверка чисел store против файла
 *   dsh-orchestrator journals list [--json]
 *   dsh-orchestrator journals fix --id <id> [--journal iterations|retros] [--remove] [--set поле=значение]
 *
 * Импорт идемпотентен (как agent-timer import и reviews import): повтор даёт 0 новых строк.
 * Рендер односторонний (store -> файл) и сохраняет не-журнальные части файла - шапку,
 * сжатую историю и заметки о ротации - поэтому второй прогон байт-в-байт равен первому.
 */
import fs from 'node:fs';
import path from 'node:path';

import { openStore, renderMetricRow } from '../store/index.mjs';
import { runtimeDbPath } from '../store/db.mjs';
import { METRICS_HEADER, workspaceJournalPaths } from './iteration.mjs';

/** Журналы, которые обслуживает команда. */
export const JOURNAL_PATHS = Object.freeze({
  metrics: 'tasks/metrics-log.md',
  retro: 'tasks/retro-log.md',
});

/** Строка живой таблицы метрик (шапка и сжатая история не считаются). */
export const METRIC_ROW_RE = /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/;

/** Заголовок записи ретро. */
export const RETRO_HEADING_RE = /^## Итерация (\d+[a-zа-я]?) · (\S+)\s*$/i;

/**
 * Строка таблицы метрик -> запись iterations.
 * Заметка забирает всё после 11-го столбца: старые строки могли содержать «|».
 */
export function parseMetricLine(line = '') {
  const text = String(line ?? '').trim();
  if (!METRIC_ROW_RE.test(text)) return null;
  const cells = text.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  // Короткая строка - исторический/тестовый формат: недостающие столбцы пустые,
  // а не потерянная запись. Полный формат живого журнала - 11 столбцов.
  if (cells.length < 2 || !cells[1]) return null;
  while (cells.length < 11) cells.push('');
  return {
    date: cells[0], card: cells[1], tCode: cells[2], tReview: cells[3], rounds: cells[4],
    gates: cells[5], flakes: cells[6], files: cells[7], tree: cells[8], outcome: cells[9],
    note: cells.slice(10).join('|').trim(),
  };
}

/** Все строки метрик файла в порядке файла. */
export function parseMetricLines(text = '') {
  return String(text ?? '').split(/\r?\n/).map(parseMetricLine).filter(Boolean);
}

/**
 * Записи ретро файла в порядке файла.
 * Блок = «## Итерация N · kX», строка «Снято: …» и тело до следующего заголовка;
 * тело хранится дословно (с хвостовыми переводами строк) - рендер возвращает файл байт-в-байт.
 * @returns {{entries: object[], invalid: number, prefix: string}}
 */
export function parseRetroEntries(text = '') {
  const source = String(text ?? '');
  const starts = [...source.matchAll(/^## Итерация /gm)].map((m) => m.index);
  if (!starts.length) return { entries: [], invalid: 0, prefix: source };
  const entries = [];
  let invalid = 0;
  for (let i = 0; i < starts.length; i += 1) {
    const block = source.slice(starts[i], starts[i + 1] ?? source.length);
    const lines = block.split('\n');
    const head = lines[0].match(RETRO_HEADING_RE);
    if (!head) { invalid += 1; continue; }
    // Исторические записи бывают без штампа «Снято»: ts пустой, тело - со второй строки.
    const stamp = (lines[1] ?? '').match(/^Снято:\s*(\S+)\s*$/);
    entries.push({
      iteration: head[1], card: head[2], ts: stamp ? stamp[1] : '',
      lesson: lines.slice(stamp ? 3 : 1).join('\n'),
    });
  }
  return { entries, invalid, prefix: source.slice(0, starts[0]) };
}

/** Части документа метрик вокруг строк таблицы: шапка/сжатая история и хвост. */
export function metricDocumentParts(text = '') {
  const lines = String(text ?? '').split(/\r?\n/);
  const rowIndexes = lines.map((line, i) => (METRIC_ROW_RE.test(line) ? i : -1)).filter((i) => i >= 0);
  if (!rowIndexes.length) {
    const all = String(text ?? '');
    return { prefix: all && !all.endsWith('\n') ? all + '\n' : all, suffix: '' };
  }
  const first = rowIndexes[0];
  const last = rowIndexes[rowIndexes.length - 1];
  return {
    prefix: lines.slice(0, first).join('\n') + (first > 0 ? '\n' : ''),
    suffix: lines.slice(last + 1).join('\n'),
  };
}

/** Путь store: явный файл важнее корня, корень - как у рантайма (главный checkout). */
export function journalsStoreFile({ root, file } = {}) {
  return file ? path.resolve(file) : runtimeDbPath({ root });
}

/** Пути журналов: аргументы команды важнее workspace-конфига. */
export function journalPathsFor({ root = process.cwd(), metrics, retro } = {}) {
  const base = workspaceJournalPaths({ root });
  return {
    ...base,
    metrics: typeof metrics === 'string' && metrics.trim() ? metrics.trim() : base.metrics,
    retro: typeof retro === 'string' && retro.trim() ? retro.trim() : base.retro,
  };
}

/**
 * Тексты журналов из store - ровно то, что читают парсеры guard/drift/дашборда.
 * Store нет или не открылся - пустые тексты: файл не подставляется даже как фолбэк
 * (он рендер, а не второй источник).
 * @returns {{available: boolean, metricsText: string, retroText: string, metrics: object[], retros: object[]}}
 */
export function readJournalTexts({ root, file } = {}) {
  const dbFile = journalsStoreFile({ root, file });
  if (!fs.existsSync(dbFile)) return { available: false, metricsText: '', retroText: '', metrics: [], retros: [] };
  const store = openStore({ file: dbFile });
  try {
    const metrics = store.journals.iterations.list();
    const retros = store.journals.retros.list();
    return {
      available: true,
      metrics,
      retros,
      metricsText: store.journals.iterations.render(),
      retroText: store.journals.retros.render(),
    };
  } finally {
    store.close();
  }
}

/** Синтетическое время строки для хронологии: дата файла + позиция внутри неё. */
function importTs(entry, index) {
  const base = Date.parse(entry.date + 'T00:00:00.000Z');
  if (!Number.isFinite(base)) return undefined;
  return new Date(base + index * 1000).toISOString();
}

/**
 * Импорт markdown-журналов в store. Повтор идемпотентен: строки метрик сверяются
 * мультимножеством рендера, ретро - ключом итерация+карточка.
 * @returns {{metrics: object, retros: object, metricRows: number, retroEntries: number, files: object}}
 */
export function importJournals({ store, root = process.cwd(), paths = journalPathsFor({ root }) } = {}) {
  if (!store?.journals?.iterations?.importRows || !store?.journals?.retros?.importEntries) {
    throw new TypeError('importJournals.store: нужен открытый store с журналами итераций');
  }
  const readText = (rel) => {
    try { return fs.readFileSync(path.resolve(root, rel), 'utf8'); } catch { return null; }
  };
  const metricsText = readText(paths.metrics);
  const retroText = readText(paths.retro);
  const metricRows = metricsText === null ? [] : parseMetricLines(metricsText);
  const retroParsed = retroText === null ? { entries: [], invalid: 0 } : parseRetroEntries(retroText);
  const metrics = store.journals.iterations.importRows(metricRows.map((row, i) => ({ ...row, ts: importTs(row, i) })));
  const retros = store.journals.retros.importEntries(retroParsed.entries);
  return {
    metrics: { ...metrics, rows: metricRows.length },
    retros: { ...retros, invalid: retros.invalid + retroParsed.invalid, rows: retroParsed.entries.length },
    metricRows: metricRows.length,
    retroEntries: retroParsed.entries.length,
    files: { metrics: metricsText !== null, retro: retroText !== null },
  };
}

/** Блоки ретро из store с ровным разделением записей (одна пустая строка). */
export function renderRetroDocument(retros = [], prefix = '') {
  let out = prefix && !prefix.endsWith('\n') ? prefix + '\n' : prefix;
  for (const entry of retros) {
    if (out && !out.endsWith('\n\n')) out += out.endsWith('\n') ? '\n' : '\n\n';
    out += '## Итерация ' + entry.iteration + ' · ' + entry.card + '\n'
      + (entry.ts ? 'Снято: ' + entry.ts + '\n\n' : '') + entry.lesson;
  }
  return out;
}

/**
 * Рендер журналов из store в файлы (явный экспорт). Шапка, сжатая история и заметки
 * о ротации сохраняются из текущего файла: store владеет записями, не комментариями.
 * Пустой store не затирает непустой журнал без force.
 * @returns {{metrics: string, retro: string, written: string[]}}
 */
export function renderJournals({ store, root = process.cwd(), paths = journalPathsFor({ root }), force = false } = {}) {
  if (!store?.journals?.iterations?.render || !store?.journals?.retros?.list) {
    throw new TypeError('renderJournals.store: нужен открытый store с журналами итераций');
  }
  const target = (rel) => path.resolve(root, rel);
  const existing = (rel) => {
    try { return fs.readFileSync(target(rel), 'utf8'); } catch { return ''; }
  };
  const iterations = store.journals.iterations.list();
  const retros = store.journals.retros.list();
  if (!force && !iterations.length && existing(paths.metrics).trim()) {
    throw new Error('renderJournals: store пуст, а ' + paths.metrics + ' не пуст - отказ перезаписи архива (--force)');
  }
  if (!force && !retros.length && existing(paths.retro).trim()) {
    throw new Error('renderJournals: store пуст, а ' + paths.retro + ' не пуст - отказ перезаписи архива (--force)');
  }

  const metricsOld = existing(paths.metrics);
  const { prefix: metricsPrefix, suffix: metricsSuffix } = metricsOld
    ? metricDocumentParts(metricsOld)
    : { prefix: METRICS_HEADER, suffix: '' };
  const metrics = metricsPrefix + iterations.map(renderMetricRow).join('\n')
    + (iterations.length ? '\n' : '') + metricsSuffix;

  const retroOld = existing(paths.retro);
  const retroPrefix = retroOld ? parseRetroEntries(retroOld).prefix : '';
  const retro = renderRetroDocument(retros, retroPrefix);

  const written = [];
  for (const [rel, text] of [[paths.metrics, metrics], [paths.retro, retro]]) {
    // Пустой store не создаёт пустой файл: писать нечего, а «журнала нет» честнее.
    if (!text && !fs.existsSync(target(rel))) continue;
    fs.mkdirSync(path.dirname(target(rel)), { recursive: true });
    fs.writeFileSync(target(rel), text, 'utf8');
    written.push(rel);
  }
  return { metrics, retro, written };
}

/**
 * Сверка чисел store против файла: мультимножество строк метрик и ключи ретро.
 * exit 1 при расхождении - это проверка, а не отчёт.
 * @returns {{ok: boolean, store: object, file: object, problems: string[]}}
 */
export function checkJournals({ store, root = process.cwd(), paths = journalPathsFor({ root }) } = {}) {
  const readText = (rel) => {
    try { return fs.readFileSync(path.resolve(root, rel), 'utf8'); } catch { return ''; }
  };
  const fileMetrics = parseMetricLines(readText(paths.metrics));
  const fileRetro = parseRetroEntries(readText(paths.retro));
  const storeMetrics = store.journals.iterations.list();
  const storeRetros = store.journals.retros.list();
  const multiset = (rows, render) => {
    const map = new Map();
    for (const row of rows) { const key = render(row); map.set(key, (map.get(key) ?? 0) + 1); }
    return map;
  };
  const sameMultiset = (a, b) => a.size === b.size && [...a].every(([key, n]) => b.get(key) === n);
  const problems = [];
  const storeMetricSet = multiset(storeMetrics, (row) => row.date + '\u0000' + row.card);
  const fileMetricSet = multiset(fileMetrics, (row) => row.date + '\u0000' + row.card);
  if (storeMetrics.length !== fileMetrics.length) {
    problems.push('строк метрик: store ' + storeMetrics.length + ' ≠ файл ' + fileMetrics.length);
  }
  if (!sameMultiset(multiset(storeMetrics, renderMetricRow), multiset(fileMetrics, renderMetricRow))) {
    problems.push('строки метрик расходятся по содержимому (пары дата+карточка: store ' + storeMetricSet.size + ', файл ' + fileMetricSet.size + ')');
  }
  const storeRetroKeys = new Set(storeRetros.map((e) => e.iteration + '\u0000' + e.card));
  const fileRetroKeys = new Set(fileRetro.entries.map((e) => e.iteration + '\u0000' + e.card));
  const missing = [...fileRetroKeys].filter((k) => !storeRetroKeys.has(k));
  const extra = [...storeRetroKeys].filter((k) => !fileRetroKeys.has(k));
  if (missing.length || extra.length) {
    problems.push('ретро: нет в store ' + missing.length + ', лишних в store ' + extra.length);
  }
  return {
    ok: problems.length === 0,
    store: { metrics: storeMetrics.length, retros: storeRetros.length },
    file: { metrics: fileMetrics.length, retros: fileRetro.entries.length, invalidRetro: fileRetro.invalid },
    problems,
  };
}

/** Журналы, строки которых можно править по id: имена репозиториев store. */
export const FIXABLE_JOURNALS = Object.freeze(['iterations', 'retros']);

/** Поля, которые принимает правка: те же, что пишут add/import. */
export const FIXABLE_FIELDS = Object.freeze({
  iterations: Object.freeze([
    'iteration', 'card', 'date', 'tCode', 'tReview', 'rounds', 'gates', 'flakes', 'files',
    'tree', 'outcome', 'note', 'model', 'kind', 'ts', 'source',
  ]),
  retros: Object.freeze(['iteration', 'card', 'lesson', 'ts']),
});

/**
 * Имя журнала к каноническому: человек говорит «метрика»/«ретро», store - iterations/retros.
 * @returns {'iterations'|'retros'|null} null - неизвестный журнал.
 */
export function journalKey(value = 'iterations') {
  const key = String(value ?? '').trim().toLowerCase();
  if (key === 'iterations' || key === 'metrics' || key === 'metric') return 'iterations';
  if (key === 'retros' || key === 'retro') return 'retros';
  return null;
}

/**
 * k5906: штатное исправление/удаление ошибочной строки журнала итераций.
 *
 * Строка меняется в store по id, событие journal_row_changed пишется той же транзакцией,
 * а markdown-журналы перерендериваются из store - файл не правится руками, поэтому store
 * и рендер не расходятся. force у рендера: удаление последней строки не должно упираться
 * в защиту «пустой store не затирает журнал».
 *
 * @param {{store: object, root?: string, paths?: object, journal?: string, id: number|string,
 *   remove?: boolean, set?: object, actor?: string}} params
 * @returns {{ok: boolean, journal: string, action: 'update'|'remove', id: number,
 *   before: object, after: object|null, eventId: number, rendered: string[]}}
 */
export function fixJournalRow({
  store, root = process.cwd(), paths = journalPathsFor({ root }),
  journal = 'iterations', id, remove = false, set = {}, actor = 'lead',
} = {}) {
  const key = journalKey(journal);
  if (!key) throw new Error('fixJournalRow.journal: iterations|retros (или metrics|retro)');
  const repo = store?.journals?.[key];
  if (!repo?.get || !repo?.update || !repo?.remove) {
    throw new TypeError('fixJournalRow.store: нужен открытый store с журналами итераций');
  }
  if (typeof store.events?.append !== 'function') {
    throw new TypeError('fixJournalRow.store: нужен журнал событий - правка без аудита не пишется');
  }
  const rowId = Number(id);
  if (!Number.isInteger(rowId) || rowId <= 0) throw new Error('fixJournalRow.id: целый id > 0');
  const fields = set ?? {};
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) {
    throw new Error('fixJournalRow.set: объект полей');
  }
  const names = Object.keys(fields);
  if (remove && names.length) throw new Error('fixJournalRow: поля и remove вместе не принимаются');
  if (!remove && !names.length) throw new Error('fixJournalRow: нужен remove или хотя бы одно поле');
  const allowed = FIXABLE_FIELDS[key];
  for (const name of names) {
    if (!allowed.includes(name)) {
      throw new Error('fixJournalRow.set: неизвестное поле «' + name + '» (есть: ' + allowed.join(', ') + ')');
    }
  }
  const before = repo.get(rowId);
  if (!before) throw new Error('fixJournalRow: строки ' + key + '#' + rowId + ' нет в store');
  let after = null;
  const transact = typeof store.transaction === 'function' ? store.transaction : (fn) => fn();
  const event = transact(() => {
    if (remove) {
      if (!repo.remove(rowId)) throw new Error('fixJournalRow: строку ' + key + '#' + rowId + ' уже удалили');
    } else {
      after = repo.update(rowId, fields);
      if (!after) throw new Error('fixJournalRow: строки ' + key + '#' + rowId + ' нет в store');
    }
    const cardId = before.card && typeof store.cards?.get === 'function' && store.cards.get(before.card) ? before.card : null;
    const changes = remove ? null : Object.fromEntries(names.map((name) => [name, {
      from: before[name] ?? null, to: after[name] ?? null,
    }]));
    return store.events.append({
      kind: 'journal_row_changed',
      cardId,
      actor,
      payload: {
        journal: key,
        action: remove ? 'remove' : 'update',
        rowId,
        iteration: before.iteration == null ? null : String(before.iteration),
        card: before.card ?? null,
        ...(changes ? { changes } : {}),
      },
    });
  });
  let rendered = [];
  try {
    rendered = renderJournals({ store, root, paths, force: true }).written;
  } catch (error) {
    const failure = new Error('строка ' + key + '#' + rowId + ' исправлена в store (событие ' + event.id
      + '), но рендер журналов не удался: ' + error.message + ' - повтори journals render --force');
    failure.committed = true;
    throw failure;
  }
  return { ok: true, journal: key, action: remove ? 'remove' : 'update', id: rowId, before, after, eventId: event.id, rendered };
}

function parseArgs(argv = []) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { out[key] = next; i += 1; } else out[key] = true;
  }
  return out;
}

const USAGE = 'использование: journals import [--metrics <файл>] [--retro <файл>] [--store <db>] | journals render [--force] [--store <db>] | journals check | journals list [--json] | journals fix --id <id> [--journal iterations|retros] [--remove] [--set поле=значение]';

/** Имена полей CLI к полям store: человек пишет t-code, строка живёт как tCode. */
const FIX_FIELD_ALIASES = Object.freeze({ 't-code': 'tCode', 't-review': 'tReview' });

/** Аргументы journals fix; повторяемый --set собирается в объект (последний ключ побеждает). */
function parseFixArgs(argv = []) {
  const out = { set: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const name = arg.slice(2);
    const next = argv[i + 1];
    const value = next !== undefined && !next.startsWith('--') ? next : true;
    if (value !== true) i += 1;
    if (name === 'set') {
      const text = String(value);
      const at = text.indexOf('=');
      if (at <= 0) {
        console.error('journals fix: --set ждёт поле=значение, получено «' + text + '»');
        return null;
      }
      const field = text.slice(0, at).trim();
      out.set[FIX_FIELD_ALIASES[field] ?? field] = text.slice(at + 1);
    } else {
      out[name] = value;
    }
  }
  return out;
}

/** journals fix: правка/удаление строки store с событием и перерендером файлов. */
function fixMain(argv = []) {
  const options = parseFixArgs(argv);
  if (!options) return 2;
  const root = process.cwd();
  const paths = journalPathsFor({
    root,
    metrics: typeof options.metrics === 'string' ? options.metrics : '',
    retro: typeof options.retro === 'string' ? options.retro : '',
  });
  const dbFile = journalsStoreFile({ root, file: typeof options.store === 'string' ? options.store : '' });
  if (!fs.existsSync(dbFile)) {
    console.error('store не найден: ' + dbFile + ' (сначала journals import)');
    return 2;
  }
  const store = openStore({ file: dbFile });
  try {
    const result = fixJournalRow({
      store, root, paths, journal: options.journal ?? 'iterations', id: options.id,
      remove: options.remove === true, set: options.set, actor: 'user',
    });
    console.log('исправлено: ' + result.journal + '#' + result.id + ' · ' + result.action + ' · событие ' + result.eventId);
    for (const rel of result.rendered) console.log('перерендер ' + rel);
    return 0;
  } catch (error) {
    console.error('journals fix: ' + error.message);
    return 1;
  } finally {
    store.close();
  }
}

/** CLI журналов итераций: импорт хвоста, явный экспорт, сверка, чтение и правка строки. */
export function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  if (command === 'fix') return fixMain(rest);
  const args = parseArgs(rest);
  const root = process.cwd();
  const paths = journalPathsFor({ root, metrics: typeof args.metrics === 'string' ? args.metrics : '', retro: typeof args.retro === 'string' ? args.retro : '' });
  const dbFile = journalsStoreFile({ root, file: typeof args.store === 'string' ? args.store : '' });
  if (command === 'import' || command === 'render' || command === 'check' || command === 'list') {
    // Чтение не создаёт пустую БД: list честно пуст, render/check называют отсутствие store.
    if (command !== 'import' && !fs.existsSync(dbFile)) {
      if (command === 'list') {
        console.log('строк метрик 0 · ретро 0');
        return 0;
      }
      console.error('store не найден: ' + dbFile + ' (сначала journals import)');
      return 2;
    }
    const store = openStore({ file: dbFile });
    try {
      if (command === 'import') {
        const result = importJournals({ store, root, paths });
        console.log('импорт: метрик строк ' + result.metrics.rows + ' · создано ' + result.metrics.imported + ' · пропущено ' + result.metrics.skipped + ' · неполных ' + result.metrics.invalid);
        console.log('импорт: ретро записей ' + result.retros.rows + ' · создано ' + result.retros.imported + ' · пропущено ' + result.retros.skipped + ' · конфликтов ' + result.retros.conflicts + ' · неполных ' + result.retros.invalid);
        return 0;
      }
      if (command === 'render') {
        const result = renderJournals({ store, root, paths, force: args.force === true });
        for (const rel of result.written) console.log('экспорт ' + rel + ': ' + result[rel === paths.metrics ? 'metrics' : 'retro'].split(/\r?\n/).length + ' строк');
        return 0;
      }
      if (command === 'check') {
        const result = checkJournals({ store, root, paths });
        console.log('store: строк метрик ' + result.store.metrics + ', ретро ' + result.store.retros);
        console.log('файл: строк метрик ' + result.file.metrics + ', ретро ' + result.file.retros);
        for (const problem of result.problems) console.error('✗ ' + problem);
        if (result.ok) console.log('✓ числа совпадают');
        return result.ok ? 0 : 1;
      }
      const rows = store.journals.iterations.list();
      const retros = store.journals.retros.list();
      if (args.json) console.log(JSON.stringify({ metrics: rows, retros }, null, 2));
      else console.log('строк метрик ' + rows.length + ' · ретро ' + retros.length);
      return 0;
    } finally {
      store.close();
    }
  }
  console.error(USAGE);
  return 2;
}
