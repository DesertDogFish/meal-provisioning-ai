// Журнал событий оркестратора (k4636, k4678): started/stage/ready_for_accept/blocked/done
// и переходы колонок column_enter/column_leave.
import { nowIso, withTransaction } from './db.mjs';

/** Акторы записи (§6.1, O.2): владелец, оркестратор, агент потока, система. */
export const EVENT_ACTORS = Object.freeze(['user', 'lead', 'agent', 'system']);

/**
 * Payload-контракты O.2, перенесённые в код (k5082). cardId - не поле payload, а атрибут
 * события в колонке events.card_id: так его пишет tools/attachments.mjs и так он записан
 * в O.2 (tasks/orchestrator-plugin-epic.md, Приложение O.2).
 * Вид без записи в реестре не валидируется: реестр пополняется по карточкам, а полный
 * O.2-валидатор иначе отклонил бы уже живущие события.
 */
export const EVENT_PAYLOADS = Object.freeze({
  attachment_added: Object.freeze({
    cardRequired: true,
    fields: Object.freeze({
      attachmentId: 'text',
      name: 'text',
      mime: 'text',
      size: 'positiveInteger',
    }),
  }),
  comment_deleted: Object.freeze({
    cardRequired: true,
    fields: Object.freeze({
      commentId: 'text',
    }),
  }),
});

/** Проверки полей payload: имя проверки → [функция, что ожидается в ошибке]. */
const PAYLOAD_FIELD_CHECKS = Object.freeze({
  text: [(value) => typeof value === 'string' && value.trim().length > 0, 'непустая строка'],
  positiveInteger: [(value) => Number.isInteger(value) && value > 0, 'целое число > 0'],
});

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
 * Проверка payload по контракту O.2, если вид есть в реестре (k5082). Ошибка - TypeError:
 * событие не пишется, а не сохраняется «как есть» (O.2: kind из реестра без обязательных
 * полей отклоняется). Незарегистрированные виды пропускаются без проверки.
 */
export function validateEventPayload(kind, payload, { cardId = null } = {}) {
  const contract = EVENT_PAYLOADS[kind];
  if (!contract) return;
  if (contract.cardRequired && (typeof cardId !== 'string' || !cardId.trim())) {
    throw new TypeError('events.' + kind + '.cardId: карточка обязательна для этого вида события');
  }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('events.' + kind + '.payload: нужен объект');
  }
  for (const [field, checkName] of Object.entries(contract.fields)) {
    const [check, expected] = PAYLOAD_FIELD_CHECKS[checkName];
    if (!(field in payload)) throw new TypeError('events.' + kind + '.payload.' + field + ': обязательное поле');
    if (!check(payload[field])) throw new TypeError('events.' + kind + '.payload.' + field + ': нужно ' + expected);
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
  const listEvents = ({ cardId, kind, since, until, actor, expId, arm, agent, model, afterId, limit } = {}) => {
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
    // Лента «свежие первыми» по умолчанию ограничена страницей; у курсора afterId
    // предел задаёт вызывающий, иначе добор идёт до конца журнала.
    const max = Number.isInteger(limit) && limit > 0 ? limit : (afterId === undefined ? 100 : null);
    const sql = 'SELECT * FROM events'
      + (where.length ? ' WHERE ' + where.join(' AND ') : '')
      + (afterId === undefined ? ' ORDER BY ts DESC, id DESC' : ' ORDER BY id ASC')
      + (max === null ? '' : ' LIMIT ?');
    return db.prepare(sql).all(...values, ...(max === null ? [] : [max])).map(toEvent);
  };

  return {
    /** payload - любой JSON-сериализуемый объект; хранится текстом, наружу отдаётся разобранным. */
    append: appendEvent,
    /**
     * Переход карточки между колонками - два события с общим временем:
     * column_leave (ушла из from) и column_enter (пришла в to), payload {from, to, reason}.
     */
    columnMove({ cardId, from, to, reason = null, agent = null, actor = 'system', rulesVersion = '', ts = nowIso() }) {
      requireText(cardId, 'events.columnMove.cardId');
      requireText(from, 'events.columnMove.from');
      requireText(to, 'events.columnMove.to');
      if (reason !== null && typeof reason !== 'string') throw new TypeError('events.columnMove.reason: строка или null');
      const payload = { from, to, reason };
      return withTransaction(db, () => [
        appendEvent({ kind: 'column_leave', ts, cardId, agent, actor, rulesVersion, payload }),
        appendEvent({ kind: 'column_enter', ts, cardId, agent, actor, rulesVersion, payload }),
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
     * Хвост журнала по курсору (log_tail панели): события с id > since по возрастанию id.
     * since - id последнего применённого события (0 - с начала журнала), limit - размер
     * страницы (в отличие от list всегда ограничен), фильтры kind/actor/cardId - точное
     * совпадение. cursor - id последнего события страницы, при пустой странице - since:
     * позиция клиента не откатывается назад.
     */
    tail({ since = 0, limit = 100, kind, actor, cardId } = {}) {
      if (!Number.isInteger(since) || since < 0) throw new RangeError('events.tail.since: целый id события >= 0');
      if (!Number.isInteger(limit) || limit < 1) throw new RangeError('events.tail.limit: целое >= 1');
      const events = listEvents({ afterId: since, limit, kind, actor, cardId });
      return { events, cursor: events.length ? events[events.length - 1].id : since };
    },
  };
}
