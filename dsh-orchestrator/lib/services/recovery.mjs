/**
 * k5950: молниеносное восстановление агентов после краша/рестарта DSH.
 *
 * DSH хранит сессии субагентов: после рестарта они inactive (не running), но
 * континуируемы - sendMessage по имени холодно поднимает ту же сессию с
 * сохранённым контекстом. Поэтому восстановление не должно создавать нового
 * агента и новый бриф: достаточно короткого «продолжай с текущего места»,
 * продления lease и heartbeat. Если сессии в дереве нет (или доставить не
 * удалось) - fallback: handover в тот же worktree с готовым handover-файлом.
 *
 * Сервис не знает про DSH/файлы напрямую: планирование - чистая функция от
 * store и строк сессий, исполнение - через порты send/handover/startFlow.
 * Поэтому модель (inactive + открытый замер -> resume-план, закрытый замер ->
 * плана нет) проверяется на временном store без хоста.
 */
import { closedColumnIds, isClosedCard } from '../card-closure.mjs';
import { roleOfAgentName } from './agent-live.mjs';
import { acquireLease, readLeases, touchLeases } from '../worktree-lease.mjs';
import { AGENT_LIVE_DEFAULT_TTL_MIN } from '../store/agent-live.mjs';

/** Действия плана восстановления: возобновить сессию или передать поток. */
export const RECOVERY_ACTIONS = Object.freeze({ resume: 'resume', handover: 'handover' });

