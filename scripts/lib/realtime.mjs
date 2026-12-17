/**
 * Realtime-канал событий store (k4875): чистый JS-объект без транспорта.
 *
 * Контракт курсора тот же, что у клиента панели (UI-DATA-MODEL §8,
 * provisions/orchestrator-panel-app/src/api/realtime.ts): since - id последнего
 * применённого события, дедупликация по id, при разрыве связи клиент
 * переподключается с тем же курсором и добирает пропущенное, порядок - по id.
 *
 *   const channel = createChannel({ store });
 *   const wrapped = withChannel(store, channel);   // мутации store публикуют события
 *   const off = channel.subscribe({ since: 42, kinds: ['column_enter'], cardId: 'k4875' }, onEvent);
 *   off();                                        // отписка
 *
 * Транспорт (WebSocket mux / polling) сюда не входит: канал - обычный объект,
 * его подключает сторона плагина (§L.3).
 *
 * Добор читает журнал через store.events.list: страницы идут от новых к старым
 * (until по ts), потому что у list нет курсора по id. Предположение - ts растёт
 * вместе с id; граница страницы читается повторно и отсекается дедупом по id.
 */

const DEFAULT_BUFFER_SIZE = 100;
const BACKFILL_PAGE = 200;

/** Thenable, а не только Promise: onEvent вправе вернуть await-подобный объект. */
const isThenable = (value) => value !== null
  && (typeof value === 'object' || typeof value === 'function')
  && typeof value.then === 'function';

const requireStore = (store, name) => {
  if (!store || !store.events || typeof store.events.list !== 'function') {
    throw new TypeError(name + ': нужен store с events.list');
  }
  return store;
};

const requireEvent = (event) => {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    throw new TypeError('channel.publish: событие - объект');
  }
  if (!Number.isInteger(event.id) || event.id < 0) {
    throw new TypeError('channel.publish: id события - целое число >= 0');
  }
  if (typeof event.kind !== 'string' || !event.kind.trim()) {
    throw new TypeError('channel.publish: kind - непустая строка');
  }
  return event;
};

/** Фильтры подписки: kinds - массив строк (пустой массив не пропускает ничего), cardId - точное совпадение. */
const normalizeFilters = ({ kinds = null, cardId = null } = {}) => {
  if (kinds !== null && kinds !== undefined
    && (!Array.isArray(kinds) || kinds.some((kind) => typeof kind !== 'string'))) {
    throw new TypeError('channel.subscribe.kinds: массив строк или null');
  }
  if (cardId !== null && cardId !== undefined && typeof cardId !== 'string') {
    throw new TypeError('channel.subscribe.cardId: строка или null');
  }
  return {
    kinds: kinds === null || kinds === undefined ? null : new Set(kinds),
    cardId: cardId ?? null,
  };
};

const matches = (filter, event) => (filter.kinds === null || filter.kinds.has(event.kind))
  && (filter.cardId === null || event.cardId === filter.cardId);

/**
 * События журнала с id > since, по возрастанию id.
 * Один проход list за страницей: от новой к старой по until, пока не упрёмся
 * в курсор или в начало журнала. Дубль границы страницы отсекается Map по id.
 */
export function eventsAfter(store, since, { pageSize = BACKFILL_PAGE } = {}) {
  requireStore(store, 'eventsAfter');
  if (!Number.isInteger(since) || since < 0) throw new TypeError('eventsAfter.since: целый id события >= 0');
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new TypeError('eventsAfter.pageSize: целое >= 1');
  const found = new Map();
  let until;
  for (;;) {
    const page = store.events.list({ ...(until === undefined ? {} : { until }), limit: pageSize });
    if (!page.length) break;
    for (const event of page) if (event.id > since) found.set(event.id, event);
    const oldest = page[page.length - 1];
    if (oldest.id <= since) break;
    if (page.length < pageSize) break;
    // until включительный: граница повторится, но если самый старый ts не сдвинулся,
    // значит на один ts приходится больше страницы событий - дальше не продвинуться.
    if (until !== undefined && oldest.ts >= until) break;
    until = oldest.ts;
  }
  return [...found.values()].sort((a, b) => a.id - b.id);
}

/**
 * Канал событий store: subscribe (с добором по курсору, фильтрами, кольцевым
 * буфером на медленных подписчиков) и publish.
 *
 * onEvent может вернуть thenable: пока он не разрешится, следующие события этого
 * подписчика ждут в очереди; очередь ограничена bufferSize - при переполнении
 * выбрасывается самое старое, поэтому медленный подписчик получает последние N
 * и не задерживает ни публикацию, ни других подписчиков.
 */
