/**
 * k5172: ссылки на сущности в result_json receipt - один источник правды для ретенции
 * (prune.mjs) и аудита receipts (receipt-audit.mjs).
 *
 * Почему только явные ключи: любое число в payload (id карточки, время, счётчик) иначе
 * защищало бы чужие события от prune и давало ложные MISSING_* в аудите.
 *   eventId/eventIds/event_id/event_ids/event{id}/events[] -> events.id
 *   cardId/cardIds/card_id/card_ids                       -> cards.id
 *   entityId/entityIds/entity_id/entity_ids               -> ENTITY_ID_SOURCES
 *
 * Форма значения понимается одинаково: скаляр, массив (рекурсивно) и объект с полем id.
 */

/** Сущностная таблица и её id-колонка: по ней аудит ищет entity id без типа сущности. */
export const source = (table, column = 'id') => Object.freeze({ table, column });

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

/** Явные ключи ссылок: eventId/eventIds/event_id/event_ids, cardId/cardIds/card_id/card_ids, entityId/entityIds/entity_id/entity_ids. */
const EVENT_REF_KEY = /^event_?ids?$/i;
const CARD_REF_KEY = /^card_?ids?$/i;
const ENTITY_REF_KEY = /^entity_?ids?$/i;

/** id события: положительное целое, массив или объект с целым id; остальное - не ссылка. */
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

/** id карточки/сущности: непустая строка, конечное число, массив или объект с полем id. */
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

/** Обход JSON: ссылки собираются только по явным ключам, вложенность - рекурсией. */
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

/** result_json: строка разбирается, готовое значение (объект, массив, null) обходится как есть. */
const parseResult = (resultJson) => (typeof resultJson === 'string' ? JSON.parse(resultJson) : resultJson);

/**
 * Все ссылки одного result_json: { events, cards, entities } в порядке первого вхождения.
 * Один разбор и один обход на receipt - аудит получает три вида ссылок из одной строки.
 * Значения id не приводятся: строка остаётся строкой, число - числом, как записано в JSON.
 * Некорректный JSON - SyntaxError: вызывающий решает, отказ это (prune) или строка отчёта (аудит).
 * @param {string|unknown} resultJson
 * @returns {{ events: number[], cards: string[], entities: string[] }}
 */
export function resultRefs(resultJson) {
  const refs = { events: new Set(), cards: new Set(), entities: new Set() };
  collectRefs(parseResult(resultJson), refs);
  return { events: [...refs.events], cards: [...refs.cards], entities: [...refs.entities] };
}

/**
 * id событий, на которые ссылается result_json.
 * @param {string|unknown} resultJson
 * @returns {number[]}
 */
export function eventRefs(resultJson) {
  return resultRefs(resultJson).events;
}

/**
 * id карточек из result_json.
 * @param {string|unknown} resultJson
 * @returns {string[]}
 */
export function cardRefs(resultJson) {
  return resultRefs(resultJson).cards;
}

/**
 * id сущностей из result_json (тип сущности в receipt не записан: искать по ENTITY_ID_SOURCES).
 * @param {string|unknown} resultJson
 * @returns {string[]}
 */
export function entityRefs(resultJson) {
  return resultRefs(resultJson).entities;
}
