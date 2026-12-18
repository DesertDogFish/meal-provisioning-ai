/**
 * k5163: read-only аудит command_receipts - что receipt заявил, а в store этого нет.
 *
 * Receipt пишется в одной транзакции с мутацией (§6.4), поэтому его result_json - обещание:
 * событие/карточка/сущность с таким id существуют. Аудит сверяет обещания с таблицами и
 * ничего не правит: расхождение - строка отчёта, а не удаление.
 *
 * Какие ключи result_json понимаются (только явные, а не любое число - правило prune.mjs):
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

/** Виды расхождений: контракт отчёта, на него смотрят CLI --json и тесты. */
export const RECEIPT_MISMATCH_KINDS = Object.freeze([
  'MISSING_EVENT',
  'MISSING_CARD',
  'MISSING_ENTITY',
  'DUPLICATE_KEY',
  'INVALID_JSON',
]);

const source = (table, column = 'id') => Object.freeze({ table, column });

/**
 * Сущностные таблицы для entityIds: у каждой одна id-колонка.
 * Составные ключи (card_comment_acks, soul_versions) и сам command_receipts сюда не входят:
 * у первых нет одного id, а receipt - не сущность, на которую ссылаются.
 */
export const ENTITY_ID_SOURCES = Object.freeze([
  source('columns'),
  source('releases'),
  source('cards'),
  source('card_comments'),
  source('attachments'),
  source('events'),
  source('agents', 'name'),
  source('measurements'),
  source('release_check_runs'),
  source('settings', 'key'),
  source('experiments'),
]);

/** Ключи ссылок в result_json: те же семейства, что защищает retention (prune.mjs). */
const EVENT_REF_KEY = /^event_?ids?$/i;
const CARD_REF_KEY = /^card_?ids?$/i;
const ENTITY_REF_KEY = /^entity_?ids?$/i;

/** id из значения: скаляр, массив или объект с полем id; набор сохраняет порядок первого вхождения. */
function addRef(value, ids) {
  const scalar = (typeof value === 'string' && value.trim()) || (typeof value === 'number' && Number.isFinite(value));
  if (scalar) {
    ids.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) addRef(item, ids);
    return;
  }
  if (value !== null && typeof value === 'object' && 'id' in value) addRef(value.id, ids);
}

/** id события: число, массив или объект с целым id - та же семантика, что в prune.mjs. */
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

/** Обход result_json по явным ключам: аудит и ретенция понимают receipt одинаково. */
function collectRefs(value, refs) {
  if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, refs);
    return;
  }
  if (value === null || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (EVENT_REF_KEY.test(key) || key === 'event' || key === 'events') addEventRef(child, refs.events);
    else if (CARD_REF_KEY.test(key)) addRef(child, refs.cards);
    else if (ENTITY_REF_KEY.test(key)) addRef(child, refs.entities);
    collectRefs(child, refs);
  }
}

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

/** Сверка заявлений одного receipt: по расхождению на отсутствующий id. */
function auditResult(row, result, checks, mismatches) {
  const refs = { events: new Set(), cards: new Set(), entities: new Set() };
  collectRefs(result, refs);
  for (const id of refs.events) if (!checks.event(id)) mismatches.push(mismatch(row.receipt_key, row.tool, 'MISSING_EVENT', id));
  for (const id of refs.cards) if (!checks.card(id)) mismatches.push(mismatch(row.receipt_key, row.tool, 'MISSING_CARD', id));
  for (const id of refs.entities) {
    if (!checks.entities.some((exists) => exists(id))) mismatches.push(mismatch(row.receipt_key, row.tool, 'MISSING_ENTITY', id));
  }
}

/**
 * Аудит receipts: { checked, mismatches: [{ key, command, kind, claimed, actual }] }.
 * checked - число проверенных строк (дубли считаются), limit - целое >= 1 или undefined (все).
 * Только SELECT: ни одна строка не меняется и не удаляется.
 */
export function auditReceipts(db, { limit } = {}) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('auditReceipts.db: соединение SQLite обязательно');
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
    throw new RangeError('auditReceipts.limit: целое >= 1 или undefined');
  }
  if (!tableExists(db, 'command_receipts')) return { checked: 0, mismatches: [] };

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
    let result;
    try {
      result = JSON.parse(row.result_json);
    } catch (error) {
      mismatches.push(mismatch(row.receipt_key, row.tool, 'INVALID_JSON', null, error.message));
      continue;
    }
    auditResult(row, result, checks, mismatches);
  }
  return { checked: rows.length, mismatches };
}

const cellText = (value) => (value === null || value === undefined ? '-' : String(value));

/** Ровные колонки: ширина по самой длинной ячейке, хвостовые пробелы убираются. */
function tableText(rows) {
  const widths = rows[0].map((_, index) => Math.max(...rows.map((row) => row[index].length)));
  return rows.map((row) => row.map((cell, index) => (index === row.length - 1 ? cell : cell.padEnd(widths[index]))).join('  '));
}

/** Человекочитаемый отчёт CLI: таблица расхождений и итог «проверено N, расхождений M». */
export function receiptAuditText({ checked = 0, mismatches = [] } = {}) {
  const lines = [];
  if (mismatches.length) {
    const header = ['вид', 'инструмент', 'заявлено', 'фактически', 'ключ receipt'];
    const rows = mismatches.map((m) => [m.kind, m.command, cellText(m.claimed), cellText(m.actual), m.key]);
    lines.push(...tableText([header, ...rows]));
  }
  lines.push('проверено ' + checked + ', расхождений ' + mismatches.length);
  return lines.join('\n');
}
