// k5884: живые субагенты сессии DSH (ctx.subagents/ctx.agents) как источник для agent_status/agent_ping.
//
// Реестр store наполняется только spawn_request и tick может вывести агента в retired; после
// рестарта DSH живой субагент сессии есть в дереве хоста (list_agents его видит), а в store
// строки может не быть. Адаптер читает дерево вызывающего агента теми же вызовами, что
// list_agents/send_message: континуируемые дети, статус из живого Agent, путь - имя.

/** Имя корня дерева субагентов в DSH (ROOT_AGENT_NAME); сам корень в список агентов не входит. */
const ROOT_AGENT_NAME = 'lead';

/** Сервис из ctx.get (ленивый геттер) или готовый объект; null, если сервис не смонтирован. */
const serviceOf = (source) => {
  const value = typeof source === 'function' ? source() : source;
  return value ?? null;
};

/**
 * Адаптер живых субагентов сессии.
 *
 * @param {{subagents?: object|Function|null, agents?: object|Function|null}} [services]
 *   subagents - сервис ctx.subagents (rootOf/listDescendants/resolveName/sendMessage);
 *   agents - сервис ctx.agents (get(id).status); функции вызываются в момент вызова.
 * @returns {{list: Function, send: Function}} list(caller, signal) - строки
 *   {name, status: 'running'|'inactive', sessionId, description?}; send(caller, name, text, signal) - доставка.
 */
export function createSessionAgents({ subagents = null, agents = null } = {}) {
  // k5890: вызывающий агент запоминается (remember) с любого тул-вызова, чтобы фоновый
  // снимок живости мог обновляться без явного caller; list(null) на свежем адаптере - [].
  let lastCaller = null;
  const remember = (caller) => {
    if (caller) lastCaller = caller;
    return caller;
  };
  const list = async (caller, signal) => {
    const actor = caller ?? lastCaller;
    const runtime = serviceOf(subagents);
    const liveAgents = serviceOf(agents);
    if (!actor || !runtime || typeof runtime.rootOf !== 'function' || typeof runtime.listDescendants !== 'function') {
      return [];
    }
    const root = runtime.rootOf(actor);
    const entries = await runtime.listDescendants(root.id, signal);
    const rows = [];
    for (const entry of entries ?? []) {
      if (entry?.kind !== 'child') continue;
      // Одноразовые и внешние дети не продолжаемы (как в list_agents): пинговать их нечем.
      if (entry.mode !== 'continuable') continue;
      const name = entry.path ?? entry.id;
      if (!name || name === ROOT_AGENT_NAME) continue;
      const status = liveAgents?.get?.(entry.id)?.status === 'running' ? 'running' : 'inactive';
      rows.push({
        name,
        status,
        sessionId: entry.id,
        ...(typeof entry.label === 'string' && entry.label ? { description: entry.label } : {}),
      });
    }
    return rows;
  };

  const send = async (caller, name, text, signal) => {
    const runtime = serviceOf(subagents);
    if (!caller || !runtime || typeof runtime.resolveName !== 'function' || typeof runtime.sendMessage !== 'function') {
      throw new Error('живые субагенты сессии недоступны: нужен вызывающий агент и сервис subagents');
    }
    const targetId = await runtime.resolveName(caller, name, signal);
    const messageId = await runtime.sendMessage(caller, targetId, [{ type: 'text', text }], { signal });
    return { messageId };
  };

  /**
   * k5931: остановить текущую работу живой сессии агента через DSH API
   * ctx.subagents.interrupt(targetId, { kind: 'user' }). Имя резолвится через
   * дерево вызывающего (или запомненного lead), а без него - по строке list()
   * с sessionId. Без API interrupt - понятная ошибка (тогда остаётся кнопка
   * панели/явная инструкция владельцу).
   */
  const stop = async (caller, name, signal) => {
    const runtime = serviceOf(subagents);
    if (!runtime || typeof runtime.interrupt !== 'function') {
      throw new Error('остановка сессии недоступна: сервис DSH subagents не даёт interrupt');
    }
    const actor = caller ?? lastCaller;
    let targetId = null;
    if (actor && typeof runtime.resolveName === 'function') {
      try {
        targetId = await runtime.resolveName(actor, name, signal);
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
      }
    }
    if (!targetId) {
      const rows = await list(actor ?? caller, signal);
      targetId = rows.find((row) => row.name === name && row.sessionId)?.sessionId ?? null;
    }
    if (!targetId) throw new Error('живая сессия агента «' + name + '» не найдена');
    runtime.interrupt(targetId, { kind: 'user' });
    return { accepted: true, sessionId: targetId };
  };

  /** Остановить живую сессию по известному sessionId (без резолва имени). */
  const stopById = (sessionId) => {
    if (typeof sessionId !== 'string' || !sessionId.trim()) throw new Error('stopById: нужен sessionId');
    const runtime = serviceOf(subagents);
    if (!runtime || typeof runtime.interrupt !== 'function') {
      throw new Error('остановка сессии недоступна: сервис DSH subagents не даёт interrupt');
    }
    runtime.interrupt(sessionId, { kind: 'user' });
    return { accepted: true, sessionId };
  };

  return Object.freeze({ list, send, stop, stopById, remember });
}