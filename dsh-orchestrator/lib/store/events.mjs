// Журнал событий оркестратора (k4636, k4678): started/stage/ready_for_accept/blocked/done
// и переходы колонок column_enter/column_leave.
import { nowIso, withTransaction } from './db.mjs';
import { ENFORCED_KINDS, EVENT_PAYLOADS } from './event-registry.mjs';

// Реестр O.2 живёт в event-registry.mjs (k5245); реэкспорт - для существующих потребителей.
export { EVENT_PAYLOADS } from './event-registry.mjs';

/** Акторы записи (§6.1, O.2): владелец, оркестратор, агент потока, система. */
export const EVENT_ACTORS = Object.freeze(['user', 'lead', 'agent', 'system']);

/** Проверки полей payload: имя проверки → [функция, что ожидается в ошибке]. */
const PAYLOAD_FIELD_CHECKS = Object.freeze({
  text: [(value) => typeof value === 'string' && value.trim().length > 0, 'непустая строка'],
  string: [(value) => typeof value === 'string', 'строка'],
  stringOrNull: [(value) => value === null || value === undefined || typeof value === 'string', 'строка или null'],
  textOrNull: [(value) => value === null || value === undefined || (typeof value === 'string' && value.trim().length > 0), 'непустая строка или null'],
  stringArray: [(value) => Array.isArray(value) && value.every((item) => typeof item === 'string'), 'массив строк'],
  nonEmptyStringArray: [(value) => Array.isArray(value) && value.length > 0
    && value.every((item) => typeof item === 'string' && item.trim().length > 0), 'непустой массив непустых строк'],
  positiveInteger: [(value) => Number.isInteger(value) && value > 0, 'целое число > 0'],
  positiveIntegerOrNull: [(value) => value === null || (Number.isInteger(value) && value > 0), 'целое число > 0 или null'],
  nonNegativeInteger: [(value) => Number.isInteger(value) && value >= 0, 'целое число ≥ 0'],
  integer: [(value) => Number.isInteger(value), 'целое число'],
  integerOrNull: [(value) => value === null || Number.isInteger(value), 'целое число или null'],
  number: [(value) => typeof value === 'number' && Number.isFinite(value), 'число'],
  numberOrNull: [(value) => value === null || (typeof value === 'number' && Number.isFinite(value)), 'число или null'],
  boolean: [(value) => typeof value === 'boolean', 'boolean'],
  booleanOrNull: [(value) => value === null || value === undefined || typeof value === 'boolean', 'boolean или null'],
  object: [(value) => value !== null && typeof value === 'object' && !Array.isArray(value), 'объект'],
  array: [(value) => Array.isArray(value), 'массив'],
  isoDateTime: [(value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)), 'ISO-дата'],
  any: [() => true, 'любое значение'],
});

/** Имена типов полей, которые понимает валидатор: тест полноты сверяет с реестром. */
export const PAYLOAD_FIELD_TYPES = Object.freeze(Object.keys(PAYLOAD_FIELD_CHECKS));

const toEvent = (row) => (row
  ? {
    id: Number(row.id),
    ts: row.ts,
    kind: row.kind,
    cardId: row.card_id,
    agent: row.agent,
    model: row.model,
    actor: row.actor,
    expId: row.exp_id,
    arm: row.arm,
    rulesVersion: row.rules_version,
    payload: row.payload_json === null ? null : JSON.parse(row.payload_json),
  }
  : null);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/**
 * Проверка payload по реестру O.2 (k5082, k5245). Ошибка - TypeError: событие не пишется,
 * а не сохраняется «как есть». Неизвестный вид - ошибка всегда: реестр полный, новый вид
 * добавляется только записью в event-registry.mjs.
 * Для видов из ENFORCED_KINDS проверяется весь контракт O.2 (card_id, payload-объект,
 * обязательные поля), для остальных - только типы присутствующих полей: существующие
 * писатели ещё не передают обязательные поля O.2 (список - tmp/report-k5245.md).
 */
export function validateEventPayload(kind, payload, { cardId = null } = {}) {
  const contract = EVENT_PAYLOADS[kind];
  if (!contract) throw new TypeError('events.' + kind + ': неизвестный вид события - нет в реестре O.2');
  const strict = ENFORCED_KINDS.includes(kind);
  if (strict && contract.cardRequired && (typeof cardId !== 'string' || !cardId.trim())) {
    throw new TypeError('events.' + kind + '.cardId: карточка обязательна для этого вида события');
  }
  if (payload === null || payload === undefined) {
    if (strict && Object.keys(contract.fields).length > 0) throw new TypeError('events.' + kind + '.payload: нужен объект');
    return;
  }
  if (typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('events.' + kind + '.payload: нужен объект');
  }
  if (strict) {
    for (const [field, spec] of Object.entries(contract.fields)) {
      if (spec.required && !(field in payload)) throw new TypeError('events.' + kind + '.payload.' + field + ': обязательное поле');
    }
  }
  for (const [field, value] of Object.entries(payload)) {
    const spec = contract.fields[field];
    // Поле вне схемы реестра: так пишут старые писатели - собрано в tmp/report-k5245.md.
    if (!spec) continue;
    const [check, expected] = PAYLOAD_FIELD_CHECKS[spec.type];
    if (!check(value)) throw new TypeError('events.' + kind + '.payload.' + field + ': нужно ' + expected);
  }
}