/** Колонка «в работе» по смыслу: id или заголовок (нормализованные). */
const IN_PROGRESS_ALIASES = new Set(['in progress', 'doing', 'в работе']);
const normalize = (value) => String(value ?? '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

const toDate = (now) => (now instanceof Date ? now : new Date(now));

/** Колонки «In Progress»: id или заголовок; нет колонок в store - семантический id. */
function inProgressColumnIds(store) {
  const ids = new Set();
  for (const column of store.columns?.list?.() ?? []) {
    if (IN_PROGRESS_ALIASES.has(normalize(column.id)) || IN_PROGRESS_ALIASES.has(normalize(column.title))) {
      ids.add(column.id);
    }
  }
  if (!ids.size) ids.add('in_progress');
  return ids;
}

/** Строки сессий {name, status, sessionId} из массива/Map/объекта в Map по имени агента. */
function sessionMapOf(sessions) {
  const map = new Map();
  if (!sessions) return map;
  const rows = sessions instanceof Map ? [...sessions.values()] : (Array.isArray(sessions) ? sessions : Object.values(sessions));
  for (const row of rows) {
    if (!row || typeof row.name !== 'string' || !row.name.trim()) continue;
    map.set(row.name, row);
  }
  return map;
}

/** Свежий heartbeat другого владельца: агент принадлежит другой живой сессии DSH. */
function otherLiveOwner(store, agentName, owner, atIso) {
  if (!owner || typeof store.agentLive?.find !== 'function') return null;
  try {
    const rows = store.agentLive.find(agentName, { now: atIso, ttlMin: AGENT_LIVE_DEFAULT_TTL_MIN });
    return rows.find((row) => row.fresh === true && row.owner && row.owner !== owner) ?? null;
  } catch {
    return null;
  }
}

/**
 * План восстановления по store и дереву сессий DSH.
 *
 * Кандидат - карточка In Progress (status=running, не закрыта) с открытым замером
 * текущего агента, агент не retired. Сессия running - агент уже работает, плана
 * нет; сессия inactive (континуируемая) - action=resume; сессии нет - action=handover.
 * Закрытый замер кандидатом не является. Свежий heartbeat другого владельца -
 * агент чужой живой сессии, не трогаем.
 *
 * @param {{store: object, now?: Date|string, sessions?: Array|Map|object,
 *   cardId?: string|null, owner?: string|null, leases?: object[]|null, leaseFile?: string|null}} options
 * @returns {object[]} планы [{cardId, title, agent, model, role, action, sessionId,
 *   measurementId, worktree, reason}]
 */
export function planRecovery({
  store, now = new Date(), sessions = [], cardId = null, owner = null, leases = null, leaseFile = null,
  allowHandover = true,
} = {}) {
  if (!store?.cards?.list || !store?.agents?.get || !store?.measurements?.list) {
    throw new TypeError('planRecovery.store: нужен store (cards.list, agents.get, measurements.list)');
  }
  const at = toDate(now);
  const atIso = at.toISOString();
  const sessionMap = sessionMapOf(sessions);
  const inProgress = inProgressColumnIds(store);
  const closedIds = closedColumnIds(store);
  const allLeases = Array.isArray(leases) ? leases : (leaseFile ? readLeases(leaseFile) : []);
  const plans = [];
  for (const card of store.cards.list()) {
    if (cardId !== null && card.id !== cardId) continue;
    if (isClosedCard(card, closedIds)) continue;
    if (!inProgress.has(card.columnId)) continue;
    if (card.status !== 'running') continue;
    const agentName = typeof card.currentAgent === 'string' ? card.currentAgent.trim() : '';
    if (!agentName) continue;
    const agent = store.agents.get(agentName);
    if (!agent || agent.retiredAt) continue;
    const measurement = store.measurements.list({ cardId: card.id, agent: agentName, open: true, limit: 1 })[0] ?? null;
    if (!measurement) continue;
    const session = sessionMap.get(agentName) ?? null;
    if (session && session.status === 'running') continue;
    if (!session && allowHandover === false) continue;
    if (!session && otherLiveOwner(store, agentName, owner, atIso)) continue;
    const lease = allLeases.find((item) => item?.owner === agentName && item.card === card.id)
      ?? allLeases.find((item) => item?.owner === agentName)
      ?? null;
    const role = roleOfAgentName(agent.baseName) ?? roleOfAgentName(agent.name) ?? 'coder';
    const action = session ? RECOVERY_ACTIONS.resume : RECOVERY_ACTIONS.handover;
    plans.push({
      cardId: card.id,
      title: card.title ?? '',
      agent: agentName,
      model: agent.model ?? card.currentModel ?? null,
      role,
      action,
      sessionId: session?.sessionId ?? null,
      measurementId: measurement.id,
      worktree: lease?.worktree ?? null,
      reason: session ? null : 'сессия агента не найдена в дереве субагентов DSH',
    });
  }
  return plans;
}

/** Короткое сообщение возобновления: без брифа и без пересказа задания. */
export function shortResumeMessage(plan) {
  const card = plan?.cardId ?? '?';
  const worktree = plan?.worktree ? ' Worktree: ' + plan.worktree + '.' : '';
  return '[recovery] Продолжай с текущего места: карточка ' + card + '.' + worktree
    + ' Сессия восстановлена после рестарта DSH, контекст сохранён — не перечитывай материалы заново, проверь git status и продолжай работу.';
}

/** Продлить lease агента (или вернуть его, если запись потерялась), тот же owner+card. */
function restoreLease({ leaseFile, plan, at }) {
  if (!leaseFile || !plan?.agent) return { touched: 0, acquired: false, conflict: null };
  let touched = 0;
  try {
    touched = touchLeases({ file: leaseFile, owner: plan.agent, now: at });
  } catch {
    touched = 0;
  }
  if (touched || !plan.worktree) return { touched, acquired: false, conflict: null };
  try {
    const acquired = acquireLease({ file: leaseFile, worktree: plan.worktree, owner: plan.agent, card: plan.cardId, now: at });
    return acquired.ok
      ? { touched: 0, acquired: true, conflict: null }
      : { touched: 0, acquired: false, conflict: acquired.conflict?.owner ?? '?' };
  } catch {
    return { touched: 0, acquired: false, conflict: null };
  }
}

/** Компактная сводка handover для ответа инструмента (без полного текста файла). */
function summarizeHandover(outcome) {
  if (!outcome || typeof outcome !== 'object') return null;
  return {
    fromAgent: outcome.fromAgent ?? null,
    toAgent: outcome.toAgent ?? null,
    worktree: outcome.worktree ?? null,
    handoverFile: outcome.handoverFile ?? null,
    measurementId: outcome.measurementId ?? null,
    closedMeasurementIds: Array.isArray(outcome.closedMeasurementIds) ? outcome.closedMeasurementIds : [],
    eventId: outcome.eventId ?? null,
  };
}

/** Компактная сводка запуска потока (spawn_request) для ответа инструмента. */
function summarizeSpawn(outcome) {
  if (!outcome || typeof outcome !== 'object') return null;
  if (outcome.decision === 'assigned') {
    return {
      decision: 'assigned', cardId: outcome.cardId, agent: outcome.agent, model: outcome.model,
      reused: outcome.reused ?? null, subagent: outcome.subagent ?? null,
    };
  }
  if (outcome.decision === 'idle') {
    return { decision: 'idle', reason: outcome.reason ?? null, detail: outcome.detail ?? null };
  }
  return null;
}

/**
 * Исполнить план восстановления через порты.
 *
 * resume: send(plan, message) доставляет короткое сообщение в ту же сессию;
 * при успехе продлевается lease, пишется heartbeat (beat) и событие agent_resume
 * (outcome=resumed). Ошибка доставки - fallback handover.
 * handover: handoverCard({plan, reason}) передаёт поток в тот же worktree,
 * startFlow({cardId, role}) поднимает нового агента (spawn_request); пишется
 * agent_resume (outcome=handover|failed).
 *
 * @param {{store: object, plans: object[], now?: Date|string, actor?: string,
 *   rulesVersion?: string, leaseFile?: string|null, owner?: string|null,
 *   send?: Function|null, beat?: Function|null, handoverCard?: Function|null,
 *   startFlow?: Function|null, dryRun?: boolean}} options
 * @returns {Promise<{checkedAt: string, dryRun: boolean, plans: object[],
 *   results: object[], counts: {plans: number, resumed: number, handedOver: number, failed: number}}>}
 */
export async function recoverFromPlans({
  store, plans = [], now = new Date(), actor = 'system', rulesVersion = '',
  leaseFile = null, owner = null, send = null, beat = null, handoverCard = null,
  startFlow = null, dryRun = false, allowHandover = true,
} = {}) {
  if (!store?.events?.append) throw new TypeError('recoverFromPlans.store: нужен store с events.append');
  const at = toDate(now);
  const atIso = at.toISOString();
  const startedMs = Date.now();
  const results = [];
  const appendResumeEvent = (plan, payload) => store.events.append({
    kind: 'agent_resume',
    ts: atIso,
    cardId: plan.cardId,
    agent: plan.agent,
    model: plan.model ?? null,
    actor,
    rulesVersion,
    payload: { agent: plan.agent, ...payload },
  });

  const runHandover = async (plan, { sendError = null, reason = null } = {}) => {
    if (typeof handoverCard !== 'function') {
      const message = 'handover недоступен: нет порта передачи потока';
      const event = appendResumeEvent(plan, {
        outcome: 'failed', sessionId: plan.sessionId ?? null, worktree: plan.worktree ?? null,
        measurementId: plan.measurementId ?? null, messageId: null, toAgent: null,
        error: sendError ?? message, messageChars: 0,
      });
      results.push({
        cardId: plan.cardId, agent: plan.agent, action: plan.action, ok: false,
        error: sendError ?? message, eventId: event.id,
      });
      return;
    }
    try {
      const handed = await handoverCard({ plan, reason: reason ?? plan.reason ?? 'сессия агента недоступна' });
      let started = null;
      let startError = null;
      if (typeof startFlow === 'function') {
        try {
          started = summarizeSpawn(await startFlow({ cardId: plan.cardId, role: plan.role ?? 'coder', handover: handed }));
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          startError = String(error?.message ?? error);
        }
      }
      const event = appendResumeEvent(plan, {
        outcome: 'handover',
        sessionId: plan.sessionId ?? null,
        worktree: handed?.worktree ?? plan.worktree ?? null,
        measurementId: handed?.measurementId ?? plan.measurementId ?? null,
        messageId: null,
        toAgent: handed?.toAgent ?? null,
        error: sendError ?? startError ?? null,
        messageChars: 0,
      });
      results.push({
        cardId: plan.cardId, agent: plan.agent, action: plan.action, ok: true, resumed: false,
        fallback: 'handover', error: sendError ?? null, toAgent: handed?.toAgent ?? null,
        handover: summarizeHandover(handed), started, ...(startError ? { startError } : {}),
        eventId: event.id,
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      const message = String(error?.message ?? error);
      const event = appendResumeEvent(plan, {
        outcome: 'failed', sessionId: plan.sessionId ?? null, worktree: plan.worktree ?? null,
        measurementId: plan.measurementId ?? null, messageId: null, toAgent: null,
        error: message, messageChars: 0,
      });
      results.push({
        cardId: plan.cardId, agent: plan.agent, action: plan.action, ok: false,
        error: message, eventId: event.id,
      });
    }
  };

  for (const plan of plans) {
    if (dryRun) {
      results.push({
        cardId: plan.cardId, agent: plan.agent, action: plan.action, dryRun: true,
        sessionId: plan.sessionId ?? null, worktree: plan.worktree ?? null,
        measurementId: plan.measurementId ?? null, reason: plan.reason ?? null,
      });
      continue;
    }
    if (plan.action === RECOVERY_ACTIONS.resume && typeof send === 'function') {
      const message = shortResumeMessage(plan);
      try {
        const sent = await send(plan, message);
        const lease = restoreLease({ leaseFile, plan, at });
        let heartbeat = null;
        let beatError = null;
        if (typeof beat === 'function') {
          try {
            heartbeat = await beat({ plan, sessionId: plan.sessionId ?? null, messageId: sent?.messageId ?? null });
          } catch (error) {
            beatError = String(error?.message ?? error);
          }
        }
        const event = appendResumeEvent(plan, {
          outcome: 'resumed',
          sessionId: plan.sessionId ?? null,
          worktree: plan.worktree ?? null,
          measurementId: plan.measurementId ?? null,
          messageId: sent?.messageId ?? null,
          toAgent: null,
          error: null,
          messageChars: message.length,
        });
        results.push({
          cardId: plan.cardId, agent: plan.agent, action: 'resume', ok: true, resumed: true,
          sessionId: plan.sessionId ?? null, messageId: sent?.messageId ?? null,
          worktree: plan.worktree ?? null, measurementId: plan.measurementId ?? null,
          messageChars: message.length, lease, heartbeat, eventId: event.id,
          ...(lease.conflict ? { leaseConflict: lease.conflict } : {}),
          ...(beatError ? { beatError } : {}),
        });
        continue;
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        const sendError = String(error?.message ?? error);
        if (allowHandover === false) {
          results.push({
            cardId: plan.cardId, agent: plan.agent, action: plan.action, ok: false,
            resumed: false, error: sendError, handoverSkipped: true,
          });
          continue;
        }
        await runHandover(plan, { sendError });
        continue;
      }
    }
    // action=handover или resume без доступного API доставки: fallback в тот же worktree.
    const sendError = plan.action === RECOVERY_ACTIONS.resume
      ? 'доставка сообщения недоступна: нет адаптера живых сессий DSH'
      : null;
    if (allowHandover === false) {
      results.push({
        cardId: plan.cardId, agent: plan.agent, action: plan.action, ok: false,
        resumed: false, error: sendError, handoverSkipped: true,
      });
      continue;
    }
    await runHandover(plan, { sendError });
  }

  const counts = {
    plans: plans.length,
    resumed: results.filter((item) => item.ok === true && item.resumed === true).length,
    handedOver: results.filter((item) => item.ok === true && item.resumed === false).length,
    failed: results.filter((item) => item.ok === false).length,
  };
  return { checkedAt: atIso, dryRun: dryRun === true, plans, results, counts, durationMs: Date.now() - startedMs };
}

/**
 * Совместить план и исполнение: план по store+сессиям, затем recoverFromPlans.
 * Тот же вход, что у planRecovery, плюс порты исполнения.
 */
export async function recoverAgents({ sessions = [], cardId = null, leases = null, ...options } = {}) {
  const plans = planRecovery({
    store: options.store, now: options.now ?? new Date(), sessions, cardId, owner: options.owner ?? null,
    leases, leaseFile: options.leaseFile ?? null,
  });
  const outcome = await recoverFromPlans({ ...options, plans });
  return { ...outcome, plans: plans.map((plan) => ({ ...plan })) };
}
