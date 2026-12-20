/**
 * k6004: явный ручной override ожидания prev - событие manual_override {from,to,what} (O.2).
 *
 * Права: только владелец и оркестратор (как decision на auto-этапе). Spawn учитывает
 * override только после последнего входа карточки в колонку; запись идёт в той же
 * транзакции, что ручной перенос или переход флоу.
 */

/** Акторы ручного override ожидания prev: владелец и оркестратор. */
export const MANUAL_OVERRIDE_ACTORS = Object.freeze(['user', 'lead']);

/** Значение what для override ожидания prev - совпадает с причиной простоя spawn prev_wait. */
export const PREV_WAIT_OVERRIDE = 'prev_wait';

/** Право актора на ручной override ожидания prev. */
export const canOverridePrev = (actor) => MANUAL_OVERRIDE_ACTORS.includes(actor);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/**
 * Записать manual_override {from,to,what} в журнал карточки.
 * Вызывающий уже проверил право актора и открыл транзакцию действия; здесь - только запись.
 *
 * @param {{store: object, cardId: string, from: string, to: string, actor: string,
 *   agent?: string|null, rulesVersion?: string, ts?: string, what?: string}} params
 * @returns {object} записанное событие
 */
export function appendManualOverride({
  store, cardId, from, to, actor, agent = null, rulesVersion = '', ts, what = PREV_WAIT_OVERRIDE,
}) {
  if (!canOverridePrev(actor)) {
    throw new TypeError('manual_override.actor: только ' + MANUAL_OVERRIDE_ACTORS.join('|') + ', получено «' + actor + '»');
  }
  requireText(cardId, 'manual_override.cardId');
  requireText(from, 'manual_override.from');
  requireText(to, 'manual_override.to');
  requireText(what, 'manual_override.what');
  return store.events.append({
    kind: 'manual_override',
    cardId,
    actor,
    agent,
    rulesVersion,
    ...(ts ? { ts } : {}),
    payload: { from, to, what },
  });
}

/**
 * Действует ли manual_override ожидания prev после последнего column_enter карточки.
 * Чужие акторы и override другого правила (иной what) не считаются.
 *
 * @param {object} store открытый store
 * @param {string} cardId карточка
 * @param {{afterEventId?: number}} [options] id последнего column_enter (0 - входа ещё не было)
 * @returns {boolean}
 */
export function hasPrevOverride(store, cardId, { afterEventId = 0 } = {}) {
  requireText(cardId, 'hasPrevOverride.cardId');
  if (!Number.isInteger(afterEventId) || afterEventId < 0) {
    throw new RangeError('hasPrevOverride.afterEventId: целое >= 0');
  }
  return MANUAL_OVERRIDE_ACTORS.some((actor) => store.events
    .list({ cardId, kind: 'manual_override', actor, afterId: afterEventId })
    .some((event) => event.payload?.what === PREV_WAIT_OVERRIDE));
}