export function createEventsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM events WHERE id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO events (ts, kind, card_id, agent, model, actor, exp_id, arm, rules_version, payload_json) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );

  /**
   * Общая запись события: append и columnMove пишут в журнал одинаково.
   * actor/rules_version - обязательные атрибуты события (O.2): они в колонках, а не в payload.
   */
  const appendEvent = ({
    kind, ts = nowIso(), cardId = null, agent = null, model = null, actor = 'system',
    expId = null, arm = null, rulesVersion = '', payload = null,
  }) => {
    if (typeof kind !== 'string' || !kind.trim()) throw new TypeError('events.kind: непустая строка обязательна');
    if (!EVENT_ACTORS.includes(actor)) throw new TypeError('events.actor: одно из ' + EVENT_ACTORS.join('|') + ', получено «' + actor + '»');
    if (rulesVersion !== null && typeof rulesVersion !== 'string') throw new TypeError('events.rulesVersion: строка обязательна');
    if (arm !== null && arm !== 0 && arm !== 1) throw new RangeError('events.arm: 0, 1 или null');
    validateEventPayload(kind, payload, { cardId });
    // Колонка NOT NULL: отсутствие payload - это JSON-литерал null, а не SQL NULL.
    const payloadJson = payload === null || payload === undefined ? 'null' : JSON.stringify(payload);
    const result = insertStmt.run(ts, kind, cardId, agent, model, actor, expId, arm, rulesVersion ?? '', payloadJson);
    return toEvent(getStmt.get(result.lastInsertRowid));
  };

  /**
   * Общая выборка журнала: list и tail отличаются только контрактом ответа.
   * Свежие события первыми; фильтры - данные, а не режимы. since/until - по ts (ISO-8601);
   * actor/expId/arm - атрибуция A/B (§7.2, §15.5): по ним queries.mjs считает руки.
   * afterId (k4907) - курсор по id: WHERE id > afterId ORDER BY id ASC (первичный ключ),
   * limit тогда необязателен: без него отдаётся весь остаток журнала, until по-прежнему по ts.
   */
  const listEvents = ({ cardId, kind, since, until, actor, expId, arm, agent, model, afterId, beforeId, limit } = {}) => {
    const where = [];
    const values = [];
    if (cardId !== undefined) {
      where.push('card_id = ?');
      values.push(cardId);
    }
    if (kind !== undefined) {
      where.push('kind = ?');
      values.push(kind);
    }
    if (since !== undefined) {
      where.push('ts >= ?');
      values.push(since);
    }
    if (until !== undefined) {
      where.push('ts <= ?');
      values.push(until);
    }
    if (actor !== undefined) {
      where.push('actor = ?');
      values.push(actor);
    }
    if (expId !== undefined) {
      where.push('exp_id = ?');
      values.push(expId);
    }
    if (arm !== undefined) {
      if (arm !== 0 && arm !== 1) throw new RangeError('events.list.arm: 0 или 1');
      where.push('arm = ?');
      values.push(arm);
    }
    if (agent !== undefined) {
      where.push('agent = ?');
      values.push(agent);
    }
    if (model !== undefined) {
      where.push('model = ?');
      values.push(model);
    }
    if (afterId !== undefined) {
      if (!Number.isInteger(afterId) || afterId < 0) throw new RangeError('events.list.afterId: целый id события >= 0');
      where.push('id > ?');
      values.push(afterId);
    }
    if (beforeId !== undefined) {
      if (!Number.isInteger(beforeId) || beforeId < 1) throw new RangeError('events.list.beforeId: целый id события >= 1');
      where.push('id < ?');
      values.push(beforeId);
    }
    // Лента «свежие первыми» по умолчанию ограничена страницей; у курсора afterId
    // предел задаёт вызывающий, иначе добор идёт до конца журнала.
    const max = Number.isInteger(limit) && limit > 0 ? limit : (afterId === undefined ? 100 : null);
    // Курсорные страницы идут строго по id (журнал может писаться с явным ts не по порядку),
    // а лента без курсора - «свежие первыми» по времени.
    const order = afterId !== undefined ? ' ORDER BY id ASC' : beforeId !== undefined ? ' ORDER BY id DESC' : ' ORDER BY ts DESC, id DESC';
    const sql = 'SELECT * FROM events'
      + (where.length ? ' WHERE ' + where.join(' AND ') : '')
      + order
      + (max === null ? '' : ' LIMIT ?');
    return db.prepare(sql).all(...values, ...(max === null ? [] : [max])).map(toEvent);
  };

  return {
    /** payload - любой JSON-сериализуемый объект; хранится текстом, наружу отдаётся разобранным. */
    append: appendEvent,
    /**
     * Переход карточки между колонками - два события с общим временем:
     * column_leave (ушла из from) и column_enter (пришла в to), payload {from, to, reason}.
     * expId/arm/rulesVersion - атрибуция A/B (§15.5): обе записи перехода несут её одинаково.
     */
    columnMove({
      cardId, from, to, reason = null, agent = null, actor = 'system', rulesVersion = '',
      expId = null, arm = null, ts = nowIso(),
    }) {
      requireText(cardId, 'events.columnMove.cardId');
      requireText(from, 'events.columnMove.from');
      requireText(to, 'events.columnMove.to');
      if (reason !== null && typeof reason !== 'string') throw new TypeError('events.columnMove.reason: строка или null');
      const payload = { from, to, reason };
      return withTransaction(db, () => [
        appendEvent({ kind: 'column_leave', ts, cardId, agent, actor, rulesVersion, expId, arm, payload }),
        appendEvent({ kind: 'column_enter', ts, cardId, agent, actor, rulesVersion, expId, arm, payload }),
      ]);
    },
    /**
     * Удаление комментария (k5229): O.2 знает comment_deleted с payload {commentId, author?}.
     * Пока вид в реестре не заведён (старый store), пишется прежний card_updated с
     * changes.commentDeleted: читатели обоих видов понимают «удалён комментарий», а история
     * журнала не переписывается. registry - параметр ради проверки этого отката в тесте.
     */
    commentDeleted({
      cardId, commentId, author = null, agent = null, actor = 'system', rulesVersion = '', ts = nowIso(),
    }, registry = EVENT_PAYLOADS) {
      requireText(cardId, 'events.commentDeleted.cardId');
      requireText(commentId, 'events.commentDeleted.commentId');
      if (!registry.comment_deleted) {
        return appendEvent({
          ts, kind: 'card_updated', cardId, agent, actor, rulesVersion, payload: { changes: { commentDeleted: commentId } },
        });
      }
      return appendEvent({
        ts, kind: 'comment_deleted', cardId, agent, actor, rulesVersion, payload: author ? { commentId, author } : { commentId },
      });
    },
    get: (id) => toEvent(getStmt.get(id)),
    list: listEvents,
    /**
     * Страница журнала для log_tail панели. Три режима:
     * - since (по умолчанию): события с id > since по возрастанию - хвост вперёд для live;
     * - latest: последняя страница журнала (самые свежие события), по возрастанию id;
     * - before: страница старее before (id < before), по возрастанию id - листание вглубь.
     * limit - размер страницы, фильтры kind/actor/cardId - точное совпадение.
     * cursor - id последнего события страницы (для live since), oldest - id первого
     * события страницы (курсор «старее»), hasMore - есть ли ещё страницы в ту же сторону.
     * Пустая страница не откатывает курсор: cursor = since (или before).
     */
    tail({ since = 0, limit = 100, kind, actor, cardId, before, latest = false } = {}) {
      if (!Number.isInteger(since) || since < 0) throw new RangeError('events.tail.since: целый id события >= 0');
      if (!Number.isInteger(limit) || limit < 1) throw new RangeError('events.tail.limit: целое >= 1');
      if (before !== undefined && (!Number.isInteger(before) || before < 1)) throw new RangeError('events.tail.before: целый id события >= 1');
      if (latest && before !== undefined) throw new RangeError('events.tail: latest и before взаимоисключающие');
      if (latest) {
        const rows = listEvents({ limit: limit + 1, kind, actor, cardId });
        const hasMore = rows.length > limit;
        const events = rows.slice(0, limit).reverse();
        return { events, cursor: events.length ? events[events.length - 1].id : 0, oldest: events.length ? events[0].id : null, hasMore };
      }
      if (before !== undefined) {
        const rows = listEvents({ beforeId: before, limit: limit + 1, kind, actor, cardId });
        const hasMore = rows.length > limit;
        const events = rows.slice(0, limit).reverse();
        return { events, cursor: events.length ? events[events.length - 1].id : before, oldest: events.length ? events[0].id : before, hasMore };
      }
      const events = listEvents({ afterId: since, limit, kind, actor, cardId });
      return {
        events,
        cursor: events.length ? events[events.length - 1].id : since,
        oldest: events.length ? events[0].id : null,
        hasMore: events.length === limit,
      };
    },
  };
}
