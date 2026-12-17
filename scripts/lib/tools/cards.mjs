/**
 * k4709: инструменты оркестратора для карточки поверх store.
 *
 * Слой не пишет SQL: только репозитории store (cards, columns, events, settings, agents).
 * Чего в схеме store пока нет (теги, сложность, агент, релиз, prev/order, статус, parent),
 * инструмент хранит событиями: каждая мутация пишет в журнал снимок наложенных полей
 * (`state`) вместе с actor и rules_version, а чтение складывает строку карточки с последним
 * снимком. Когда store получит эти колонки, снимок станет не нужен, контракт инструмента
 * не изменится.
 */
export const ACTORS = Object.freeze(['lead', 'user']);
export const CARD_STATUSES = Object.freeze(['running', 'suspended', 'blocked', 'waiting', 'done', 'failed']);
export const RULES_VERSION = '1';
export const SETTINGS_PATCH_KEY = 'settings';
export const AGENT_CANNOT_CHANGE_SETTINGS = 'agentCannotChangeSettings';

export const ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  INVALID_PATCH: 'INVALID_PATCH',
  ORDER_CONFLICT: 'ORDER_CONFLICT',
  PARENT_CYCLE: 'PARENT_CYCLE',
  CONFIRM_REQUIRED: 'CONFIRM_REQUIRED',
  SETTINGS_FORBIDDEN: 'SETTINGS_FORBIDDEN',
  UNKNOWN_COLUMN: 'UNKNOWN_COLUMN',
  INVALID_STATUS: 'INVALID_STATUS',
});

export class CardToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CardToolError';
    this.code = code;
  }
}

export const OVERLAY_FIELDS = Object.freeze([
  'parent', 'orderNo', 'tags', 'complexity', 'agent', 'release', 'prev', 'status', 'statusReason',
]);

const OVERLAY_DEFAULTS = Object.freeze({
  parent: null,
  orderNo: null,
  tags: Object.freeze([]),
  complexity: null,
  agent: null,
  release: null,
  prev: null,
  status: 'waiting',
  statusReason: null,
});

const BASE_PATCH_FIELDS = Object.freeze(['title', 'type', 'priority', 'note']);
const FIND_FILTERS = Object.freeze([
  'query', 'column', 'status', 'agent', 'model', 'type', 'parent', 'tag', 'release', 'limit',
]);
const EVENT_KIND = Object.freeze({
  create: 'card_create',
  update: 'card_update',
  comment: 'card_comment',
  status: 'card_status',
});
const MOVE_EVENT = Object.freeze({ leave: 'column_leave', enter: 'column_enter' });

const FIND_DEFAULT_LIMIT = 50;
const EVENTS_LIMIT = 100000;
const CARD_EVENTS_LIMIT = 1000;
const DONE_TITLE = 'done';

