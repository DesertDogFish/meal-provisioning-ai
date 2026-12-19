/**
 * k5887 (срез 4): реестр теорий - журнал store, tasks/theories.jsonl - рендер/экспорт.
 *
 * Теории из отчётов агентов больше не читаются рантаймом из файла: guard, дашборд и
 * theories.mjs берут записи из store.journals.theories (таблица theories). Файл остаётся
 * человеческим видом журнала и импортируется односторонне:
 *
 *   dsh-orchestrator theories import [--file tasks/theories.jsonl] [--store <db>]
 *   dsh-orchestrator theories render [--out tasks/theories.jsonl] [--force] [--store <db>]
 *   dsh-orchestrator theories check              сверка чисел store против файла
 *   dsh-orchestrator theories list [--json]
 *
 * Импорт идемпотентен (как reviews import и journals import): повтор даёт 0 новых строк.
 * store по умолчанию - .dsh/orchestrator.db главного checkout: из worktree не появляется
 * вторая база (то же правило, что у доски и метрик).
 */
import fs from 'node:fs';
import path from 'node:path';

import { openStore } from '../store/index.mjs';
import { runtimeDbPath } from '../store/db.mjs';
import { latestTheories } from '../guard/lib/theories.mjs';

/** Проектный путь реестра: файл - рендер, а не источник правды. */
export const THEORIES_FILE = 'tasks/theories.jsonl';

/** Путь store: явный файл важнее корня, корень - как у рантайма (главный checkout). */
export function theoriesStoreFile({ root, file } = {}) {
  return file ? path.resolve(file) : runtimeDbPath({ root });
}

/** Разбор JSONL: битая строка считается invalid, а не роняет импорт. */
export function parseTheoryLines(text = '') {
  const records = [];
  let invalid = 0;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      if (!record || typeof record !== 'object' || Array.isArray(record)) { invalid += 1; continue; }
      // Указатель экспорт-архива (k5896) - не теория: у него нет id/at/status.
      if (record.archived === true) continue;
      records.push(record);
    } catch {
      invalid += 1;
    }
  }
  return { records, invalid };
}

/**
 * Реестр из store: записи журнала, их текст-рендер и признак доступности.
 * Store нет или не открылся - available:false и пусто: файл не подставляется даже
 * как фолбэк (он рендер, а не второй источник).
 * @returns {{available: boolean, records: object[], text: string}}
 */
export function readTheoryRegistry({ root, file } = {}) {
  const dbFile = theoriesStoreFile({ root, file });
  if (!fs.existsSync(dbFile)) return { available: false, records: [], text: '' };
  let store;
  try {
    store = openStore({ file: dbFile });
    return {
      available: true,
      records: store.journals.theories.list().map((row) => row.payload),
      text: store.journals.theories.render(),
    };
  } catch {
    return { available: false, records: [], text: '' };
  } finally {
    store?.close();
  }
}

/** Записи реестра в порядке журнала (последняя строка по id побеждает при разборе). */
export function readTheoryRecords(options = {}) {
  return readTheoryRegistry(options).records;
}

/** Импорт хвоста файла в store: повтор ничего не дублирует (канонический JSON записи). */
export function importTheories({ store, file = THEORIES_FILE } = {}) {
  if (!store?.journals?.theories?.importRows) throw new TypeError('importTheories.store: нужен открытый store с журналом теорий');
  const text = fs.readFileSync(file, 'utf8');
  const parsed = parseTheoryLines(text);
  const result = store.journals.theories.importRows(parsed.records);
  return { ...result, invalid: result.invalid + parsed.invalid, rows: parsed.records.length };
}

/**
 * Рендер реестра в файл (явный экспорт) или в строку.
 * Пустой store не затирает непустой архив: экспорт односторонний, но не разрушающий.
 */
export function renderTheories({ store, out = null, force = false } = {}) {
  if (!store?.journals?.theories?.render) throw new TypeError('renderTheories.store: нужен открытый store с журналом теорий');
  const text = store.journals.theories.render();
  if (out) {
    const target = path.resolve(out);
    const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (!force && !text.trim() && existing.trim()) {
      throw new Error('renderTheories: store пуст, а ' + target + ' не пуст - отказ перезаписи архива (--force)');
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, 'utf8');
  }
  return text;
}

