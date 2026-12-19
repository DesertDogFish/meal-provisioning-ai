/**
 * k5887: вердикты ревью - журнал store, tasks/reviews.jsonl - рендер/экспорт.
 *
 * Рантайм (guard, метрики, панель) читает store.reviews по событию review_verdict;
 * файл читают только человек и штатный импорт хвоста. Импорт идемпотентен по
 * card+commit+verdict, экспорт односторонний: store -> файл. Обратно - только import.
 *
 *   dsh-orchestrator reviews import [--file tasks/reviews.jsonl] [--store <db>]
 *   dsh-orchestrator reviews render [--out tasks/reviews.jsonl] [--store <db>]
 *   dsh-orchestrator reviews list [--card k...] [--json]
 *
 * store по умолчанию - .dsh/orchestrator.db главного checkout: из worktree не
 * появляется вторая база (то же правило, что у доски и метрик).
 */
import fs from 'node:fs';
import path from 'node:path';

import { openStore } from '../store/index.mjs';
import { runtimeDbPath } from '../store/db.mjs';
import { BYPASS_ERROR_CODE, assertBypassAllowed } from '../process/bypass.mjs';

/** Проектный путь журнала: файл - рендер, а не источник правды. */
export const REVIEWS_FILE = 'tasks/reviews.jsonl';

/** Разбор JSONL: битая строка считается invalid, а не роняет импорт. */
export function parseReviewRows(text = '') {
  const rows = [];
  let invalid = 0;
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (row && typeof row === 'object' && !Array.isArray(row)) rows.push(row);
      else invalid += 1;
    } catch {
      invalid += 1;
    }
  }
  return { rows, invalid };
}

/** Путь store: явный файл важнее корня, корень - как у рантайма (главный checkout). */
export function reviewsStoreFile({ root, file } = {}) {
  return file ? path.resolve(file) : runtimeDbPath({ root });
}

/**
 * Вердикты из store в форме прежних строк reviews.jsonl.
 * Нет store - пусто: файл вместо журнала не читается даже как фолбэк.
 */
export function readReviews({ root, file } = {}) {
  const dbFile = reviewsStoreFile({ root, file });
  if (!fs.existsSync(dbFile)) return [];
  const store = openStore({ file: dbFile });
  try {
    return store.reviews.list();
  } finally {
    store.close();
  }
}

/**
 * Импорт хвоста файла в store: повтор ничего не дублирует (card+commit+verdict).
 * k5949: при gates.forbidBypass=true импорт запрещён - ручная строка файла обошла бы
 * гейты review-record (read-only снимок, evidence тестов, «автор не ревьюит»).
 */
export function importReviews({ store, file = REVIEWS_FILE } = {}) {
  if (!store?.reviews?.importRows) throw new TypeError('importReviews.store: нужен открытый store');
  assertBypassAllowed({ source: store.settings, route: 'reviews-import', detail: 'импорт файла: ' + file });
  const text = fs.readFileSync(file, 'utf8');
  const parsed = parseReviewRows(text);
  const result = store.reviews.importRows(parsed.rows);
  return { ...result, invalid: result.invalid + parsed.invalid, rows: parsed.rows.length };
}

/**
 * Рендер журнала в файл (явный экспорт) или в строку.
 * Пустой store не затирает непустой архив: экспорт - односторонний, но не разрушающий.
 */
export function renderReviews({ store, out = null, force = false } = {}) {
  if (!store?.reviews?.render) throw new TypeError('renderReviews.store: нужен открытый store');
  const text = store.reviews.render();
  if (out) {
    const target = path.resolve(out);
    const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (!force && !text.trim() && existing.trim()) {
      throw new Error('renderReviews: store пуст, а ' + target + ' не пуст - отказ перезаписи архива (--force)');
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text, 'utf8');
  }
  return text;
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

const USAGE = 'использование: reviews import [--file <журнал>] [--store <db>] | reviews render [--out <файл>] [--store <db>] | reviews list [--card <id>] [--json] [--store <db>]';

/** CLI журнала вердиктов: импорт хвоста, явный экспорт и чтение. */
export function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const args = parseArgs(rest);
  const dbFile = reviewsStoreFile({ file: typeof args.store === 'string' ? args.store : '' });
  if (command === 'list') {
    const rows = readReviews({ file: dbFile });
    const shown = typeof args.card === 'string' ? rows.filter((row) => row.card === args.card) : rows;
    if (args.json) console.log(JSON.stringify(shown, null, 2));
    else for (const row of shown) console.log([row.at, row.card, row.verdict, row.reviewer, row.commit, row.notes].filter(Boolean).join(' · '));
    console.log('вердиктов: ' + shown.length);
    return 0;
  }
  if (command === 'import' || command === 'render') {
    const store = openStore({ file: dbFile });
    try {
      if (command === 'import') {
        const file = typeof args.file === 'string' ? path.resolve(args.file) : REVIEWS_FILE;
        if (!fs.existsSync(file)) {
          console.error('журнала нет: ' + file);
          return 2;
        }
        let result;
        try {
          result = importReviews({ store, file });
        } catch (error) {
          if (error?.code !== BYPASS_ERROR_CODE) throw error;
          console.error('✗ ' + error.message);
          return 1;
        }
        console.log('импорт ' + file + ': строк ' + result.rows + ' · создано ' + result.imported + ' · пропущено ' + result.skipped + ' · неполных ' + result.invalid);
        return 0;
      }
      const out = typeof args.out === 'string' ? path.resolve(args.out) : REVIEWS_FILE;
      const text = renderReviews({ store, out, force: args.force === true });
      console.log('экспорт ' + out + ': строк ' + text.split(/\r?\n/).filter(Boolean).length);
      return 0;
    } finally {
      store.close();
    }
  }
  console.error(USAGE);
  return 2;
}
