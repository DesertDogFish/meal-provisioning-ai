// k5770: хост-роуты панели оркестратора (D1/D2, §L.3) - fetch-граница connection поверх store.
//
// Панель не пишет SQL и не знает схемы БД: чтения идут через репозитории store, мутации -
// через ТЕ ЖЕ инструменты, что зовёт оркестратор из чата (card_move/card_comment/card_change/
// card_ack/flow_event, §16.4). Поэтому актор мутации задаётся вызывающим: index.js передаёт
// createCardTools({ actor: 'user' }).
// Зависимости приходят параметрами (connection, store, tools) - сервис проверяется фейком.
import { needsOwner } from '../flow-engine/engine.mjs';
import { FLOW_EVENT, flowForCard, restoreState } from '../flow-runner.mjs';
import { SCHEMA_VERSION } from '../store/db.mjs';
import { CardToolError } from '../tools/cards.mjs';
import { createFlowTools } from '../tools/flow.mjs';

/** Префикс клиентских роутов плагина (его же ждёт панель из provisions/orchestrator-panel-app). */
export const PANEL_BASE = '/api/orchestrator';

/** Окно последних событий карточки в ответе: журнал безграничный, панели нужен хвост. */
export const CARD_EVENT_WINDOW = 20;

/** Лимит тела запроса: панель шлёт маленькие JSON-команды. */
export const MAX_BODY_BYTES = 64 * 1024;

/** Лимит комментария - App J #15 (текст 1..2000). */
export const COMMENT_MAX_LENGTH = 2000;

/** Окно журнала флоу для реплея этапа: тот же предел, что у flow_event (JOURNAL_LIMIT). */
export const FLOW_JOURNAL_LIMIT = 1000;

/** Коды ошибок самой границы; коды инструментов (CardToolError) проходят как есть. */
export const PANEL_ERROR_CODES = Object.freeze({
  INVALID_JSON: 'INVALID_JSON',
  INVALID_BODY: 'INVALID_BODY',
  BODY_TOO_LARGE: 'BODY_TOO_LARGE',
  MISSING_FIELD: 'MISSING_FIELD',
  COMMENT_TOO_LONG: 'COMMENT_TOO_LONG',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  CROSS_ORIGIN: 'CROSS_ORIGIN',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  INTERNAL: 'INTERNAL',
});

/** Роуты среза: имя обработчика -> метод и путь (порядок - порядок регистрации). */
export const PANEL_ROUTES = Object.freeze([
  Object.freeze({ name: 'health', method: 'GET', path: PANEL_BASE + '/health' }),
  Object.freeze({ name: 'board', method: 'GET', path: PANEL_BASE + '/board' }),
  Object.freeze({ name: 'card', method: 'GET', path: PANEL_BASE + '/card' }),
  Object.freeze({ name: 'move', method: 'POST', path: PANEL_BASE + '/card/move' }),
  Object.freeze({ name: 'comment', method: 'POST', path: PANEL_BASE + '/card/comment' }),
  Object.freeze({ name: 'change', method: 'POST', path: PANEL_BASE + '/card/change' }),
  Object.freeze({ name: 'ack', method: 'POST', path: PANEL_BASE + '/card/ack' }),
  Object.freeze({ name: 'flowEvent', method: 'POST', path: PANEL_BASE + '/flow/event' }),
]);

/** Ожидаемый отказ роута: HTTP-код и машинный код в конверте, без throw наружу. */
export class PanelHttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'PanelHttpError';
    this.status = status;
    this.code = code;
  }
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** JSON-ответ роута: одинаковые заголовки у успеха и ошибки, кэш запрещён. */
function json(status, value) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** Конверт ошибки - единственная форма отказа (клиент разбирает ok/code/message). */
const failure = (code, message) => ({ ok: false, code, message });

/**
 * Ошибка -> HTTP-ответ. CardToolError сохраняет свой код (404 только для «не найдено»),
 * TypeError инструментов - неверный вход, остальное - 500 с логом, но без throw.
 */
