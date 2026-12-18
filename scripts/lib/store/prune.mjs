/**
 * k5140: retention журнала событий (§6.6) - prune по возрасту с двумя защитами:
 * история карточек (keepKinds) и события, на которые ссылаются receipts мутаций.
 *
 * Почему отдельно от prune() в backup.mjs: prune() - обслуживание по объёму с архивом
 * всех удалённых строк, а здесь политика хранения: удаляется только старое, защищённое
 * остаётся на месте. Соединение принимается готовым (его открывает backup/CLI): слой
 * store владеет SQL по своим таблицам, но не открывает второе соединение сам.
 */
import { tableExists } from './db.mjs';

/** История карточек (§6.6): эти события не удаляются по возрасту никогда. */
export const CARD_HISTORY_KINDS = Object.freeze(['card_created', 'iteration_closed', 'release_published']);

/** Пачка DELETE: короткая транзакция на пачку, а не один DELETE на весь журнал. */
export const DELETE_BATCH = 500;

/** Явные ключи ссылки на события в result_json receipt: eventId, eventIds, event{id}, events[]. */
const EVENT_REF_KEY = /^event_?ids?$/i;

/** Значение под ключом-ссылкой: число, массив или объект с id события. */
function addEventRef(value, ids) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    ids.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) addEventRef(item, ids);
    return;
  }
  if (value !== null && typeof value === 'object' && Number.isInteger(value.id) && value.id > 0) ids.add(value.id);
}

/**
 * Обход JSON результата: ссылки собираются только по явным ключам, а не по любому числу -
 * иначе id карточки или время в payload ошибочно защищали бы чужие события.
 */
function collectEventRefs(value, ids) {
  if (Array.isArray(value)) {
    for (const item of value) collectEventRefs(item, ids);
    return;
  }
  if (value === null || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (EVENT_REF_KEY.test(key) || key === 'event' || key === 'events') addEventRef(child, ids);
    collectEventRefs(child, ids);
  }
}

/**
 * id событий, на которые ссылаются receipts: разбирается result_json каждой строки.
 * Повреждённый result_json - исключение, а не тихий пропуск: молча удалить связанное
 * событие хуже, чем отказать в prune.
 */
export function receiptEventIds(db) {
  if (!tableExists(db, 'command_receipts')) return new Set();
  const ids = new Set();
  const rows = db.prepare('SELECT receipt_key, result_json FROM command_receipts').all();
  for (const row of rows) {
    let result;
    try {
      result = JSON.parse(row.result_json);
    } catch (error) {
      throw new TypeError('command_receipts.' + row.receipt_key + '.result_json: не JSON (' + error.message + ')', { cause: error });
    }
    collectEventRefs(result, ids);
  }
  return ids;
}

const placeholders = (list) => list.map(() => '?').join(', ');

/** Условие выборки кандидатов: старше отсечки, не из keepKinds и не связано с receipt. */
function candidateFilter(cutoff, keepKinds, receiptIds) {
  const clauses = ['ts < ?'];
  const params = [cutoff];
  if (keepKinds.length) {
    clauses.push('kind NOT IN (' + placeholders(keepKinds) + ')');
    params.push(...keepKinds);
  }
  if (receiptIds.length) {
    clauses.push('id NOT IN (' + placeholders(receiptIds) + ')');
    params.push(...receiptIds);
  }
  return { sql: clauses.join(' AND '), params };
}

function countWhere(db, sql, params) {
  return Number(db.prepare('SELECT COUNT(*) AS n FROM events WHERE ' + sql).get(...params).n);
}

/** Удаление пачками в одной транзакции: ошибка на середине откатывает все удалённые строки. */
function deleteCandidates(db, filter) {
  let removed = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    for (;;) {
      const ids = db.prepare(
        'SELECT id FROM events WHERE ' + filter.sql + ' ORDER BY ts ASC, id ASC LIMIT ' + DELETE_BATCH,
      ).all(...filter.params).map((row) => Number(row.id));
      if (!ids.length) break;
      removed += Number(db.prepare('DELETE FROM events WHERE id IN (' + placeholders(ids) + ')').run(...ids).changes);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return removed;
}

/**
 * Prune событий старше отсечки (beforeMs, миллисекунды эпохи). keepKinds и события,
 * связанные с receipts, остаются. dryRun по умолчанию: считает кандидатов и ничего не меняет
 * (§6.6: удаление только с --apply).
 *
 * Возвращает { dryRun, cutoff, keepKinds, candidates, removedRows, kept: { cardHistory, receipts } }.
 */
export function pruneEvents(db, { beforeMs, keepKinds = CARD_HISTORY_KINDS, dryRun = true } = {}) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('pruneEvents.db: соединение SQLite обязательно');
  const cutoffMs = Number(beforeMs);
  if (!Number.isFinite(cutoffMs)) throw new TypeError('pruneEvents.beforeMs: время отсечки в миллисекундах обязательно');
  if (!Array.isArray(keepKinds) || keepKinds.some((kind) => typeof kind !== 'string' || !kind.trim())) {
    throw new TypeError('pruneEvents.keepKinds: массив непустых строк');
  }
  if (typeof dryRun !== 'boolean') throw new TypeError('pruneEvents.dryRun: true или false');

  const cutoff = new Date(cutoffMs).toISOString();
  const kinds = [...new Set(keepKinds.map((kind) => kind.trim()))];
  const receiptIds = [...receiptEventIds(db)];
  const filter = candidateFilter(cutoff, kinds, receiptIds);
  const candidates = countWhere(db, filter.sql, filter.params);
  const keptByKind = kinds.length
    ? countWhere(db, 'ts < ? AND kind IN (' + placeholders(kinds) + ')', [cutoff, ...kinds])
    : 0;
  const receiptFilter = candidateFilter(cutoff, kinds, []);
  const receiptSql = receiptFilter.sql + (receiptIds.length ? ' AND id IN (' + placeholders(receiptIds) + ')' : ' AND 0');
  const keptByReceipt = receiptIds.length ? countWhere(db, receiptSql, [...receiptFilter.params, ...receiptIds]) : 0;

  const removedRows = dryRun || candidates === 0 ? 0 : deleteCandidates(db, filter);
  return { dryRun, cutoff, keepKinds: kinds, candidates, removedRows, kept: { cardHistory: keptByKind, receipts: keptByReceipt } };
}

/**
 * Строка отчёта для лога и панели: что удалено или что будет удалено.
 * days - окно хранения, по которому посчитана отсечка (для числа в тексте).
 */
export function retentionReport({ dryRun = true, candidates = 0, removedRows = 0, days = 0 } = {}) {
  const suffix = dryRun ? ' (сухой прогон, --apply для удаления)' : '';
  const head = dryRun ? 'к удалению ' + candidates : 'удалено ' + removedRows;
  return head + ' событий старше ' + days + ' дней' + suffix;
}
