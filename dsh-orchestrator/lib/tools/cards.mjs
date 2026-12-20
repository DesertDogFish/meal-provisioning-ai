/**
 * k4709, k4806: инструменты оркестратора для карточки поверх store.
 *
 * Слой не пишет SQL: только репозитории store (cards, columns, events, settings, agents).
 * Поля карточки живут в колонках cards (k4749), поэтому инструмент не держит свой снимок
 * состояния в payload события. Виды событий - только имена реестра O.2; actor и rules_version -
 * атрибуты события в колонках events, agent - имя агента-исполнителя, а не актор
 * (у lead/user/system агента нет).
 */
import { isSecretSetting } from '../store/settings.mjs';
import { deprecatedSettingReason } from '../store/settings-audit.mjs';
import { presetNameFor } from '../flow-engine/flow-defaults.mjs';
import { cleanupCardWorktrees, closeCardMeasurements } from '../services/flow-launch.mjs';
import { appendManualOverride, canOverridePrev } from '../services/manual-override.mjs';

/** Акторы записи (O.2): владелец, оркестратор, агент потока, система. */
export const ACTORS = Object.freeze(['user', 'lead', 'agent', 'system']);
export const CARD_STATUSES = Object.freeze(['running', 'suspended', 'blocked', 'waiting', 'done', 'failed']);
/** Причины бокового статуса - значения колонки cards.status_reason (O.1). */
export const STATUS_REASONS = Object.freeze(['manual', 'release_block', 'prev', 'stop']);
export const RULES_VERSION = '1';
export const AGENT_CANNOT_CHANGE_SETTINGS = 'automation.agentCannotChangeSettings';
export const LEAD_CAN_CHANGE_SETTINGS = 'automation.leadCanChangeSettings';
/** Значение секрета в ответе и в журнале: сам секрет наружу не уходит (§6.8). */
export const REDACTED = '<redacted>';

export const ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  EPIC_MISMATCH: 'EPIC_MISMATCH',
  COMMENT_NOT_FOUND: 'COMMENT_NOT_FOUND',
  INVALID_PATCH: 'INVALID_PATCH',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  INVALID_SETTING: 'INVALID_SETTING',
  ORDER_CONFLICT: 'ORDER_CONFLICT',
  PARENT_CYCLE: 'PARENT_CYCLE',
  CONFIRM_REQUIRED: 'CONFIRM_REQUIRED',
  SETTINGS_FORBIDDEN: 'SETTINGS_FORBIDDEN',
  NEEDS_OWNER_INSTRUCTION: 'NEEDS_OWNER_INSTRUCTION',
  UNKNOWN_COLUMN: 'UNKNOWN_COLUMN',
  INVALID_STATUS: 'INVALID_STATUS',
  INTAKE_CLOSED: 'INTAKE_CLOSED',
  DONE_VIA_FLOW: 'DONE_VIA_FLOW',
  MANUAL_OVERRIDE_FORBIDDEN: 'MANUAL_OVERRIDE_FORBIDDEN',
  TRIAGE_COMMENT_REQUIRED: 'TRIAGE_COMMENT_REQUIRED',
});

/** Виды событий этого слоя: только имена реестра O.2 (Payload-контракты событий). */
export const EVENT_KIND = Object.freeze({
  cardCreated: 'card_created',
  cardUpdated: 'card_updated',
  orderChanged: 'order_changed',
  commentAdded: 'comment_added',
  commentAck: 'comment_ack',
  statusChange: 'status_change',
  manualMove: 'manual_move',
  flowTransition: 'flow_transition',
  done: 'done',
  settingsChange: 'settings_change',
});

export class CardToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CardToolError';
    this.code = code;
  }
}

const BASE_PATCH_FIELDS = Object.freeze(['title', 'type', 'priority', 'note']);
/** Поля карточки сверх базовых: имя инструмента, cardPatch переводит его в колонку cards. */
const CARD_PATCH_FIELDS = Object.freeze([
  'parent', 'orderNo', 'tags', 'complexity', 'estimateMinutes', 'agent', 'release', 'prev', 'status', 'statusReason',
]);
const PATCH_FIELDS = Object.freeze([...BASE_PATCH_FIELDS, ...CARD_PATCH_FIELDS]);
const FIND_FILTERS = Object.freeze([
  'query', 'column', 'status', 'agent', 'model', 'type', 'parent', 'tag', 'release', 'limit',
]);