export function createChannel({ store, bufferSize = DEFAULT_BUFFER_SIZE } = {}) {
  requireStore(store, 'createChannel');
  if (!Number.isInteger(bufferSize) || bufferSize < 1) {
    throw new TypeError('createChannel.bufferSize: целое >= 1');
  }
  const subscribers = new Set();

  const reportError = (subscriber, error) => {
    if (!subscriber.onError) return;
    try {
      subscriber.onError(error);
    } catch {
      // Ошибка обработчика ошибок не должна останавливать доставку остальным.
    }
  };

  const drain = (subscriber) => {
    if (subscriber.draining) return;
    subscriber.draining = true;
    try {
      while (subscriber.active && !subscriber.inflight && subscriber.queue.length) {
        const event = subscriber.queue.shift();
        let result;
        try {
          result = subscriber.onEvent(event);
        } catch (error) {
          reportError(subscriber, error);
          continue;
        }
        if (!isThenable(result)) continue;
        subscriber.inflight = true;
        result.then(
          () => {
            subscriber.inflight = false;
            drain(subscriber);
          },
          (error) => {
            subscriber.inflight = false;
            reportError(subscriber, error);
            drain(subscriber);
          },
        );
        // Асинхронный thenable: доставка продолжится по резолву. Синхронный уже снял inflight.
        if (subscriber.inflight) return;
      }
    } finally {
      subscriber.draining = false;
    }
  };

  const offer = (subscriber, event) => {
    if (!subscriber.active || !matches(subscriber.filter, event)) return;
    // Дедуп по курсору: событие не старше последнего принятого не доставляется дважды.
    if (subscriber.cursor !== null && event.id <= subscriber.cursor) return;
    subscriber.cursor = event.id;
    subscriber.queue.push(event);
    if (subscriber.queue.length > bufferSize) subscriber.queue.shift();
    drain(subscriber);
  };

  return {
    publish(event) {
      const normalized = requireEvent(event);
      for (const subscriber of [...subscribers]) offer(subscriber, normalized);
    },
    /**
     * since: id последнего события у клиента (null - только live, без добора).
     * onError - необязательный обработчик ошибок onEvent; без него ошибка
     * подписчика не останавливает канал. Возвращает отписку (повторный вызов безопасен).
     */
    subscribe(options, onEvent) {
      const { since = null, onError = null } = options ?? {};
      if (typeof onEvent !== 'function') throw new TypeError('channel.subscribe: onEvent - функция');
      if (since !== null && (!Number.isInteger(since) || since < 0)) {
        throw new TypeError('channel.subscribe.since: целый id события >= 0 или null');
      }
      if (onError !== null && typeof onError !== 'function') {
        throw new TypeError('channel.subscribe.onError: функция или null');
      }
      const filter = normalizeFilters(options ?? {});
      const subscriber = {
        active: true, cursor: since, queue: [], inflight: false, draining: false, filter, onEvent, onError,
      };
      // Добор до регистрации: store синхронный, live-событие не вклинится между запросом и подпиской.
      if (since !== null) for (const event of eventsAfter(store, since)) offer(subscriber, event);
      subscribers.add(subscriber);
      return () => {
        if (!subscriber.active) return;
        subscriber.active = false;
        subscriber.queue.length = 0;
        subscribers.delete(subscriber);
      };
    },
  };
}

/**
 * Обёртка store: события, записанные events.append/columnMove, публикуются в канал.
 * Контракты репозиториев не меняются - аргументы и результаты те же, обёрнутые
 * методы вызывают исходные. Внутри store.transaction публикация откладывается до
 * коммита: откат не оставляет подписчикам событий, которых нет в журнале.
 */
export function withChannel(store, channel) {
  if (!store || typeof store.events?.append !== 'function' || typeof store.events?.columnMove !== 'function') {
    throw new TypeError('withChannel.store: нужен store с events.append и events.columnMove');
  }
  if (!channel || typeof channel.publish !== 'function') {
    throw new TypeError('withChannel.channel: нужен канал с publish');
  }
  let depth = 0;
  let pending = [];
  const emit = (event) => {
    if (depth > 0) {
      pending.push(event);
      return;
    }
    channel.publish(event);
  };
  const flush = () => {
    const events = pending;
    pending = [];
    for (const event of events) channel.publish(event);
  };
  const wrapped = {
    ...store,
    events: {
      ...store.events,
      append(input) {
        const event = store.events.append(input);
        if (event) emit(event);
        return event;
      },
      columnMove(input) {
        const written = store.events.columnMove(input);
        for (const event of written ?? []) emit(event);
        return written;
      },
    },
  };
  if (typeof store.transaction === 'function') {
    wrapped.transaction = (fn) => {
      if (typeof fn !== 'function') throw new TypeError('withChannel.transaction: нужна функция');
      depth += 1;
      let result;
      try {
        result = store.transaction(fn);
      } catch (error) {
        depth -= 1;
        if (depth === 0) pending = [];
        throw error;
      }
      depth -= 1;
      if (depth === 0) flush();
      return result;
    };
  }
  return wrapped;
}