function errorResponse(error) {
  if (error instanceof PanelHttpError) return json(error.status, failure(error.code, error.message));
  if (error instanceof CardToolError) {
    const notFound = error.code === 'CARD_NOT_FOUND' || error.code === 'COMMENT_NOT_FOUND';
    return json(notFound ? 404 : 400, failure(error.code, error.message));
  }
  if (error instanceof TypeError) return json(400, failure(PANEL_ERROR_CODES.INVALID_ARGUMENT, error.message));
  console.error('orchestrator panel route:', error);
  return json(500, failure(PANEL_ERROR_CODES.INTERNAL, String(error?.message ?? error)));
}

/** Обработчик роута: любое исключение превращается в конверт, наружу throw не выходит. */
function withErrors(handler) {
  return async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** URL запроса без зависимости от полного адреса: в тестах хост фиктивный. */
const urlOf = (request) => new URL(request.url, 'http://orchestrator.local');

/** Тело POST - JSON-объект; битый JSON и не-объект различаются кодами. */
async function readJsonBody(request) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    throw new PanelHttpError(413, PANEL_ERROR_CODES.BODY_TOO_LARGE, 'тело запроса больше ' + MAX_BODY_BYTES + ' байт');
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_JSON, 'тело запроса - не JSON');
  }
  if (!isPlainObject(value)) {
    throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_BODY, 'тело запроса должно быть JSON-объектом');
  }
  return value;
}

/** Обязательное непустое строковое поле тела. */
function field(body, name) {
  const value = body[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, name + ': непустая строка обязательна');
  }
  return value;
}

/** POST с чужого origin отклоняется до чтения тела (как в доноре): cookie-сессия не должна работать на чужую страницу. */
function assertSameOrigin(request) {
  const origin = request.headers.get('origin');
  if (origin === null) return;
  const host = request.headers.get('host') ?? urlOf(request).host;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    originHost = '';
  }
  if (originHost !== host) {
    throw new PanelHttpError(403, PANEL_ERROR_CODES.CROSS_ORIGIN, 'запрос с чужого origin отклонён');
  }
}

/** Состояние флоу карточки для кнопок этапа: этап, доступные переходы и кто принимает решение. */
function flowView(store, cardId) {
  const card = store.cards.get(cardId);
  const flow = flowForCard(card, store.settings.all());
  const journal = store.events.list({ cardId, kind: FLOW_EVENT, limit: FLOW_JOURNAL_LIMIT });
  const state = restoreState(flow, journal, card);
  const transitions = Object.keys(flow.stages[state.stage]?.transitions ?? {})
    .filter((name) => name !== 'default' && name !== 'block');
  return { stage: state.stage, owner: needsOwner(flow, state), transitions };
}

/**
 * Обработчики роутов поверх store и card tools.
 * @param {(request: Request) => {store: object, tools: object}} resolve - store/tools для каждого запроса:
 *   панель без сессии выбирает проект по workspaceId из URL.
 */
