/**
 * k5887: вердикты ревью - журнал store, tasks/reviews.jsonl - рендер/экспорт.
 *
 * Рантайм (guard, метрики, панель) читает store.reviews по событию review_verdict;
 * файл читают только человек и штатный импорт хвоста. Импорт идемпотентен по
 * card+commit+verdict, экспорт односторонний: store -> файл. Обратно - только import.
 *
 *   dsh-orchestrator reviews import [--file tasks/reviews.jsonl] [--store <db>]
 *   dsh-orchestrator reviews render [--out tasks/reviews.jsonl] [--store <db>]
 *   dsh-orchestrator reviews list [--card k...] [--json] [--store <db>]
 *   dsh-orchestrator reviews fix --card <id> --event <id> (--commit <sha> | --remove) [--store <db>]
 *
 * fix (k6009) - штатная правка/удаление ошибочного вердикта: строка меняется в store,
 * событие аудита review_row_changed пишется той же транзакцией. Коммит проверяется
 * в git до записи: вердикт не должен закрепить несуществующий sha.
 *
 * store по умолчанию - .dsh/orchestrator.db главного checkout: из worktree не
 * появляется вторая база (то же правило, что у доски и метрик).
 */
import { spawnSync } from 'node:child_process';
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
export function readReviews({ root, file, eventIds = false } = {}) {
  const dbFile = reviewsStoreFile({ root, file });
  if (!fs.existsSync(dbFile)) return [];
  const store = openStore({ file: dbFile });
  try {
    return store.reviews.list({ eventIds });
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

/**
 * Коммит есть в репозитории: git cat-file -e <sha>^{commit} в каталоге.
 * Формат sha проверяется до git (опция вместо объекта невозможна), отсутствие git
 * или ошибка - false: «не проверил» = «не подтвердил».
 */
export function gitCommitExists(commit, { cwd = process.cwd() } = {}) {
  const sha = typeof commit === 'string' ? commit.trim() : '';
  if (!/^[0-9a-f]{4,40}$/i.test(sha)) return false;
  const result = spawnSync('git', ['cat-file', '-e', sha + '^{commit}'], { cwd, stdio: 'ignore' });
  return result.status === 0;
}

/**
 * k6009: штатная правка/удаление ошибочного вердикта ревью по id события.
 *
 * Проверки до записи: событие есть и это review_verdict, оно принадлежит названной
 * карточке, а новый commitRef существует в git. Саму правку и аудит делает
 * store.reviews (одна транзакция): здесь - правила адресации, а не SQL.
 *
 * @param {{store: object, eventId: number|string, card: string,
 *   commitRef?: string|null, remove?: boolean, actor?: string,
 *   commitExists?: (commit: string) => boolean}} params
 * @returns {{ok: boolean, action: 'update'|'remove'|'unchanged', reviewEventId: number,
 *   before: object|null, after: object|null, auditEventId: number|null}}
 */
export function fixReviewRow({
  store, eventId, card, commitRef = null, remove = false, actor = 'lead',
  commitExists = (commit) => gitCommitExists(commit),
} = {}) {
  if (!store?.reviews?.correct || !store?.reviews?.remove || typeof store?.events?.get !== 'function') {
    throw new TypeError('fixReviewRow.store: нужен открытый store с журналом ревью');
  }
  const cardId = typeof card === 'string' ? card.trim() : '';
  if (!cardId) throw new Error('reviews fix: card (--card) обязателен');
  const id = Number(eventId);
  if (!Number.isInteger(id) || id <= 0) throw new Error('reviews fix: eventId (--event) - целый id события > 0');
  const commit = typeof commitRef === 'string' ? commitRef.trim() : '';
  if (remove && commit) throw new Error('reviews fix: commitRef и remove вместе не принимаются');
  if (!remove && !commit) throw new Error('reviews fix: нужен commitRef (--commit <sha>) или remove (--remove)');
  const event = store.events.get(id);
  if (!event) throw new Error('reviews fix: события #' + id + ' нет в store');
  if (event.kind !== 'review_verdict') {
    throw new Error('reviews fix: событие #' + id + ' - не вердикт ревью (kind=' + event.kind + ')');
  }
  const owner = event.cardId ?? event.payload?.card ?? null;
  if (owner !== cardId) {
    throw new Error('reviews fix: событие #' + id + ' принадлежит карточке ' + (owner ?? 'без карточки') + ', а не ' + cardId);
  }
  if (!remove && !commitExists(commit)) {
    throw new Error('reviews fix: коммита ' + commit + ' нет в репозитории - сначала закоммить срез, потом правь вердикт');
  }
  return remove
    ? store.reviews.remove(id, { actor })
    : store.reviews.correct(id, { commitRef: commit, actor });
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

const USAGE = 'использование: reviews import [--file <журнал>] [--store <db>] | reviews render [--out <файл>] [--store <db>] | reviews list [--card <id>] [--json] [--store <db>] | reviews fix --card <id> --event <id> (--commit <sha> | --remove) [--store <db>]';

/** reviews fix: правка/удаление вердикта по id события с проверкой коммита в git. */
function fixMain(args = {}) {
  const dbFile = reviewsStoreFile({ file: typeof args.store === 'string' ? args.store : '' });
  if (!fs.existsSync(dbFile)) {
    console.error('store не найден: ' + dbFile + ' (сначала reviews import)');
    return 2;
  }
  const store = openStore({ file: dbFile });
  try {
    const result = fixReviewRow({
      store,
      eventId: args.event,
      card: typeof args.card === 'string' ? args.card : '',
      commitRef: typeof args.commit === 'string' ? args.commit : null,
      remove: args.remove === true,
      commitExists: (commit) => gitCommitExists(commit, { cwd: process.cwd() }),
      actor: 'user',
    });
    if (result.action === 'unchanged') {
      console.log('без изменений: событие #' + result.reviewEventId + ' - значение уже такое или события уже нет');
    } else {
      console.log((result.action === 'remove' ? 'удалён вердикт' : 'исправлен вердикт') + ': событие #'
        + result.reviewEventId + ' · аудит #' + result.auditEventId);
    }
    return 0;
  } catch (error) {
    console.error('reviews fix: ' + error.message);
    return 1;
  } finally {
    store.close();
  }
}

/** CLI журнала вердиктов: импорт хвоста, явный экспорт, чтение и правка строки. */
export function main(argv = process.argv.slice(2)) {
  const [command, ...rest] = argv;
  const args = parseArgs(rest);
  const dbFile = reviewsStoreFile({ file: typeof args.store === 'string' ? args.store : '' });
  if (command === 'fix') return fixMain(args);
  if (command === 'list') {
    const rows = readReviews({ file: dbFile, eventIds: true });
    const shown = typeof args.card === 'string' ? rows.filter((row) => row.card === args.card) : rows;
    if (args.json) {
      // --json - машинный формат: итоговая строка с числом уходит в stderr, stdout остаётся JSON.
      console.log(JSON.stringify(shown, null, 2));
      console.error('вердиктов: ' + shown.length);
    } else {
      for (const row of shown) console.log(['#' + row.eventId, row.at, row.card, row.verdict, row.reviewer, row.commit, row.notes].filter(Boolean).join(' · '));
      console.log('вердиктов: ' + shown.length);
    }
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
