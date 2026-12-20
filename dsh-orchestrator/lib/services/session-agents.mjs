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
  // k5932: помним всех лидов/сессии (по ключу сессии/агента), чтобы тик обновлял heartbeat
  // субагентов КАЖДОЙ сессии в общем store, а не только последней вызвавшей инструмент.
  let lastCaller = null;
  const rememberedCallers = new Map();
  const remember = (caller) => {
    if (!caller) return caller;
    lastCaller = caller;
    const key = caller?.session?.id ?? caller?.id ?? caller;
    rememberedCallers.set(key, caller);
    return caller;
  };
  const callers = () => [...rememberedCallers.values()];
  /**
   * k5950: дерево субагентов по корневой сессии (без живого Agent-вызывающего):
   * каталоги сессий персистентны, поэтому после рестарта DSH список inactive-детей
   * ещё читается - по нему recovery отличает возобновляемую сессию от недоступной.
   */
  const listByRoot = async (rootId, signal) => {
    const runtime = serviceOf(subagents);
    const liveAgents = serviceOf(agents);
    if (!rootId || !runtime || typeof runtime.listDescendants !== 'function') return [];
    const entries = await runtime.listDescendants(rootId, signal);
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

  const list = async (caller, signal) => {
    const actor = caller ?? lastCaller;
    const runtime = serviceOf(subagents);
    if (!actor || !runtime || typeof runtime.rootOf !== 'function' || typeof runtime.listDescendants !== 'function') {
      return [];
    }
    const root = runtime.rootOf(actor);
    return listByRoot(root?.id ?? null, signal);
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
   * k5904: запустить субагента потока через ctx.subagents.startActivation
   * (provider spawn по умолчанию, delivery: parent - итог придёт уведомлением).
   * parent - живой Agent вызывающего (exec.agent), cwd/name/prompt/agentOptions
   * передаются готовыми из сервиса запуска. Возвращает идентификаторы публикации,
   * не дожидаясь завершения ребёнка.
   */
  const start = async (caller, spec = {}, signal) => {
    const runtime = serviceOf(subagents);
    if (!caller) {
      throw new Error('запуск субагента: нужен вызывающий агент (exec.agent)');
    }
    if (!runtime || typeof runtime.startActivation !== 'function') {
      throw new Error('запуск субагента недоступен: сервис subagents не даёт startActivation');
    }
    if (!spec || typeof spec !== 'object' || typeof spec.prompt !== 'string' || !spec.prompt.trim()) {
      throw new Error('запуск субагента: нужен непустой prompt');
    }
    const provider = typeof spec.provider === 'string' && spec.provider.trim() ? spec.provider.trim() : 'spawn';
    const label = typeof spec.label === 'string' && spec.label.trim() ? spec.label.trim().slice(0, 120) : 'subagent';
    const activation = await runtime.startActivation({
      provider,
      label,
      ...(typeof spec.name === 'string' && spec.name.trim() ? { name: spec.name.trim() } : {}),
      prompt: [{ type: 'text', text: spec.prompt }],
      parent: caller,
      ...(typeof spec.cwd === 'string' && spec.cwd.trim() ? { cwd: spec.cwd } : {}),
      ...(spec.agentOptions && typeof spec.agentOptions === 'object' ? { agentOptions: spec.agentOptions } : {}),
      signal,
      delivery: 'parent',
    });
    return {
      started: true,
      name: activation?.name ?? spec.name ?? null,
      childId: activation?.childId ?? null,
    };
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

  /**
   * k5932: владелец (корневая сессия/лид) для heartbeat в общем store. Корень дерева
   * субагентов важнее id агента; id сессии и агента - фолбэк. Без запомненного/явного
   * caller - null (не пишем чужое дерево под чужим owner).
   */
  const ownerOf = (caller) => {
    const actor = caller ?? lastCaller;
    if (!actor) return null;
    let rootId = null;
    const runtime = serviceOf(subagents);
    if (runtime && typeof runtime.rootOf === 'function') {
      try {
        rootId = runtime.rootOf(actor)?.id ?? null;
      } catch {
        rootId = null;
      }
    }
    const owner = String(rootId ?? actor?.session?.id ?? actor?.id ?? '').trim();
    return owner ? { owner, ownerLabel: owner } : null;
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

  /**
   * k5971: имя агента для lease/store из дерева субагентов. ctx.subagents.namesOf
   * отдаёт путь от корня («parent/coder-2s-35»), а lease и реестр store знают
   * листовое имя; без сервиса или resident-записи - null (вызывающий берёт фолбэк).
   */
  const nameOf = (agent) => {
    const runtime = serviceOf(subagents);
    if (!agent || !runtime || typeof runtime.namesOf !== 'function') return null;
    try {
      const names = runtime.namesOf(agent);
      const self = typeof names?.self === 'string' ? names.self.trim() : '';
      if (!self) return null;
      const at = self.lastIndexOf('/');
      return at < 0 ? self : self.slice(at + 1);
    } catch {
      return null;
    }
  };

  return Object.freeze({ list, listByRoot, send, start, stop, stopById, remember, ownerOf, callers, nameOf });
}