const FIND_DEFAULT_LIMIT = 50;
const CARD_EVENTS_LIMIT = 1000;
const DONE_TITLE = 'done';
/** Смысл колонки по id и заголовку: id на доске семантический (in_progress), заголовок - человеческий (In Progress). */
const IN_PROGRESS_ALIASES = new Set(['in progress', 'doing', 'в работе']);
const TRIAGE_ALIASES = new Set(['triage']);
/** k6007: старт работы или переход колонки - после них возврат в Triage требует нового комментария. */
const TRIAGE_RETURN_BASELINE_KINDS = Object.freeze([
  'started', 'spawn_assigned', 'flow_transition', 'manual_move', 'column_enter',
]);
const columnAlias = (value) => String(value ?? '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const columnIs = (column, aliases) => Boolean(column)
  && (aliases.has(columnAlias(column.id)) || aliases.has(columnAlias(column.title)));
/** update.settings больше не канал настроек: поле ловится, чтобы отказ был внятным. */
const SETTINGS_PATCH_KEY = 'settings';
/** Переупорядочивание эпика меняет контракт параллельности детей: только владелец и оркестратор. */
const EPIC_REORDER_ACTORS = Object.freeze(['user', 'lead']);

const fail = (code, message) => {
  throw new CardToolError(code, message);
};

/** Миллисекунды ISO-времени; нераспознанное время - 0 (раньше любого настоящего). */
const timeOf = (value) => {
  const ms = Date.parse(value ?? '');
  return Number.isNaN(ms) ? 0 : ms;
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

/** Минуты оценки - колонка cards.estimate_min: целое >= 1 или null (дробные минуты не принимаются). */
const normalizeEstimateMinutes = (value) => {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 1) {
    throw new TypeError('estimateMinutes: целое число минут >= 1 или null');
  }
  return value;
};

/**
 * Оценка при создании карточки: complexity и estimateMinutes идут парой или не идут вовсе.
 * Одно поле без другого - ошибка: половина оценки всё равно считается «нет оценки»
 * (readEstimate требует полную пару), а молча потерять второе поле хуже явного отказа.
 * Явные null у обоих - осознанное «без оценки» (эпик, приёмка).
 */
const estimateFields = (params, label = 'create') => {
  const hasComplexity = params.complexity !== undefined;
  const hasMinutes = params.estimateMinutes !== undefined;
  if (hasComplexity !== hasMinutes) {
    throw new TypeError(label + ': complexity и estimateMinutes задаются парой (или оба null)');
  }
  return {
    complexity: hasComplexity ? normalizeComplexity(params.complexity) : null,
    estimateMin: hasMinutes ? normalizeEstimateMinutes(params.estimateMinutes) : null,
  };
};

/** Причина статуса: канон O.1 - release_block; v3-написание через дефис принимается как алиас. */
const normalizeStatusReason = (value) => {
  if (value === null || value === undefined) return null;
  const text = requireText(value, 'statusReason');
  const canonical = text === 'release-block' ? 'release_block' : text;
  if (!STATUS_REASONS.includes(canonical)) {
    fail(ERROR_CODES.INVALID_PATCH, 'statusReason «' + text + '» неизвестен (есть: ' + STATUS_REASONS.join(', ') + ')');
  }
  return canonical;
};

const assertStatus = (value) => {
  if (!CARD_STATUSES.includes(value)) {
    fail(ERROR_CODES.INVALID_STATUS, 'status «' + value + '» неизвестен (есть: ' + CARD_STATUSES.join(', ') + ')');
  }
  return value;
};

/**
 * k5992: done - не боковой статус, а завершение карточки. Владелец закрытия один:
 * flow_event (финальный этап) или card_move в Done с confirm; они двигают колонку,
 * пишут событие done один раз, закрывают замер и снимают worktree/lease.
 * card_change/card_status статус done не ставят - отказ до любых записей.
 */
const rejectDoneStatus = (tool) => {
  fail(ERROR_CODES.DONE_VIA_FLOW, tool + ': status «done» ставит только закрытие карточки - '
    + 'flow_event (approve/accept/pass текущего этапа) или card_move в Done с confirm: true');
};

const payloadOf = (event) => (isPlainObject(event?.payload) ? event.payload : null);

const compareOrder = (a, b) => (a.orderNo ?? Number.MAX_SAFE_INTEGER) - (b.orderNo ?? Number.MAX_SAFE_INTEGER);

/** Ключ, значение которого нельзя класть в журнал и ответ: secret.* и хэш data-токена (§6.8). */
const isSensitiveSetting = (key) => isSecretSetting(key) || key === 'access.tokenHash';

/**
 * Инструменты карточки над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system', rulesVersion?: string,
 *   agent?: string|null, root?: string|null}} params
 *   store - результат openStore; actor - кто вызывает (пишется в колонку events.actor);
 *   rulesVersion - версия набора правил мутации (колонка events.rules_version);
 *   agent - имя агента-исполнителя для колонки events.agent (обязательно при actor='agent');
 *   root - корень репозитория для сноса worktree/lease при переводе карточки в Done (k5904).
 */
export function createCardTools({
  store, actor = 'lead', rulesVersion = RULES_VERSION, agent = null, root = null,
} = {}) {
  if (!store || typeof store.cards?.get !== 'function' || typeof store.events?.append !== 'function'
    || typeof store.settings?.get !== 'function' || typeof store.columns?.list !== 'function') {
    throw new TypeError('createCardTools.store: нужен открытый store (openStore)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError('createCardTools.actor: один из ' + ACTORS.join(', '));
  requireText(rulesVersion, 'createCardTools.rulesVersion');
  if (agent !== null) requireText(agent, 'createCardTools.agent');
  if (actor === 'agent' && agent === null) {
    throw new TypeError('createCardTools.agent: для actor=agent имя агента обязательно');
  }
  if (root !== null && (typeof root !== 'string' || !root.trim())) {
    throw new TypeError('createCardTools.root: непустая строка или null');
  }

  /** k5904: при Done сервис сносит worktree+lease запущенных потоков карточки (ошибки не ломают Done). */
  const cleanupDoneWorktrees = (id, agentName) => {
    if (!root) return;
    try {
      cleanupCardWorktrees({ store, root, cardId: id, agent: agentName ?? null, actor });
    } catch { /* снос не должен откатывать закрытие карточки */ }
  };

  /* ---------- чтение ---------- */

  const requireCard = (id) => {
    requireText(id, 'id');
    const card = store.cards.get(id);
    if (!card) fail(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + id + '» не найдена');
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
    fail(ERROR_CODES.UNKNOWN_COLUMN, 'колонка «' + text + '» не найдена (есть: '
      + columns.map((c) => c.id + ' ' + c.title).join(', ') + ')');
  };

  const isDoneColumn = (column) => column.title.trim().toLowerCase() === DONE_TITLE;

  /** Завершение карточки: status done, агент и модель сняты, история назначений остаётся в событиях. */
  const donePatch = (ts) => ({
    status: 'done', statusReason: null, blockedReason: null, doneAt: ts, currentAgent: null, currentModel: null,
  });

  /**
   * k6005: уход из In Progress - слот пула свободен: агент и модель сняты, карточка ждёт
   * (в Triage - подвешена: работу вернули на разбор). История назначения - в событиях.
   */
  const releasedPatch = (status) => ({
    status, statusReason: null, blockedReason: null, currentAgent: null, currentModel: null,
  });

  const modelOf = (name) => (name ? store.agents.get(name)?.model ?? null : null);

  /** Строка карточки store в контракте инструмента: имена ответа прежние, значения - из колонок. */
  const toCard = (card) => {
    const column = store.columns.get(card.columnId);
    return {
      id: card.id,
      title: card.title,
      columnId: card.columnId,
      column: column ? column.title : null,
      type: card.type,
      priority: card.priority,
      note: card.note,
      status: card.status,
      statusReason: card.statusReason,
      tags: [...card.tags],
      complexity: card.complexity,
      estimateMinutes: card.estimateMin,
      agent: card.currentAgent,
      model: modelOf(card.currentAgent),
      release: card.releaseId,
      parent: card.parentId,
      orderNo: card.orderNo,
      prev: card.prevId,
      createdAt: card.createdAt,
      updatedAt: card.updatedAt,
      doneAt: card.doneAt,
    };
  };

  const BRIEF_FIELDS = Object.freeze([
    'id', 'title', 'columnId', 'column', 'type', 'priority', 'status', 'statusReason',
    'tags', 'complexity', 'estimateMinutes', 'agent', 'model', 'release', 'parent', 'orderNo',
  ]);
  const toBrief = (card) => {
    const full = toCard(card);
    return Object.fromEntries(BRIEF_FIELDS.map((key) => [key, full[key]]));
  };

  const eventSummary = (event) => {
    const payload = payloadOf(event);
    return {
      id: event.id,
      ts: event.ts,
      kind: event.kind,
      actor: event.actor,
      agent: event.agent,
      rulesVersion: event.rulesVersion,
      reason: payload?.reason ?? null,
    };
  };

  const siblingsOf = (parentId) => (parentId === null || parentId === undefined
    ? []
    : store.cards.listChildren(parentId));

  /* ---------- запись ---------- */

  /** Событие по реестру O.2: actor/rules_version - колонки, agent - имя агента (не актор). */
  const append = (kind, cardId, payload, { agentName = agent, ts } = {}) => store.events.append({
    kind,
    cardId,
    agent: agentName,
    actor,
    rulesVersion,
    payload,
    ...(ts ? { ts } : {}),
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
    const seen = new Set();
    let current = parentId;
    while (current) {
      if (current === id) fail(ERROR_CODES.PARENT_CYCLE, 'parent «' + parentId + '» - потомок карточки «' + id + '»');
      if (seen.has(current)) fail(ERROR_CODES.PARENT_CYCLE, 'цикл родителей у карточки «' + current + '»');
      seen.add(current);
      current = store.cards.get(current)?.parentId ?? null;
    }
  };

  /** Общая часть create и epicChildren: без своей транзакции (вызывающий уже открыл). */
  const createInTx = (params = {}, label = 'create') => {
    if (!isPlainObject(params)) throw new TypeError('create: объект параметров обязателен');
    const { title, column, type = null, priority = null, note = null, parent = null, orderNo = null } = params;
    requireText(title, 'create.title');
    const target = resolveColumn(column);
    let order = null;
    if (parent !== null) {
      requireCard(parent);
      const used = siblingsOf(parent).map((item) => item.orderNo).filter((value) => Number.isInteger(value));
      order = orderNo === null ? nextOrder(used) : requirePositiveInteger(orderNo, 'create.orderNo');
      if (used.includes(order)) fail(ERROR_CODES.ORDER_CONFLICT, 'ордер ' + order + ' у эпика «' + parent + '» уже занят');
    } else if (orderNo !== null) {
      order = requirePositiveInteger(orderNo, 'create.orderNo');
    }
    const estimate = estimateFields(params, label);
    // Жёсткое требование оценки вне колонки приёма (первой): в неё карточку кладут до разбора,
    // а Todo/Review/In Progress - это уже работа, и без оценки её не с чем сверять (guard).
    const intake = store.columns.list()[0];
    // k5954: board.intakeOpen=false закрывает приём - новые карточки в первой колонке не создаются.
    if (intake?.id === target.id && store.settings.get('board.intakeOpen', true) === false) {
      fail(ERROR_CODES.INTAKE_CLOSED, label + ': приём из Triage закрыт (board.intakeOpen=false) - открой приём или создай карточку вне колонки приёма с оценкой');
    }
    if (intake?.id !== target.id && estimate.complexity === null && estimate.estimateMin === null) {
      throw new TypeError(label + ': вне колонки приёма «' + intake.title + '» карточка создаётся с оценкой - передай complexity и estimateMinutes');
    }
    const id = nextCardId();
    const card = store.cards.create({
      id, columnId: target.id, title, type, priority, note, parentId: parent, orderNo: order,
      complexity: estimate.complexity, estimateMin: estimate.estimateMin,
    });
    const changes = { title: card.title, columnId: card.columnId };
    if (type !== null) changes.type = card.type;
    if (priority !== null) changes.priority = card.priority;
    if (note !== null) changes.note = card.note;
    if (parent !== null) changes.parentId = card.parentId;
    if (order !== null) changes.orderNo = card.orderNo;
    if (card.complexity !== null) changes.complexity = card.complexity;
    if (card.estimateMin !== null) changes.estimateMin = card.estimateMin;
    append(EVENT_KIND.cardCreated, id, { changes });
    return id;
  };

  const get = (id) => {
    const card = requireCard(id);
    return {
      ...toCard(card),
      comments: store.cards.listComments(id),
      children: siblingsOf(id)
        .sort((a, b) => compareOrder(a, b) || a.id.localeCompare(b.id))
        .map((child) => toBrief(child)),
      events: store.events.list({ cardId: id, limit: CARD_EVENTS_LIMIT }).map(eventSummary),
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
    return store.cards.list()
      .map((card) => ({ card, view: toCard(card) }))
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
      .map(({ card }) => toBrief(card));
  };

  const create = (params) => store.transaction(() => get(createInTx(params)));

  const canChange = (key, fallback) => store.settings.get(key, fallback) !== false;

  /** Права на настройки (§6.7): владелец всегда, lead - по инструкции владельца, агент - по свитчу. */
  const assertCanChangeSettings = (ownerInstruction) => {
    if (actor === 'user' || actor === 'system') return;
    if (actor === 'lead') {
      if (!canChange(LEAD_CAN_CHANGE_SETTINGS, true)) {
        fail(ERROR_CODES.SETTINGS_FORBIDDEN, 'оркестратор не меняет настройки: automation.leadCanChangeSettings=false (только setting_propose)');
      }
      if (!ownerInstruction) {
        fail(ERROR_CODES.NEEDS_OWNER_INSTRUCTION, 'нужна явная команда владельца: повтори с ownerInstruction (цитата или пересказ команды)');
      }
      return;
    }
    if (!canChange(AGENT_CANNOT_CHANGE_SETTINGS, true)) return;
    fail(ERROR_CODES.SETTINGS_FORBIDDEN, 'агент не меняет настройки: предложи изменение владельцу (automation.agentCannotChangeSettings=true)');
  };

  /** Единственный канал настроек: событие settings_change, а не поле патча карточки. */
  const settingChange = ({ key, value, ownerInstruction = null } = {}) => {
    requireText(key, 'settingChange.key');
    const instruction = ownerInstruction === null || ownerInstruction === undefined
      ? null
      : requireText(ownerInstruction, 'settingChange.ownerInstruction');
    assertCanChangeSettings(instruction);
    const deprecated = deprecatedSettingReason(key);
    if (deprecated) fail(ERROR_CODES.INVALID_SETTING, 'settingChange: ключ «' + key + '» устарел и не читается: ' + deprecated);
    return store.transaction(() => {
      const old = store.settings.get(key, null);
      let next;
      try {
        next = store.settings.set(key, value);
      } catch (error) {
        throw new CardToolError(ERROR_CODES.INVALID_SETTING, error.message);
      }
      const sensitive = isSensitiveSetting(key);
      append(EVENT_KIND.settingsChange, null, {
        key,
        old: sensitive ? REDACTED : old,
        new: sensitive ? REDACTED : next,
        ownerInstruction: instruction,
      });
      return { key, old: sensitive ? REDACTED : old, new: sensitive ? REDACTED : next, ownerInstruction: instruction };
    });
  };

  /** Патч карточки в колонки store: валидация полей и новые значения, без снимка всего состояния. */
  const cardPatch = (card, patch, options) => {
    const next = {};
    if (patch.title !== undefined) next.title = requireText(patch.title, 'update.title');
    if (patch.type !== undefined) next.type = patch.type;
    if (patch.priority !== undefined) next.priority = patch.priority;
    if (patch.note !== undefined) next.note = patch.note;
    if (patch.parent !== undefined) {
      if (patch.parent === null) next.parentId = null;
      else {
        requireCard(patch.parent);
        assertNoParentCycle(card.id, patch.parent);
        next.parentId = patch.parent;
      }
    }
    if (patch.orderNo !== undefined) {
      next.orderNo = patch.orderNo === null ? null : requirePositiveInteger(patch.orderNo, 'update.orderNo');
    }
    if (patch.tags !== undefined) next.tags = normalizeTags(patch.tags);
    if (patch.complexity !== undefined) next.complexity = normalizeComplexity(patch.complexity);
    if (patch.estimateMinutes !== undefined) next.estimateMin = normalizeEstimateMinutes(patch.estimateMinutes);
    if (patch.agent !== undefined) next.currentAgent = patch.agent === null ? null : requireText(patch.agent, 'update.agent');
    if (patch.release !== undefined) next.releaseId = patch.release === null ? null : requireText(patch.release, 'update.release');
    if (patch.prev !== undefined) {
      if (patch.prev === null) next.prevId = null;
      else {
        requireCard(patch.prev);
        if (patch.prev === card.id) fail(ERROR_CODES.ORDER_CONFLICT, 'prev не может быть самой карточкой');
        next.prevId = patch.prev;
      }
    }
    if (patch.status !== undefined) {
      if (patch.status === 'done') rejectDoneStatus('card_change');
      next.status = assertStatus(patch.status);
    }
    if (patch.statusReason !== undefined) next.statusReason = normalizeStatusReason(patch.statusReason);

    const effectiveParent = next.parentId !== undefined ? next.parentId : card.parentId;
    const effectivePrev = next.prevId !== undefined ? next.prevId : card.prevId;
    if (effectivePrev && effectiveParent) {
      const prevCard = requireCard(effectivePrev);
      if (prevCard.parentId !== effectiveParent) {
        fail(ERROR_CODES.ORDER_CONFLICT, 'prev «' + effectivePrev + '» не из эпика «' + effectiveParent + '»');
      }
    }
    const effectiveOrder = next.orderNo !== undefined ? next.orderNo : card.orderNo;
    if ((next.parentId !== undefined || next.orderNo !== undefined)
      && effectiveParent !== null && Number.isInteger(effectiveOrder)) {
      const clash = siblingsOf(effectiveParent)
        .find((item) => item.id !== card.id && item.orderNo === effectiveOrder);
      if (clash) {
        fail(ERROR_CODES.ORDER_CONFLICT, 'ордер ' + effectiveOrder + ' у эпика «' + effectiveParent + '» занят карточкой «' + clash.id + '»');
      }
    }
    const effectiveReason = next.statusReason !== undefined ? next.statusReason : card.statusReason;
    const dangerous = next.statusReason === 'release_block'
      || (next.status !== undefined && effectiveReason === 'release_block');
    if (dangerous && options?.confirm !== true) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, 'release_block требует confirm: true (карточка «' + card.id + '»)');
    }
    return next;
  };

  const update = (id, patch = {}, options = {}) => {
    const card = requireCard(id);
    if (!isPlainObject(patch)) fail(ERROR_CODES.INVALID_PATCH, 'update.patch: объект обязателен');
    const keys = Object.keys(patch);
    if (!keys.length) fail(ERROR_CODES.INVALID_PATCH, 'update.patch: пустой патч');
    if (keys.includes(SETTINGS_PATCH_KEY)) {
      fail(ERROR_CODES.INVALID_PATCH, 'update.settings убран: настройки меняет settingChange (setting_change) по свитчам automation.*');
    }
    const unknown = keys.filter((key) => !PATCH_FIELDS.includes(key));
    if (unknown.length) fail(ERROR_CODES.INVALID_PATCH, 'update.patch: неизвестные поля: ' + unknown.join(', '));
    const storePatch = cardPatch(card, patch, options);
    if (!Object.keys(storePatch).length) fail(ERROR_CODES.INVALID_PATCH, 'update.patch: нет изменяемых полей');
    return store.transaction(() => {
      store.cards.update(id, storePatch);
      append(EVENT_KIND.cardUpdated, id, { changes: storePatch });
      // k6006: смена бокового статуса - отдельное событие журнала, а не только дифф card_updated:
      // пауза/возобновление из панели идёт через card_change и должно быть видно в журнале.
      if (storePatch.status !== undefined && storePatch.status !== card.status) {
        append(EVENT_KIND.statusChange, id, {
          from: card.status,
          to: storePatch.status,
          reason: storePatch.statusReason !== undefined ? storePatch.statusReason : card.statusReason,
        });
      }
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
        author: agent ?? actor,
        source: actor === 'user' ? 'human' : 'agent',
        text,
        requiresAck,
      });
      // requires_ack - колонка card_comments (источник правды); поле payload - контракт O.2.
      append(EVENT_KIND.commentAdded, id, { commentId: created.id, requiresAck });
      return created;
    });
  };

  const ack = (id, commentId, options = {}) => {
    requireCard(id);
    requireText(commentId, 'ack.commentId');
    const target = store.cards.listComments(id).find((item) => item.id === commentId);
    if (!target) fail(ERROR_CODES.COMMENT_NOT_FOUND, 'комментарий «' + commentId + '» у карточки «' + id + '» не найден');
    const agentName = requireText(options?.agent ?? agent ?? actor, 'ack.agent');
    return store.transaction(() => {
      const before = store.cards.listAcks(commentId).length;
      const acks = store.cards.ackComment(commentId, agentName);
      if (acks.length > before) append(EVENT_KIND.commentAck, id, { commentId, agent: agentName }, { agentName });
      return { commentId, agent: agentName, acks };
    });
  };

  /** k6004: overridePrev - только boolean и только для user/lead; иначе отказ до любых записей. */
  const overridePrevOf = (options) => {
    if (options?.overridePrev === undefined) return false;
    if (typeof options.overridePrev !== 'boolean') throw new TypeError('move.overridePrev: boolean');
    if (options.overridePrev && !canOverridePrev(actor)) {
      fail(ERROR_CODES.MANUAL_OVERRIDE_FORBIDDEN, 'overridePrev: только актор user|lead, не «' + actor + '»');
    }
    return options.overridePrev;
  };

  /**
   * k6007: возврат в Triage требует комментария с причиной после последнего старта или
   * перехода карточки: старый комментарий из прошлого захода новый возврат не объясняет.
   * Сравнение по времени, равенство считаю свежим - переход и комментарий в одну
   * миллисекунду не разделить, а ложный отказ мешал бы работе.
   */
  const assertTriageComment = (card) => {
    const since = TRIAGE_RETURN_BASELINE_KINDS
      .flatMap((kind) => store.events.list({ cardId: card.id, kind, limit: 1 }))
      .map((event) => event.ts)
      .reduce((latest, ts) => (timeOf(ts) > timeOf(latest) ? ts : latest), card.createdAt);
    const fresh = store.cards.listComments(card.id).some((item) => timeOf(item.createdAt) >= timeOf(since));
    if (!fresh) {
      fail(ERROR_CODES.TRIAGE_COMMENT_REQUIRED,
        'карточка «' + card.id + '» возвращается в Triage без комментария с причиной: с '
        + since + ' (последний старт/переход или создание) комментариев нет - напиши причину '
        + '(декомпозиция / информация / вопрос владельцу) card_comment и повтори card_move');
    }
  };

  const move = (id, column, reason, options = {}) => {
    const overridePrev = overridePrevOf(options);
    const card = requireCard(id);
    const target = resolveColumn(column);
    const text = requireText(reason, 'move.reason');
    if (isDoneColumn(target) && options?.confirm !== true) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, 'перемещение в Done требует confirm: true (карточка «' + id + '»)');
    }
    // k6004: override без смены колонки - явное подтверждение обхода ожидания prev на месте.
    if (card.columnId === target.id) {
      if (!overridePrev) return get(id);
      store.transaction(() => {
        appendManualOverride({ store, cardId: id, from: card.columnId, to: target.id, actor, agent, rulesVersion });
      });
      return get(id);
    }
    // k6007: возврат в Triage - только с причиной в комментарии карточки.
    if (columnIs(target, TRIAGE_ALIASES)) assertTriageComment(card);
    const fromColumn = store.columns.get(card.columnId) ?? { id: card.columnId, title: '' };
    const done = isDoneColumn(target);
    // k6005: уход из In Progress освобождает слот пула - этап сдан или работу вернули.
    const leavesInProgress = !done
      && columnIs(fromColumn, IN_PROGRESS_ALIASES) && !columnIs(target, IN_PROGRESS_ALIASES);
    const nextStatus = leavesInProgress ? (columnIs(target, TRIAGE_ALIASES) ? 'suspended' : 'waiting') : null;
    const moved = store.transaction(() => {
      const ts = new Date().toISOString();
      store.cards.move(id, target.id);
      // Карточка в Done завершена: status done, агент/модель сняты (история - в событиях spawn_assigned).
      if (done) {
        store.cards.update(id, donePatch(ts));
        closeCardMeasurements(store, id, ts);
      } else if (nextStatus) {
        store.cards.update(id, releasedPatch(nextStatus));
        closeCardMeasurements(store, id, ts);
      }
      store.events.columnMove({
        cardId: id, from: card.columnId, to: target.id, reason: text, agent, actor, rulesVersion, ts,
      });
      append(EVENT_KIND.manualMove, id, { from: card.columnId, to: target.id, reason: text, actor }, { ts });
      // Реплей (§O.7) видит ручной перенос как flow_transition с event=manual_move и to=колонка.
      append(EVENT_KIND.flowTransition, id, {
        from: card.columnId, to: target.id, event: 'manual_move', reason: text, actor,
        preset: presetNameFor(card, store.settings.all()),
      }, { ts });
      // Боковой статус меняется тем же переносом: факт в журнале, а не только в колонке cards.
      if (nextStatus && card.status !== nextStatus) {
        append(EVENT_KIND.statusChange, id, { from: card.status, to: nextStatus, reason: null }, { ts });
      }
      // k5907: закрытие карточки фиксируется событием done (цепочка событий полная, без обходов).
      if (done) append(EVENT_KIND.done, id, {}, { ts });
      // k6004: override после column_enter - spawn учитывает его до следующего входа в колонку.
      if (overridePrev) {
        appendManualOverride({ store, cardId: id, from: card.columnId, to: target.id, actor, agent, rulesVersion, ts });
      }
      return get(id);
    });
    if (done) cleanupDoneWorktrees(id, card.currentAgent);
    return moved;
  };

  const status = (id, value, reason = null, options = {}) => {
    const card = requireCard(id);
    assertStatus(value);
    if (value === 'done') rejectDoneStatus('card_status');
    const text = reason === null || reason === undefined ? null : normalizeStatusReason(reason);
    if (text === 'release_block' && options?.confirm !== true) {
      fail(ERROR_CODES.CONFIRM_REQUIRED, 'release_block требует confirm: true (карточка «' + id + '»)');
    }
    return store.transaction(() => {
      store.cards.setStatus(id, value, text);
      append(EVENT_KIND.statusChange, id, { from: card.status, to: value, reason: text });
      return get(id);
    });
  };

  const epicChildren = (parent, children) => {
    requireCard(parent);
    if (!Array.isArray(children) || !children.length) {
      throw new TypeError('epicChildren.children: непустой массив [{ title, orderNo? }] обязателен');
    }
    return store.transaction(() => {
      const used = siblingsOf(parent).map((item) => item.orderNo).filter((value) => Number.isInteger(value));
      let next = used.length ? Math.max(...used) : 0;
      const ids = [];
      for (const child of children) {
        if (!isPlainObject(child)) throw new TypeError('epicChildren.children[]: объект { title, orderNo?, complexity?, estimateMinutes? } обязателен');
        requireText(child.title, 'epicChildren.children[].title');
        const order = child.orderNo === undefined ? next + 1 : requirePositiveInteger(child.orderNo, 'epicChildren.children[].orderNo');
        if (used.includes(order)) fail(ERROR_CODES.ORDER_CONFLICT, 'ордер ' + order + ' у эпика «' + parent + '» уже занят');
        used.push(order);
        next = Math.max(next, order);
        ids.push(createInTx({
          title: child.title, parent, orderNo: order,
          complexity: child.complexity, estimateMinutes: child.estimateMinutes,
        }, 'epicChildren.children[]'));
      }
      return ids.map((childId) => get(childId));
    });
  };

  const epicStack = (parent) => {
    requireCard(parent);
    return siblingsOf(parent)
      .sort((a, b) => compareOrder(a, b) || a.id.localeCompare(b.id))
      .map((card) => toBrief(card));
  };

  /** ids перестановки: непустые уникальные id, все - дети эпика, и ни один ребёнок не пропущен. */
  const requireReorderIds = (parent, ids) => {
    if (!Array.isArray(ids) || !ids.length) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'epic_reorder.ids: непустой массив id обязателен');
    }
    const seen = new Set();
    for (const id of ids) {
      if (typeof id !== 'string' || !id.trim()) {
        fail(ERROR_CODES.INVALID_ARGUMENT, 'epic_reorder.ids[]: непустая строка обязательна');
      }
      if (seen.has(id)) fail(ERROR_CODES.INVALID_ARGUMENT, 'epic_reorder.ids: «' + id + '» повторяется');
      seen.add(id);
    }
    const children = siblingsOf(parent);
    for (const id of ids) {
      if (!store.cards.get(id)) fail(ERROR_CODES.CARD_NOT_FOUND, 'карточка «' + id + '» не найдена');
      if (!children.some((child) => child.id === id)) {
        fail(ERROR_CODES.EPIC_MISMATCH, 'карточка «' + id + '» не ребёнок эпика «' + parent + '»');
      }
    }
    const missing = children.filter((child) => !seen.has(child.id)).map((child) => child.id);
    if (missing.length) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'epic_reorder.ids: не хватает детей эпика: ' + missing.join(', '));
    }
    return ids;
  };

  /**
   * Переупорядочивание детей эпика: ids - полная перестановка, orderNo = позиция (1..N).
   * O.2 знает это действие как order_changed (parentId, order [{id, orderNo}]); actor и
   * rulesVersion пишутся колонками события. Права: владелец и оркестратор.
   */
  const epicReorder = (params = {}) => {
    if (!isPlainObject(params)) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'epic_reorder: аргументы - объект { parent, ids }');
    }
    const { parent, ids } = params;
    if (!EPIC_REORDER_ACTORS.includes(actor)) {
      fail(ERROR_CODES.INVALID_ARGUMENT,
        'epic_reorder: меняет ' + EPIC_REORDER_ACTORS.join('/') + ', актор «' + actor + '» не может');
    }
    if (typeof parent !== 'string' || !parent.trim()) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'epic_reorder.parent: непустая строка обязательна');
    }
    requireCard(parent);
    const order = requireReorderIds(parent, ids);
    return store.transaction(() => {
      // Уникальный индекс (parent_id, order_no) проверяется каждым UPDATE: перестановка 1<->2
      // иначе падает на промежуточном состоянии, поэтому сначала снимаем ордера, потом раскладываем.
      for (const child of siblingsOf(parent)) store.cards.update(child.id, { orderNo: null });
      order.forEach((id, index) => store.cards.update(id, { orderNo: index + 1 }));
      append(EVENT_KIND.orderChanged, parent, {
        parentId: parent,
        order: order.map((id, index) => ({ id, orderNo: index + 1 })),
      });
      return epicStack(parent);
    });
  };

  return Object.freeze({
    find, get, create, update, comment, ack, move, status, settingChange, epicChildren, epicStack, epicReorder,
  });
}