function createHandlers(resolve) {
  const cardCount = (store) => store.cards.list().length;

  const health = (request) => {
    const { store } = resolve(request);
    return json(200, { ok: true, schemaVersion: SCHEMA_VERSION, cards: cardCount(store) });
  };

  /**
   * Доска целиком: колонки со счётчиками и краткие карточки tools.find.
   * limit = число карточек, чтобы find не обрезал доску молча (у него дефолт 50).
   */
  const board = (request) => {
    const { store, tools } = resolve(request);
    const total = cardCount(store);
    return json(200, {
      columns: store.columns.list().map((column) => ({
        id: column.id,
        title: column.title,
        position: column.position,
        wipLimit: column.wipLimit,
        cards: store.cards.countByColumn(column.id),
      })),
      cards: tools.find({ limit: Math.max(1, total) }),
    });
  };

  /** Карточка + комментарии с ack + этап флоу + хвост событий (tools.get уже отдаёт комментарии и журнал). */
  const card = (request) => {
    const { store, tools } = resolve(request);
    const id = urlOf(request).searchParams.get('id');
    if (id === null || id.trim() === '') {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'id: параметр запроса обязателен');
    }
    const full = tools.get(id);
    const comments = full.comments.map((comment) => ({ ...comment, acks: store.cards.listAcks(comment.id) }));
    return json(200, {
      ...full, comments, flow: flowView(store, id), events: full.events.slice(0, CARD_EVENT_WINDOW),
    });
  };

  /** Перенос - тот же путь, что card_move: tools.move пишет manual_move/flow_transition от актора tools. */
  const move = async (request) => {
    const { tools } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'id');
    const columnId = field(body, 'columnId');
    const reason = body.reason === undefined ? 'panel' : field(body, 'reason');
    const card = tools.move(id, columnId, reason, { confirm: body.confirm === true });
    return json(200, { ok: true, card });
  };

  /** Комментарий - тот же путь, что card_comment: tools.comment пишет comment_added. */
  const comment = async (request) => {
    const { tools } = resolve(request)
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'id');
    const content = field(body, 'content');
    if (content.length > COMMENT_MAX_LENGTH) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.COMMENT_TOO_LONG, 'комментарий длиннее ' + COMMENT_MAX_LENGTH + ' символов');
    }
    return json(200, { ok: true, comment: tools.comment(id, content) });
  };

  /** Правка полей - тот же путь, что card_change: tools.update пишет card_updated от актора user. */
  const change = async (request) => {
    const { tools } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'id');
    if (!isPlainObject(body.patch)) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'patch: объект изменений обязателен');
    }
    return json(200, { ok: true, card: tools.update(id, body.patch) });
  };

  /** Подтверждение прочтения - тот же путь, что card_ack: tools.ack пишет comment_ack. */
  const ack = async (request) => {
    const { tools } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'id');
    const commentId = field(body, 'commentId');
    return json(200, { ok: true, ack: tools.ack(id, commentId) });
  };

  /**
   * Переход этапа - тот же инструмент, что flow_event из чата. Панель собирает его из
   * того же store, что и card tools: index.js передаёт в resolve только card tools.
   */
  const flowEvent = async (request) => {
    const { store } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const card = field(body, 'card');
    const event = field(body, 'event');
    const decision = body.decision;
    if (decision !== undefined && typeof decision !== 'boolean') {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, 'decision: true или false');
    }
    const result = createFlowTools({ store, actor: 'user' }).flowEvent({ card, event, decision });
    return json(200, result);
  };

  return { health, board, card, move, comment, change, ack, flowEvent };
}

/** Проверка зависимостей до регистрации: ошибка называет параметр, а не падает в роуте. */
function assertDeps({ connection, store, tools }) {
  if (!connection || typeof connection.fetch?.register !== 'function') {
    throw new TypeError('registerPanelRoutes.connection: нужен connection.fetch.register');
  }
  const storeReady = store && ['cards', 'columns'].every((name) => typeof store[name]?.list === 'function')
    && typeof store.cards.get === 'function' && typeof store.cards.countByColumn === 'function'
    && typeof store.cards.listAcks === 'function';
  if (!storeReady) throw new TypeError('registerPanelRoutes.store: нужен открытый store (openStore)');
  const toolsReady = ['find', 'get', 'move', 'comment', 'update', 'ack'].every((name) => typeof tools?.[name] === 'function');
  if (!toolsReady) throw new TypeError('registerPanelRoutes.tools: нужны card tools (find/get/move/comment/update/ack)');
}

/**
 * Зарегистрировать fetch-роуты панели.
 * Возвращает массив disposer'ов (по одному на роут) - регистрировать только внутри ctx.effect,
 * иначе reload профиля удвоит роуты.
 *
 * @param {{connection: object, store?: object, tools?: object, resolve?: Function}} options
 *   connection - ctx.connection (fetch.register); store - openStore; tools - createCardTools;
 *   resolve - функция запроса -> {store, tools} для панели без сессии (проект из workspaceId).
 * @returns {Array<() => void>} disposer'ы регистраций.
 */
export function registerPanelRoutes({ connection, store, tools, resolve } = {}) {
  if (resolve === undefined) assertDeps({ connection, store, tools });
  else if (typeof resolve !== 'function') {
    throw new TypeError('registerPanelRoutes.resolve: нужна функция (request) => {store, tools}');
  }
  const handlers = createHandlers(resolve === undefined ? () => ({ store, tools }) : resolve);
  return PANEL_ROUTES.map((route) => connection.fetch.register({
    path: route.path,
    methods: [route.method],
    requestBody: 'buffered',
    fetch: withErrors(async (request) => {
      if (request.method !== route.method) {
        throw new PanelHttpError(405, PANEL_ERROR_CODES.METHOD_NOT_ALLOWED, 'метод ' + request.method + ' не поддерживается: нужен ' + route.method);
      }
      return handlers[route.name](request);
    }),
  }));
}
