// k6002: события исхода автозакрытия итераций - один формат у worker и supervisor.
//
// Журнал O.2 не получает новых видов: красный guard - guard_hit (правило auto_iteration),
// сбой/таймаут - tick_error по шагу auto_close_iterations. Текст ограничен: стек или
// вывод guard на сотни строк не должен раздувать ни событие, ни last_error очереди.
export const MAX_ERROR_CHARS = 4000;

/** Длинный текст ошибки/причин - в журнал и очередь с потолком. */
export const bounded = (value, max = MAX_ERROR_CHARS) => String(value ?? '').slice(0, max);

const isoOf = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
};

/** Запись события: сбой журнала не отменяет решение очереди (она уже записана). */
export function emitAutoIterationEvent(store, { kind, cardId = null, payload = {}, now = new Date() }) {
  try {
    const exists = cardId && store?.cards?.get?.(cardId);
    return store.events.append({
      kind, ts: isoOf(now), cardId: exists ? cardId : null, actor: 'system', rulesVersion: '', payload,
    });
  } catch {
    return null;
  }
}

/** Красный guard: одно событие с причинами (повтор невозможен без ручного requeue). */
export function emitAutoIterationGuardRed(store, { cardId, problems = [], message = '', now = new Date() }) {
  return emitAutoIterationEvent(store, {
    kind: 'guard_hit', cardId, now,
    payload: {
      rule: 'auto_iteration',
      reason: 'guard-red',
      problems: (Array.isArray(problems) ? problems : []).map((problem) => ({
        rule: problem?.rule ?? null,
        section: problem?.section ?? null,
        text: problem?.text ?? problem?.message ?? '',
        fix: problem?.fix ?? null,
      })),
      detail: bounded(message),
    },
  });
}

/** Сбой/таймаут воркера: tick_error по шагу автозакрытия, без спама (одно на исход). */
export function emitAutoIterationFailure(store, { cardId = null, message = '', blocked = false, now = new Date() }) {
  return emitAutoIterationEvent(store, {
    kind: 'tick_error', cardId, now,
    payload: { step: 'auto_close_iterations', message: bounded((blocked ? 'blocked: ' : '') + message) },
  });
}