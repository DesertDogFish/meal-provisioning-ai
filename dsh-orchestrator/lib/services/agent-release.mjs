// k6008: остановка агента освобождает поток - замер закрывается, карточка снимается
// с running, остановленный агент выводится из пула. Отдельный сервис от назначения
// (services/spawn.mjs): это обратная операция жизненного цикла слота, а не выбор этапа.
import { closedColumnIds, isClosedCard } from '../card-closure.mjs';

/** Время в ISO-8601: Date или разбираемая строка; мусор - ошибка, а не тихий now(). */
const iso = (at) => {
  const date = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(date.getTime())) throw new TypeError('releaseStoppedAgent.at: дата или ISO-8601');
  return date.toISOString();
};

/**
 * k6008: остановка агента освобождает поток. Interrupt остановил сессию - открытые
 * замеры агента закрываются (финиш, не пауза), карточка снимается с running
 * (status waiting, currentAgent/currentModel пусты), агент выводится из пула:
 * повторный spawn_request поднимает новый замер/поток, а не переиспользует
 * остановленный. Идемпотентно: повтор после остановки ничего не ломает.
 *
 * @param {{store: object, agent: string, at?: Date|string, actor?: string,
 *   rulesVersion?: string}} params
 * @returns {{cardIds: string[], measurementIds: number[], retired: boolean}}
 */
export function releaseStoppedAgent({
  store, agent, at = new Date(), actor = 'system', rulesVersion = '',
} = {}) {
  if (!store?.cards?.list || !store?.measurements?.list || !store?.measurements?.finish
    || !store?.agents?.retire || typeof store.transaction !== 'function') {
    throw new TypeError('releaseStoppedAgent.store: нужен store с cards.list, measurements.list/finish, agents.retire и transaction');
  }
  if (typeof agent !== 'string' || !agent.trim()) throw new TypeError('releaseStoppedAgent.agent: непустая строка обязательна');
  const ts = iso(at);
  const closedIds = closedColumnIds(store);
  const cardIds = [];
  const measurementIds = [];
  store.transaction(() => {
    for (const measurement of store.measurements.list({ agent, open: true, limit: 1000 })) {
      store.measurements.finish(measurement.id, { finishTs: ts });
      measurementIds.push(measurement.id);
    }
    for (const card of store.cards.list()) {
      if (card.currentAgent !== agent || isClosedCard(card, closedIds)) continue;
      const patch = { currentAgent: null, currentModel: null };
      if (card.status === 'running') Object.assign(patch, { status: 'waiting', statusReason: null, blockedReason: null });
      store.cards.update(card.id, patch);
      cardIds.push(card.id);
      if (card.status !== 'waiting' && typeof store.events?.append === 'function') {
        store.events.append({
          kind: 'status_change', ts, cardId: card.id, agent, actor, rulesVersion,
          payload: { from: card.status, to: 'waiting', reason: null },
        });
      }
    }
    store.agents.retire(agent, ts);
  });
  return {
    cardIds,
    measurementIds,
    retired: Boolean(store.agents.get?.(agent)?.retiredAt),
  };
}