const fail = (code, message) => {
  throw new CardToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const requirePositiveInteger = (value, name) => {
  if (!Number.isInteger(value) || value < 1) throw new TypeError(name + ': целое число >= 1 обязательно');
  return value;
};

const normalizeTags = (tags) => {
  if (tags === null || tags === undefined) return [];
  if (!Array.isArray(tags)) throw new TypeError('tags: массив строк обязателен');
  const out = [];
  for (const tag of tags) {
    if (typeof tag !== 'string' || !tag.trim()) throw new TypeError('tags[]: непустая строка обязательна');
    const text = tag.trim();
    if (!out.includes(text)) out.push(text);
  }
  return out;
};

/** «C3», «3» и 3 - одна сложность 1..5: на доске оценку пишут как C3. */
const normalizeComplexity = (value) => {
  if (value === null || value === undefined) return null;
  const number = typeof value === 'string' ? Number(value.trim().replace(/^[Cc]/, '')) : value;
  if (!Number.isInteger(number) || number < 1 || number > 5) {
    throw new TypeError('complexity: целое 1..5, «C3» или null');
  }
  return number;
};

const assertStatus = (value) => {
  if (!CARD_STATUSES.includes(value)) {
    fail(ERROR_CODES.INVALID_STATUS, `status «${value}» неизвестен (есть: ${CARD_STATUSES.join(', ')})`);
  }
  return value;
};

const normalizeState = (raw) => ({
  ...OVERLAY_DEFAULTS,
  ...(isPlainObject(raw) ? raw : {}),
  tags: Array.isArray(raw?.tags) ? [...raw.tags] : [],
});

const payloadOf = (event) => (isPlainObject(event?.payload) ? event.payload : null);

const stateOfEvent = (event) => {
  const state = payloadOf(event)?.state;
  return isPlainObject(state) ? normalizeState(state) : null;
};

const compareOrder = (a, b) => (a.orderNo ?? Number.MAX_SAFE_INTEGER) - (b.orderNo ?? Number.MAX_SAFE_INTEGER);

/**
 * Инструменты карточки над одним хранилищем.
 *
 * @param {{store: object, actor?: 'lead'|'user', rulesVersion?: string}} params
 *   store - результат openStore; actor - кто вызывает (в события и в источник комментария);
 *   rulesVersion - версия набора правил, с которой сделана мутация.
 */
export function createCardTools({ store, actor = 'lead', rulesVersion = RULES_VERSION } = {}) {
  if (!store || typeof store.cards?.get !== 'function' || typeof store.events?.append !== 'function'
    || typeof store.settings?.get !== 'function' || typeof store.columns?.list !== 'function') {
    throw new TypeError('createCardTools.store: нужен открытый store (openStore)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError(`createCardTools.actor: один из ${ACTORS.join(', ')}`);
  requireText(rulesVersion, 'createCardTools.rulesVersion');

  /* ---------- чтение ---------- */

  const latestState = (events) => {
    for (const event of events) {
      const state = stateOfEvent(event);
      if (state) return state;
    }
    return normalizeState(null);
  };

  const stateFor = (id) => latestState(store.events.list({ cardId: id, limit: EVENTS_LIMIT }));

  /** Последний снимок на карточку: журнал отдаётся новыми первыми, поэтому первый снимок - свежий. */
  const statesByCard = () => {
    const states = new Map();
    for (const event of store.events.list({ limit: EVENTS_LIMIT })) {
      if (!event.cardId || states.has(event.cardId)) continue;
      const state = stateOfEvent(event);
      if (state) states.set(event.cardId, state);
    }
    return states;
  };

  const requireCard = (id) => {
    requireText(id, 'id');
    const card = store.cards.get(id);
    if (!card) fail(ERROR_CODES.CARD_NOT_FOUND, `карточка «${id}» не найдена`);
    return card;
  };

  const resolveColumn = (ref) => {
    const columns = store.columns.list();
    if (!columns.length) fail(ERROR_CODES.UNKNOWN_COLUMN, 'на доске нет колонок: сначала создайте колонку');
    if (ref === undefined || ref === null) return columns[0];
    const text = requireText(ref, 'column');
    const byId = columns.find((column) => column.id === text);
    if (byId) return byId;
    const lower = text.toLowerCase();
    const byTitle = columns.filter((column) => column.title.toLowerCase() === lower);
    if (byTitle.length === 1) return byTitle[0];
    fail(ERROR_CODES.UNKNOWN_COLUMN, `колонка «${text}» не найдена (есть: ${columns.map((c) => c.id + ' ' + c.title).join(', ')})`);
  };

  const isDoneColumn = (column) => column.title.trim().toLowerCase() === DONE_TITLE;

  const modelOf = (agent) => (agent ? store.agents.get(agent)?.model ?? null : null);

  const toCard = (card, state) => {
    const column = store.columns.get(card.columnId);
    return {
      id: card.id,
      title: card.title,
      columnId: card.columnId,
      column: column ? column.title : null,
      type: card.type,
      priority: card.priority,
      note: card.note,
      status: state.status,
      statusReason: state.statusReason,
      tags: [...state.tags],
      complexity: state.complexity,
      agent: state.agent,
      model: modelOf(state.agent),
      release: state.release,
      parent: state.parent,
      orderNo: state.orderNo,
      prev: state.prev,
      createdAt: card.createdAt,
      updatedAt: card.updatedAt,
      doneAt: card.doneAt,
    };
  };

  const BRIEF_FIELDS = Object.freeze([
    'id', 'title', 'columnId', 'column', 'type', 'priority', 'status', 'statusReason',
    'tags', 'complexity', 'agent', 'model', 'release', 'parent', 'orderNo',
  ]);
  const toBrief = (card, state) => {
    const full = toCard(card, state);
    return Object.fromEntries(BRIEF_FIELDS.map((key) => [key, full[key]]));
  };

  const eventSummary = (event) => ({
    id: event.id,
    ts: event.ts,
    kind: event.kind,
    agent: event.agent,
    action: payloadOf(event)?.action ?? null,
    reason: payloadOf(event)?.reason ?? payloadOf(event)?.statusReason ?? null,
  });

  /** Все карточки с их текущим наложенным состоянием - общая база выборок. */
  const entries = () => {
    const states = statesByCard();
    return store.cards.list().map((card) => ({ card, state: states.get(card.id) ?? normalizeState(null) }));
  };

  const siblingsOf = (parentId) => entries().filter(({ state }) => state.parent === parentId);

  /* ---------- запись ---------- */

  const append = (kind, cardId, payload) => store.events.append({
    kind,
    cardId,
    agent: actor,
    payload: { actor, rules_version: rulesVersion, ...payload },
  });

  const nextCardId = () => {
    let max = 0;
    for (const card of store.cards.list()) {
      const match = /^k(\d+)$/.exec(card.id);
      if (match) max = Math.max(max, Number(match[1]));
    }
    return 'k' + (max + 1);
  };

  const nextOrder = (used) => {
    const numbers = used.filter((value) => Number.isInteger(value));
    return numbers.length ? Math.max(...numbers) + 1 : 1;
  };

  const assertNoParentCycle = (id, parentId) => {
    const states = statesByCard();
    const seen = new Set();
    let current = parentId;
    while (current) {
      if (current === id) fail(ERROR_CODES.PARENT_CYCLE, `parent «${parentId}» - потомок карточки «${id}»`);
      if (seen.has(current)) fail(ERROR_CODES.PARENT_CYCLE, `цикл родителей у карточки «${current}»`);
      seen.add(current);
      current = (states.get(current) ?? normalizeState(null)).parent;
    }
  };

  /** Общая часть create и epicChildren: без своей транзакции (вызывающий уже открыл). */
  const createInTx = (params = {}) => {
    if (!isPlainObject(params)) throw new TypeError('create: объект параметров обязателен');
    const { title, column, type = null, priority = null, note = null, parent = null, orderNo = null } = params;
    requireText(title, 'create.title');
    const target = resolveColumn(column);
    const state = normalizeState(null);
    if (parent !== null) {
      requireCard(parent);
      const used = siblingsOf(parent).map(({ state: sibling }) => sibling.orderNo);
      const order = orderNo === null ? nextOrder(used) : requirePositiveInteger(orderNo, 'create.orderNo');
      if (used.includes(order)) fail(ERROR_CODES.ORDER_CONFLICT, `ордер ${order} у эпика «${parent}» уже занят`);
      state.parent = parent;
      state.orderNo = order;
    } else if (orderNo !== null) {
      state.orderNo = requirePositiveInteger(orderNo, 'create.orderNo');
    }
    const id = nextCardId();
    store.cards.create({ id, columnId: target.id, title, type, priority, note });
    append(EVENT_KIND.create, id, { action: 'create', state });
    return id;
  };

  const get = (id) => {
    const card = requireCard(id);
    const state = stateFor(id);
    const events = store.events.list({ cardId: id, limit: CARD_EVENTS_LIMIT });
    const requiresAck = new Map();
    for (const event of events) {
      const payload = payloadOf(event);
      if (payload && payload.commentId !== undefined) requiresAck.set(payload.commentId, payload.requiresAck === true);
    }
    return {
      ...toCard(card, state),
      comments: store.cards.listComments(id).map((comment) => ({
        ...comment,
        requiresAck: requiresAck.get(comment.id) ?? false,
      })),
      children: siblingsOf(id)
        .sort((a, b) => compareOrder(a.state, b.state))
        .map(({ card: child, state: childState }) => toBrief(child, childState)),
      events: events.map(eventSummary),
    };
  };

  const find = (filters = {}) => {
    if (!isPlainObject(filters)) throw new TypeError('find: объект фильтров обязателен');
    const unknown = Object.keys(filters).filter((key) => !FIND_FILTERS.includes(key));
    if (unknown.length) throw new TypeError('find: неизвестные фильтры: ' + unknown.join(', '));
    if (filters.query !== undefined) requireText(filters.query, 'find.query');
    if (filters.limit !== undefined) requirePositiveInteger(filters.limit, 'find.limit');
    if (filters.status !== undefined) assertStatus(filters.status);
    const column = filters.column === undefined ? null : resolveColumn(filters.column);
    const limit = filters.limit ?? FIND_DEFAULT_LIMIT;
    const query = filters.query === undefined ? null : filters.query.trim().toLowerCase();
    const tag = filters.tag === undefined ? null : String(filters.tag).toLowerCase();
    const positions = new Map(store.columns.list().map((item) => [item.id, item.position]));
    return entries()
      .map((entry) => ({ ...entry, view: toCard(entry.card, entry.state) }))
      .filter(({ card, view }) => {
        if (column && view.columnId !== column.id) return false;
        if (filters.status !== undefined && view.status !== filters.status) return false;
        if (filters.agent !== undefined && view.agent !== filters.agent) return false;
        if (filters.model !== undefined && view.model !== filters.model) return false;
        if (filters.type !== undefined && view.type !== filters.type) return false;
        if (filters.parent !== undefined && view.parent !== filters.parent) return false;
        if (filters.release !== undefined && view.release !== filters.release) return false;
        if (tag && !view.tags.some((item) => item.toLowerCase() === tag)) return false;
        if (query) {
          const haystack = [view.id, view.title, card.note ?? '', ...view.tags].join('\n').toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => (positions.get(a.view.columnId) ?? Number.MAX_SAFE_INTEGER) - (positions.get(b.view.columnId) ?? Number.MAX_SAFE_INTEGER)
        || a.card.createdAt.localeCompare(b.card.createdAt)
        || a.view.id.localeCompare(b.view.id))
      .slice(0, limit)
      .map(({ card, state }) => toBrief(card, state));
  };

  const create = (params) => store.transaction(() => get(createInTx(params)));

  const switchOn = () => store.settings.get(AGENT_CANNOT_CHANGE_SETTINGS, false) === true;

  /** Наложенные поля патча: валидация и новый снимок. База карточки сюда не входит. */
  const overlayPatch = (id, state, patch, { confirm = false } = {}) => {
    const next = { ...state, tags: [...state.tags] };
    if (patch.parent !== undefined) {
      if (patch.parent === null) next.parent = null;
      else {
        requireCard(patch.parent);
        assertNoParentCycle(id, patch.parent);
        next.parent = patch.parent;
      }
    }
    if (patch.orderNo !== undefined) {
      next.orderNo = patch.orderNo === null ? null : requirePositiveInteger(patch.orderNo, 'update.orderNo');
    }
    if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
    if (patch.complexity !== undefined) next.complexity = normalizeComplexity(patch.complexity);
    if (patch.agent !== undefined) next.agent = patch.agent === null ? null : requireText(patch.agent, 'update.agent');
    if (patch.release !== undefined) next.release = patch.release === null ? null : requireText(patch.release, 'update.release');
    if (patch.prev !== undefined) {
      if (patch.prev === null) next.prev = null;
      else {
        requireCard(patch.prev);
        if (patch.prev === id) fail(ERROR_CODES.ORDER_CONFLICT, 'prev не может быть самой карточкой');
        next.prev = patch.prev;
      }
    }
    if (patch.status !== undefined) next.status = assertStatus(patch.status);
    if (patch.statusReason !== undefined) {
      next.statusReason = patch.statusReason === null ? null : requireText(patch.statusReason, 'update.statusReason');
    }
    if (next.prev && next.parent) {
      const prevState = stateFor(next.prev);
      if (prevState.parent !== next.parent) {
        fail(ERROR_CODES.ORDER_CONFLICT, `prev «${next.prev}» не из эпика «${next.parent}»`);
      }
    }
    if ((patch.parent !== undefined || patch.orderNo !== undefined) && next.parent !== null && Number.isInteger(next.orderNo)) {
      const clash = siblingsOf(next.parent)
        .find(({ card, state: sibling }) => card.id !== id && sibling.orderNo === next.orderNo);
      if (clash) fail(ERROR_CODES.ORDER_CONFLICT, `ордер ${next.orderNo} у эпика «${next.parent}» занят карточкой «${clash.card.id}»`);
    }
    const dangerous = patch.statusReason === 'release-block'
      || (patch.status !== undefined && next.statusReason === 'release-block');
    if (dangerous && !confirm) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, `release-block требует confirm: true (карточка «${id}»)`);
    }
    return next;
  };

  const update = (id, patch = {}, options = {}) => {
    requireCard(id);
    if (!isPlainObject(patch)) fail(ERROR_CODES.INVALID_PATCH, 'update.patch: объект обязателен');
    const keys = Object.keys(patch);
    if (!keys.length) fail(ERROR_CODES.INVALID_PATCH, 'update.patch: пустой патч');
    if (keys.includes(SETTINGS_PATCH_KEY) && switchOn()) {
      fail(ERROR_CODES.SETTINGS_FORBIDDEN, 'агент не меняет настройки: предложи изменение владельцу (свитч agentCannotChangeSettings включён)');
    }
    const unknown = keys.filter((key) => !BASE_PATCH_FIELDS.includes(key)
      && !OVERLAY_FIELDS.includes(key) && key !== SETTINGS_PATCH_KEY);
    if (unknown.length) fail(ERROR_CODES.INVALID_PATCH, 'update.patch: неизвестные поля: ' + unknown.join(', '));
    if (patch.title !== undefined) requireText(patch.title, 'update.title');
    if (patch.settings !== undefined && !isPlainObject(patch.settings)) {
      fail(ERROR_CODES.INVALID_PATCH, 'update.settings: объект «ключ → значение» обязателен');
    }
    const confirm = options?.confirm === true;
    const basePatch = Object.fromEntries(
      BASE_PATCH_FIELDS.filter((key) => patch[key] !== undefined).map((key) => [key, patch[key]]),
    );
    return store.transaction(() => {
      if (Object.keys(basePatch).length) store.cards.update(id, basePatch);
      if (patch.settings !== undefined) {
        for (const [key, value] of Object.entries(patch.settings)) store.settings.set(key, value);
      }
      const state = overlayPatch(id, stateFor(id), patch, { confirm });
      append(EVENT_KIND.update, id, { action: 'update', patch: JSON.parse(JSON.stringify(patch)), state });
      return get(id);
    });
  };

  const comment = (id, text, options = {}) => {
    requireCard(id);
    requireText(text, 'comment.text');
    const { requiresAck = false } = options ?? {};
    if (typeof requiresAck !== 'boolean') throw new TypeError('comment.requiresAck: boolean');
    return store.transaction(() => {
      const created = store.cards.addComment({
        cardId: id,
        author: actor,
        source: actor === 'user' ? 'human' : 'agent',
        text,
      });
      append(EVENT_KIND.comment, id, {
        action: 'comment', commentId: created.id, requiresAck, state: stateFor(id),
      });
      return { ...created, requiresAck };
    });
  };

  const move = (id, column, reason, options = {}) => {
    const card = requireCard(id);
    const target = resolveColumn(column);
    const text = requireText(reason, 'move.reason');
    if (isDoneColumn(target) && options?.confirm !== true) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, `перемещение в Done требует confirm: true (карточка «${id}»)`);
    }
    if (card.columnId === target.id) return get(id);
    return store.transaction(() => {
      store.cards.move(id, target.id);
      const state = stateFor(id);
      const payload = {
        from: card.columnId, to: target.id, reason: text, actor, rules_version: rulesVersion, state,
      };
      const ts = new Date().toISOString();
      store.events.append({ kind: MOVE_EVENT.leave, ts, cardId: id, agent: actor, payload });
      store.events.append({ kind: MOVE_EVENT.enter, ts, cardId: id, agent: actor, payload });
      return get(id);
    });
  };

  const status = (id, value, reason = null, options = {}) => {
    requireCard(id);
    assertStatus(value);
    const text = reason === null || reason === undefined ? null : requireText(reason, 'status.reason');
    if (text === 'release-block' && options?.confirm !== true) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, `release-block требует confirm: true (карточка «${id}»)`);
    }
    return store.transaction(() => {
      const state = { ...stateFor(id), status: value, statusReason: text };
      append(EVENT_KIND.status, id, { action: 'status', status: value, reason: text, state });
      return get(id);
    });
  };

  const epicChildren = (parent, children) => {
    requireCard(parent);
    if (!Array.isArray(children) || !children.length) {
      throw new TypeError('epicChildren.children: непустой массив [{ title, orderNo? }] обязателен');
    }
    return store.transaction(() => {
      const used = siblingsOf(parent).map(({ state }) => state.orderNo).filter((value) => Number.isInteger(value));
      let next = used.length ? Math.max(...used) : 0;
      const ids = [];
      for (const child of children) {
        if (!isPlainObject(child)) throw new TypeError('epicChildren.children[]: объект { title, orderNo? } обязателен');
        requireText(child.title, 'epicChildren.children[].title');
        const order = child.orderNo === undefined ? next + 1 : requirePositiveInteger(child.orderNo, 'epicChildren.children[].orderNo');
        if (used.includes(order)) fail(ERROR_CODES.ORDER_CONFLICT, `ордер ${order} у эпика «${parent}» уже занят`);
        used.push(order);
        next = Math.max(next, order);
        ids.push(createInTx({ title: child.title, parent, orderNo: order }));
      }
      return ids.map((childId) => get(childId));
    });
  };

  const epicStack = (parent) => {
    requireCard(parent);
    return entries()
      .filter(({ state }) => state.parent === parent)
      .sort((a, b) => compareOrder(a.state, b.state) || a.card.id.localeCompare(b.card.id))
      .map(({ card, state }) => toBrief(card, state));
  };

  return Object.freeze({
    find, get, create, update, comment, move, status, epicChildren, epicStack,
  });
}