const canonical = (record) => JSON.stringify(record);

const multiset = (records) => {
  const map = new Map();
  for (const record of records) {
    const key = canonical(record);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
};

/**
 * Сверка чисел store против файла: мультимножество записей и счётчик последних версий.
 * exit 1 при расхождении - это проверка, а не отчёт.
 * @returns {{ok: boolean, store: object, file: object, problems: string[]}}
 */
export function checkTheories({ store, file = THEORIES_FILE } = {}) {
  if (!store?.journals?.theories?.list) throw new TypeError('checkTheories.store: нужен открытый store с журналом теорий');
  const fileText = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const parsed = parseTheoryLines(fileText);
  const storeRecords = store.journals.theories.list().map((row) => row.payload);
  const storeSet = multiset(storeRecords);
  const fileSet = multiset(parsed.records);
  const problems = [];
  if (parsed.invalid) problems.push('неполных строк в файле: ' + parsed.invalid);
  if (storeRecords.length !== parsed.records.length) {
    problems.push('строк: store ' + storeRecords.length + ' ≠ файл ' + parsed.records.length);
  }
  const missing = [...fileSet].filter(([key, n]) => (storeSet.get(key) ?? 0) < n);
  const extra = [...storeSet].filter(([key, n]) => (fileSet.get(key) ?? 0) < n);
  if (missing.length || extra.length) {
    problems.push('записи расходятся по содержимому: нет в store ' + missing.length + ', лишних в store ' + extra.length);
  }
  const storeLatest = latestTheories(storeRecords).length;
  const fileLatest = latestTheories(parsed.records).length;
  return {
    ok: problems.length === 0,
    store: { lines: storeRecords.length, theories: storeLatest },
    file: { lines: parsed.records.length, theories: fileLatest, invalid: parsed.invalid },
    problems,
  };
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

const USAGE = 'использование: theories import [--file <реестр>] [--store <db>] | theories render [--out <файл>] [--force] [--store <db>] | theories check | theories list [--json]';

/** CLI реестра теорий: импорт хвоста, явный экспорт, сверка и чтение. */
export function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const args = parseArgs(rest);
  const dbFile = theoriesStoreFile({ file: typeof args.store === 'string' ? args.store : '' });
  if (command === 'list') {
    const { records } = readTheoryRegistry({ file: dbFile });
    const latest = latestTheories(records);
    if (args.json) console.log(JSON.stringify(latest, null, 2));
    else for (const record of latest) console.log([record.id, record.card, record.agent, record.status, record.path, record.at].filter(Boolean).join(' · '));
    console.log('теорий: ' + latest.length + ' · строк журнала: ' + records.length);
    return 0;
  }
  if (command === 'import' || command === 'render' || command === 'check') {
    if (command !== 'import' && !fs.existsSync(dbFile)) {
      console.error('store не найден: ' + dbFile + ' (сначала theories import)');
      return 2;
    }
    const store = openStore({ file: dbFile });
    try {
      if (command === 'import') {
        const file = typeof args.file === 'string' ? path.resolve(args.file) : THEORIES_FILE;
        if (!fs.existsSync(file)) {
          console.error('реестра нет: ' + file);
          return 2;
        }
        const result = importTheories({ store, file });
        console.log('импорт ' + file + ': строк ' + result.rows + ' · создано ' + result.imported + ' · пропущено ' + result.skipped + ' · неполных ' + result.invalid);
        return 0;
      }
      if (command === 'render') {
        const out = typeof args.out === 'string' ? path.resolve(args.out) : THEORIES_FILE;
        const text = renderTheories({ store, out, force: args.force === true });
        console.log('экспорт ' + out + ': строк ' + text.split(/\r?\n/).filter(Boolean).length);
        return 0;
      }
      const result = checkTheories({ store, file: typeof args.file === 'string' ? path.resolve(args.file) : THEORIES_FILE });
      console.log('store: строк ' + result.store.lines + ', теорий ' + result.store.theories);
      console.log('файл: строк ' + result.file.lines + ', теорий ' + result.file.theories);
      for (const problem of result.problems) console.error('✗ ' + problem);
      if (result.ok) console.log('✓ числа совпадают');
      return result.ok ? 0 : 1;
    } finally {
      store.close();
    }
  }
  console.error(USAGE);
  return 2;
}
