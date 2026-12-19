/**
 * Уведомления оркестратора (k5812): чтение центра S8 и подтверждение прочтения.
 *
 * notification_ack - канонический инструмент K (владелец/оркестратор), notification_list -
 * чтение для центра, notification_ack_all - «прочитать все». ack идемпотентен: повтор
 * возвращает прежние ackedAt/ackedBy и тот же счётчик непрочитанных. Строки создают сервисы (тик/панель) через store.notifications.create;
 * инструмента создания нет - центр только читает и помечает прочитанным.
 */

/** Кто может помечать уведомления прочитанными (K: владелец/оркестратор). */
export const NOTIFICATION_ACK_ACTORS = Object.freeze(['user', 'lead']);

export const ERROR_CODES = Object.freeze({
  NOTIFICATION_NOT_FOUND: 'NOTIFICATION_NOT_FOUND',
  FORBIDDEN: 'FORBIDDEN',
});

export class NotificationToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'NotificationToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new NotificationToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireArgs = (args, name) => {
  if (!isPlainObject(args)) throw new TypeError(name + ': аргументы - объект');
  return args;
};

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/**
 * Инструменты уведомлений над одним store.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system'}} params
 *   store - результат openStore (нужен store.notifications); actor - кто вызывает (§16.1).
 */
export function createNotificationTools({ store, actor = 'lead' } = {}) {
  if (!store || typeof store.notifications?.list !== 'function'
    || typeof store.notifications?.ack !== 'function'
    || typeof store.notifications?.unackedCount !== 'function') {
    throw new TypeError('createNotificationTools.store: нужен открытый store с репозиторием notifications (openStore)');
  }

  const assertCanAck = () => {
    if (!NOTIFICATION_ACK_ACTORS.includes(actor)) {
      fail(ERROR_CODES.FORBIDDEN,
        'notification_ack: только владелец или оркестратор (' + NOTIFICATION_ACK_ACTORS.join('/') + '), получено ' + actor);
    }
  };

  /** notification_list: уведомления (новые первыми) и число непрочитанных; unackedOnly - только непрочитанные. */
  const notificationList = (args = {}) => {
    const { unackedOnly } = requireArgs(args, 'notification_list');
    if (unackedOnly !== undefined && typeof unackedOnly !== 'boolean') {
      throw new TypeError('notification_list.unackedOnly: boolean');
    }
    return {
      notifications: store.notifications.list({ unackedOnly: unackedOnly === true }),
      unackedCount: store.notifications.unackedCount(),
    };
  };

  /** notification_ack: пометить прочитанным; повтор идемпотентен, неизвестный id - отказ. */
  const notificationAck = (args = {}) => {
    const { id } = requireArgs(args, 'notification_ack');
    requireText(id, 'notification_ack.id');
    assertCanAck();
    const row = store.notifications.ack(id, actor);
    if (!row) fail(ERROR_CODES.NOTIFICATION_NOT_FOUND, 'уведомление «' + id + '» не найдено');
    return { id: row.id, ackedAt: row.ackedAt, ackedBy: row.ackedBy, unackedCount: store.notifications.unackedCount() };
  };

  /** notification_ack_all: отметить все непрочитанные; повтор идемпотентен (пустой acked, счётчик 0). */
  const notificationAckAll = (args = {}) => {
    requireArgs(args, 'notification_ack_all');
    assertCanAck();
    const acked = store.notifications.list({ unackedOnly: true }).map((row) => store.notifications.ack(row.id, actor).id);
    return { acked, unackedCount: store.notifications.unackedCount() };
  };

  return Object.freeze({ notificationList, notificationAck, notificationAckAll });
}
