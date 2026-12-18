/**
 * k5163: read-only аудит command_receipts - что receipt заявил, а в store этого нет.
 *
 * Receipt пишется в одной транзакции с мутацией (§6.4), поэтому его result_json - обещание:
 * событие/карточка/сущность с таким id существуют. Аудит сверяет обещания с таблицами и
 * ничего не правит: расхождение - строка отчёта, а не удаление.
 *
 * Какие ключи result_json понимаются (общий обход - refs.mjs; только явные, а не любое число):
 *   eventId/eventIds/event{id}/events[] -> events.id          MISSING_EVENT
 *   cardId/cardIds                      -> cards.id           MISSING_CARD
 *   entityId/entityIds                  -> ENTITY_ID_SOURCES  MISSING_ENTITY
 *   повтор receipt_key (таблица без PK)                        DUPLICATE_KEY
 *   result_json не разбирается                                 INVALID_JSON
 *
 * У entityIds нет типа сущности, поэтому id ищется во всех сущностных таблицах: «есть
 * где-то» - лучшее, что доказуемо без типа. Скаляр, массив и {id} понимаются одинаково.
 */
import { tableExists } from './db.mjs';
import { ENTITY_ID_SOURCES, resultRefs, source } from './refs.mjs';

/** Виды расхождений: контракт отчёта, на него смотрят CLI --json и тесты. */
export const RECEIPT_MISMATCH_KINDS = Object.freeze([
  'MISSING_EVENT',
  'MISSING_CARD',
  'MISSING_ENTITY',
  'DUPLICATE_KEY',
  'INVALID_JSON',
]);

/** Проверка «id есть в таблице»; отсутствующая таблица в частичной БД не подтверждает ничего. */
function idExists(db, { table, column }) {
  if (!tableExists(db, table)) return () => false;
  const stmt = db.prepare('SELECT 1 FROM ' + table + ' WHERE ' + column + ' = ? LIMIT 1');
  return (id) => Boolean(stmt.get(id));
}

/** Строки receipts свежими первыми; limit сужает окно проверки, порядок стабилен при равном created_at. */
function readReceipts(db, limit) {
  const sql = 'SELECT receipt_key, tool, result_json, created_at FROM command_receipts'
    + ' ORDER BY created_at DESC, receipt_key ASC';
  return limit === undefined ? db.prepare(sql).all() : db.prepare(sql + ' LIMIT ?').all(limit);
}

/** Существование по видам ссылок: prepared-запросы готовятся один раз на прогон. */
function createChecks(db) {
  return {
    event: idExists(db, source('events')),
    card: idExists(db, source('cards')),
    entities: ENTITY_ID_SOURCES.map((item) => idExists(db, item)),
  };
}

const mismatch = (key, command, kind, claimed, actual = null) => ({ key, command, kind, claimed, actual });

/**
 * Сверка заявлений одного receipt: по расхождению на отсутствующий id.
 * result_json разбирает общий хелпер; неразбираемый - строка отчёта INVALID_JSON, не исключение.
 */
function auditResult(row, resultJson, checks, mismatches) {
  let refs;
  try {
    refs = resultRefs(resultJson);
  } catch (error) {
    mismatches.push(mismatch(row.receipt_key, row.tool, 'INVALID_JSON', null, error.message));
    return;
  }
  for (const id of refs.events) if (!checks.event(id)) mismatches.push(mismatch(row.receipt_key, row.tool, 'MISSING_EVENT', id));
  for (const id of refs.cards) if (!checks.card(id)) mismatches.push(mismatch(row.receipt_key, row.tool, 'MISSING_CARD', id));
  for (const id of refs.entities) {
    if (!checks.entities.some((exists) => exists(id))) mismatches.push(mismatch(row.receipt_key, row.tool, 'MISSING_ENTITY', id));
  }
}

/** Число строк таблицы; отсутствующая таблица - 0 (в частичной БД её просто нет). */
function tableRows(db, table) {
  return tableExists(db, table) ? Number(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n) : 0;
}

/**
 * Предупреждения отчёта: пустой журнал при непустой доске - не «всё чисто», а «сверять нечего».
 * Это не расхождение (mismatches) и не ошибка: строка отчёта, которую видит человек.
 */
function receiptWarnings(db) {
  const cards = tableRows(db, 'cards');
  if (!cards) return [];
  if (!tableExists(db, 'command_receipts')) return ['таблицы command_receipts нет, а в store ' + cards + ' карточек'];
  const receipts = tableRows(db, 'command_receipts');
  if (receipts) return [];
  return ['receipts: 0 строк при ' + cards + ' карточках в store - журнал мутаций пуст, сверять нечего'];
}

/**
 * Аудит receipts: { checked, mismatches: [{ key, command, kind, claimed, actual }], warnings }.
 * checked - число проверенных строк (дубли считаются), limit - целое >= 1 или undefined (все).
 * warnings - журнал пуст при непустой доске: зелёного «всё сходится» без единой проверки не бывает.
 * Только SELECT: ни одна строка не меняется и не удаляется.
 */
export function auditReceipts(db, { limit } = {}) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('auditReceipts.db: соединение SQLite обязательно');
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    throw new RangeError('auditReceipts.limit: целое >= 1 или undefined');
  }
  if (!tableExists(db, 'command_receipts')) return { checked: 0, mismatches: [], warnings: receiptWarnings(db) };

  const rows = readReceipts(db, limit);
  const checks = createChecks(db);
  const mismatches = [];
  const seen = new Map();
  for (const row of rows) {
    const count = (seen.get(row.receipt_key) ?? 0) + 1;
    seen.set(row.receipt_key, count);
    if (count > 1) {
      mismatches.push(mismatch(row.receipt_key, row.tool, 'DUPLICATE_KEY', row.receipt_key, count));
      continue;
    }
    auditResult(row, row.result_json, checks, mismatches);
  }
  return { checked: rows.length, mismatches, warnings: receiptWarnings(db) };
}

const cellText = (value) => (value === null || value === undefined ? '-' : String(value));

/** Ровные колонки: ширина по самой длинной ячейке, хвостовые пробелы убираются. */
function tableText(rows) {
  const widths = rows[0].map((_, index) => Math.max(...rows.map((row) => row[index].length)));
  return rows.map((row) => row.map((cell, index) => (index === row.length - 1 ? cell : cell.padEnd(widths[index]))).join('  '));
}

/** Человекочитаемый отчёт CLI: предупреждения, таблица расхождений и итог «проверено N, расхождений M». */
export function receiptAuditText({ checked = 0, mismatches = [], warnings = [] } = {}) {
  const lines = warnings.map((warning) => '⚠ ' + warning);
  if (mismatches.length) {
    const header = ['вид', 'инструмент', 'заявлено', 'фактически', 'ключ receipt'];
    const rows = mismatches.map((m) => [m.kind, m.command, cellText(m.claimed), cellText(m.actual), m.key]);
    lines.push(...tableText([header, ...rows]));
  }
  lines.push('проверено ' + checked + ', расхождений ' + mismatches.length);
  return lines.join('\n');
}
