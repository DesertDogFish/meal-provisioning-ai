// k5770: хост-роуты панели оркестратора (D1-D3, §L.3) - fetch-граница connection поверх store.
//
// Панель не пишет SQL и не знает схемы БД: чтения идут через репозитории store, мутации -
// через ТЕ ЖЕ инструменты, что зовёт оркестратор из чата (card_move/card_comment/card_change/
// card_ack/flow_event, §16.4). Поэтому актор мутации задаётся вызывающим: index.js передаёт
// createCardTools({ actor: 'user' }).
// Зависимости приходят параметрами (connection, store, tools) - сервис проверяется фейком.
import { exec, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { boardCalibration, cardTime, columnTime, measurementsByCard } from '../board-time.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { needsOwner, stageByColumn } from '../flow-engine/engine.mjs';
import { flowForCard } from '../flow-runner.mjs';
import { createManualProvider } from '../git-provider/manual.mjs';
import { withProjectRoot } from '../guard/context.mjs';
import { readLiveAgentsSnapshot } from '../live-agents-snapshot.mjs';
import { DEFAULT_WINDOW, backtestStats, calibrateCoefficients, calibrationWindowOf, predictFor } from '../guard/lib/estimate-calibration.mjs';
import { collectSettings } from '../guard/lib/process-settings.mjs';
import { AttachmentError, createAttachmentsRepository } from '../store/attachments.mjs';
import { ATTACHMENT_MAX_BYTES } from '../store/cards.mjs';
import { SCHEMA_VERSION } from '../store/db.mjs';
import { ReleaseStoreError, createReleasesRepository } from '../store/releases.mjs';
import { createAttachmentTools } from '../tools/attachments.mjs';
import { BriefToolError, createBriefTools } from '../tools/briefs.mjs';
import { CardToolError } from '../tools/cards.mjs';
import { ExperimentToolError, createExperimentTools } from '../tools/experiments.mjs';
import { ImprovementToolError } from '../tools/improvements.mjs';
import { createFlowTools } from '../tools/flow.mjs';
import { MetricToolError, createMetricTools } from '../tools/metrics.mjs';
import { NotificationToolError, createNotificationTools } from '../tools/notifications.mjs';
import { PoolToolError, createPoolTools } from '../tools/pool.mjs';
import { ReleaseToolError, createReleaseTools } from '../tools/releases.mjs';
import { SettingToolError, createSettingTools } from '../tools/settings.mjs';
import { SoulToolError, createSoulTools } from '../tools/soul.mjs';
import { SpawnToolError, createSpawnTools } from '../tools/spawn.mjs';
import { injectBudgetStatus } from './inject-source.mjs';
import {
  improvementsArchiveView, improvementsCandidatesView, improvementsInjectView, improvementsSignalsView,
} from './improvements-panel.mjs';
import { segmentSummary, workMinutes } from '../measurement-segments.mjs';
import { derivedMetrics } from './derived-metrics.mjs';

/** Префикс клиентских роутов плагина (его же ждёт панель @local/dsh-orchestrator из client-src). */
export const PANEL_BASE = '/api/orchestrator';

/** Окно последних событий карточки в ответе: журнал безграничный, панели нужен хвост. */
export const CARD_EVENT_WINDOW = 20;

/** Лимит тела запроса: панель шлёт маленькие JSON-команды. */
export const MAX_BODY_BYTES = 64 * 1024;

/** Лимит тела attach: base64 от лимита вложения store плюс запас на id, имя и JSON. */
export const MAX_ATTACH_BODY_BYTES = 4 * Math.ceil(ATTACHMENT_MAX_BYTES / 3) + 8 * 1024;

/** Лимит комментария - App J #15 (текст 1..2000). */
export const COMMENT_MAX_LENGTH = 2000;

/** Окно журнала флоу для реплея этапа: тот же предел, что у flow_event (JOURNAL_LIMIT). */
export const FLOW_JOURNAL_LIMIT = 1000;

/** Страница агентов и предел поиска: ответ не раздувается, клиент листает курсором. */
export const AGENT_PAGE_LIMIT = 50;
export const SEARCH_MAX_RESULTS = 50;

/** Окно истории экспериментов в ответе списка: журнал петли, а не весь журнал событий. */
export const EXPERIMENT_HISTORY_LIMIT = 200;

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
  Object.freeze({ name: 'brief', method: 'GET', path: PANEL_BASE + '/card/brief' }),
  Object.freeze({ name: 'briefs', method: 'GET', path: PANEL_BASE + '/card/briefs' }),
  Object.freeze({ name: 'measures', method: 'GET', path: PANEL_BASE + '/card/measures' }),
  Object.freeze({ name: 'move', method: 'POST', path: PANEL_BASE + '/card/move' }),
  Object.freeze({ name: 'comment', method: 'POST', path: PANEL_BASE + '/card/comment' }),
  Object.freeze({ name: 'change', method: 'POST', path: PANEL_BASE + '/card/change' }),
  Object.freeze({ name: 'ack', method: 'POST', path: PANEL_BASE + '/card/ack' }),
  Object.freeze({ name: 'attach', method: 'POST', path: PANEL_BASE + '/card/attach' }),
  Object.freeze({ name: 'detach', method: 'POST', path: PANEL_BASE + '/card/detach' }),
  Object.freeze({ name: 'attachment', method: 'GET', path: PANEL_BASE + '/card/attachment' }),
  Object.freeze({ name: 'flowEvent', method: 'POST', path: PANEL_BASE + '/flow/event' }),
  Object.freeze({ name: 'metrics', method: 'GET', path: PANEL_BASE + '/metrics' }),
  Object.freeze({ name: 'journal', method: 'GET', path: PANEL_BASE + '/journal' }),
  Object.freeze({ name: 'settings', method: 'GET', path: PANEL_BASE + '/settings' }),
  Object.freeze({ name: 'settingsChange', method: 'POST', path: PANEL_BASE + '/settings/change' }),
  Object.freeze({ name: 'soul', method: 'GET', path: PANEL_BASE + '/soul' }),
  Object.freeze({ name: 'soulInsert', method: 'POST', path: PANEL_BASE + '/soul/insert' }),
  Object.freeze({ name: 'soulRemove', method: 'POST', path: PANEL_BASE + '/soul/remove' }),
  Object.freeze({ name: 'soulSet', method: 'POST', path: PANEL_BASE + '/soul/set' }),
  Object.freeze({ name: 'soulRestore', method: 'POST', path: PANEL_BASE + '/soul/restore' }),
  // §5A.16: инструменты, которых ждут экраны агентов, релизов, экспериментов и поиска.
  Object.freeze({ name: 'agentStatus', method: 'GET', path: PANEL_BASE + '/agents' }),
  Object.freeze({ name: 'agentPing', method: 'POST', path: PANEL_BASE + '/agents/ping' }),
  Object.freeze({ name: 'agentStop', method: 'POST', path: PANEL_BASE + '/agents/stop' }),
  Object.freeze({ name: 'agentHandover', method: 'POST', path: PANEL_BASE + '/agents/handover' }),
  Object.freeze({ name: 'agentRetire', method: 'POST', path: PANEL_BASE + '/agents/retire' }),
  // k5935: подвкладка «Пул» экрана «Агенты» - доступность моделей и ручная проба.
  Object.freeze({ name: 'pool', method: 'GET', path: PANEL_BASE + '/pool' }),
  Object.freeze({ name: 'poolProbe', method: 'POST', path: PANEL_BASE + '/pool/probe' }),
  Object.freeze({ name: 'releaseList', method: 'GET', path: PANEL_BASE + '/releases' }),
  Object.freeze({ name: 'releaseShow', method: 'GET', path: PANEL_BASE + '/releases/show' }),
  Object.freeze({ name: 'releaseScope', method: 'POST', path: PANEL_BASE + '/releases/scope' }),
  Object.freeze({ name: 'releaseChecks', method: 'POST', path: PANEL_BASE + '/releases/checks' }),
  Object.freeze({ name: 'releasePush', method: 'POST', path: PANEL_BASE + '/releases/push' }),
  Object.freeze({ name: 'releaseBlock', method: 'POST', path: PANEL_BASE + '/releases/block' }),
  Object.freeze({ name: 'releaseCancel', method: 'POST', path: PANEL_BASE + '/releases/cancel' }),
  Object.freeze({ name: 'experimentList', method: 'GET', path: PANEL_BASE + '/experiments' }),
  Object.freeze({ name: 'experimentStart', method: 'POST', path: PANEL_BASE + '/experiments/start' }),
  Object.freeze({ name: 'experimentStop', method: 'POST', path: PANEL_BASE + '/experiments/stop' }),
  Object.freeze({ name: 'search', method: 'GET', path: PANEL_BASE + '/search' }),
  // S8: центр уведомлений - имена те же, что ждёт экран (NOTIFICATION_ROUTES).
  Object.freeze({ name: 'notifications', method: 'GET', path: PANEL_BASE + '/notifications' }),
  Object.freeze({ name: 'notificationAck', method: 'POST', path: PANEL_BASE + '/notifications/ack' }),
  Object.freeze({ name: 'notificationsAck', method: 'POST', path: PANEL_BASE + '/notifications/ack-all' }),
  // k5897: экран улучшений §15.6 - сигналы с числами, кандидаты, активный инжект, архив.
  Object.freeze({ name: 'improvementSignals', method: 'GET', path: PANEL_BASE + '/improvements/signals' }),
  Object.freeze({ name: 'improvementCandidates', method: 'GET', path: PANEL_BASE + '/improvements/candidates' }),
  Object.freeze({ name: 'improvementInject', method: 'GET', path: PANEL_BASE + '/improvements/inject' }),
  Object.freeze({ name: 'improvementArchive', method: 'GET', path: PANEL_BASE + '/improvements/archive' }),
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

/** HTTP-код отказа инструмента: права - 403, missing-версия Соула - 404, остальное - 400. */
const TOOL_ERROR_STATUS = Object.freeze({
  SETTINGS_FORBIDDEN: 403,
  SOUL_FORBIDDEN: 403,
  VERSION_NOT_FOUND: 404,
});

/**
 * Ошибка -> HTTP-ответ. CardToolError и AttachmentError сохраняют свой код (404 только для
 * «не найдено», 413 - слишком большое вложение), TypeError инструментов - неверный вход,
 * остальное - 500 с логом, но без throw.
 */
function errorResponse(error) {
  if (error instanceof PanelHttpError) return json(error.status, failure(error.code, error.message));
  if (error instanceof CardToolError) {
    const notFound = error.code === 'CARD_NOT_FOUND' || error.code === 'COMMENT_NOT_FOUND';
    return json(notFound ? 404 : 400, failure(error.code, error.message));
  }
  // Брифы: отсутствие карточки/брифа - 404 (пустой бриф роут обрабатывает как 200 brief:null).
  if (error instanceof BriefToolError) {
    const notFound = error.code === 'CARD_NOT_FOUND' || error.code === 'BRIEF_NOT_FOUND';
    return json(notFound ? 404 : 400, failure(error.code, error.message));
  }
  if (error instanceof AttachmentError) {
    const notFound = error.code === 'CARD_NOT_FOUND' || error.code === 'ATTACHMENT_NOT_FOUND';
    const status = error.code === 'ATTACHMENT_TOO_LARGE' ? 413 : (notFound ? 404 : 400);
    return json(status, failure(error.code, error.message));
  }
  if (error instanceof SettingToolError || error instanceof SoulToolError) {
    return json(TOOL_ERROR_STATUS[error.code] ?? 400, failure(error.code, error.message));
  }
  // Метрики: неверные параметры - 400, негодная конфигурация store - 500.
  if (error instanceof MetricToolError) {
    return json(error.code === 'CONFIG' ? 500 : 400, failure(error.code, error.message));
  }
  // Уведомления: нет строки - 404, права отметки - 403.
  if (error instanceof NotificationToolError) {
    const status = error.code === 'NOTIFICATION_NOT_FOUND' ? 404 : error.code === 'FORBIDDEN' ? 403 : 400;
    return json(status, failure(error.code, error.message));
  }
  // Агенты: неизвестный агент/карточка - 404, конфигурация хоста - 500, остальное - 400.
  if (error instanceof SpawnToolError) {
    const notFound = error.code === 'AGENT_NOT_FOUND' || error.code === 'CARD_NOT_FOUND';
    return json(notFound ? 404 : (error.code === 'CONFIG' ? 500 : 400), failure(error.code, error.message));
  }
  // Пул: права - 403, конфигурация - 500, остальное - 400.
  if (error instanceof PoolToolError) {
    const status = error.code === 'POOL_FORBIDDEN' || error.code === 'NEEDS_OWNER_INSTRUCTION' ? 403 : (error.code === 'CONFIG' ? 500 : 400);
    return json(status, failure(error.code, error.message));
  }
  // Эксперименты: неизвестный id - 404, конфигурация store - 500.
  if (error instanceof ExperimentToolError) {
    return json(error.code === 'EXPERIMENT_NOT_FOUND' ? 404 : (error.code === 'CONFIG' ? 500 : 400), failure(error.code, error.message));
  }
  // Улучшения: неверные фильтры - 400, конфигурация store - 500.
  if (error instanceof ImprovementToolError) {
    return json(error.code === 'CONFIG' ? 500 : 400, failure(error.code, error.message));
  }
  // Релизы: права - 403, конфликт активного релиза - 409, отсутствие - 404.
  if (error instanceof ReleaseToolError) {
    const status = error.code === 'RELEASE_NOT_FOUND' ? 404
      : error.code === 'RELEASE_FORBIDDEN' ? 403
        : error.code === 'RELEASE_ACTIVE_CONFLICT' ? 409
          : error.code === 'CONFIG' ? 500 : 400;
    return json(status, failure(error.code, error.message));
  }
  if (error instanceof ReleaseStoreError) {
    return json(error.code === 'RELEASE_NOT_FOUND' ? 404 : 400, failure(error.code, error.message));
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

/**
 * Query-аргументы инструмента: пустое значение = «не задано», integer - только целым числом,
 * boolean - только true/false, list - имена через запятую. Числа проверяет и сам инструмент;
 * здесь отсекается нечисло, чтобы отказ был 400 с именем параметра, а не NaN внутри инструмента.
 */
function queryArgs(request, spec) {
  const search = urlOf(request).searchParams;
  const args = {};
  for (const [name, type] of Object.entries(spec)) {
    const raw = search.get(name);
    if (raw === null || raw.trim() === '') continue;
    if (type === 'boolean') {
      if (raw !== 'true' && raw !== 'false') {
        throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, name + ': true или false');
      }
      args[name] = raw === 'true';
    } else if (type === 'integer') {
      const value = Number(raw);
      if (!Number.isInteger(value)) {
        throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, name + ': целое число обязательно');
      }
      args[name] = value;
    } else if (type === 'list') {
      const values = raw.split(',').map((value) => value.trim()).filter(Boolean);
      if (values.length) args[name] = values;
    } else {
      args[name] = raw.trim();
    }
  }
  return args;
}

/** Тело POST - JSON-объект не больше limit байт; битый JSON и не-объект различаются кодами. */
async function readJsonBody(request, limit = MAX_BODY_BYTES) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > limit) {
    throw new PanelHttpError(413, PANEL_ERROR_CODES.BODY_TOO_LARGE, 'тело запроса больше ' + limit + ' байт');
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

/**
 * Корень проекта для файлов вложений: .dsh лежит рядом с БД store, а не рядом с cwd процесса
 * (панель обслуживает несколько workspace, и у каждого свой корень).
 */
function projectRoot(store) {
  const dir = path.dirname(String(store?.file ?? ''));
  return path.basename(dir) === '.dsh' ? path.dirname(dir) : dir;
}

/**
 * Вкладки S6, которые принимают строки процесса: id совпадают с SECTIONS панели
 * (client-src/screens/settings.jsx). 'all' сюда не входит - это агрегирующий вид
 * «Все настройки», а не место строки.
 */
export const PROCESS_SECTIONS = Object.freeze([
  'models', 'board', 'flow', 'release', 'automation', 'notifications', 'experiments', 'data',
]);

/**
 * Секция S6 для строки процесса: первое совпавшее семейство ключа.
 * Правила покрывают весь реестр process-settings.mjs; 'all' остаётся только fallback'ом
 * для ключа, которого в них ещё нет, - полноту ловит тест panel-routes.test.mjs.
 */
const PROCESS_SECTION_RULES = Object.freeze([
  // пул и лимиты воркеров
  [/^pool\./, 'models'],
  [/^(processWipLimit|reviewWipLimit|reviewFirst)$/, 'models'],
  // доска
  [/^doneLimit$/, 'board'],
  // проверки до перехода карточки в Pre-release
  [/^gates\./, 'release'],
  // автоматизация: lite-поток, зависший замер, blocked, грязное дерево
  [/^(liteWork|staleMin|blockedMin|treeDirtyMax)/, 'automation'],
  // эксперименты и петля: гипотезы, калибровка, флейки, ретро, обратная связь
  [/^(verdictN|deadlineRounds|staleAfter|reviewPeriod|rotationRounds|calibrationWindow|calibrationWarnFactor|flakes|feedback|quarantineMaxDays)/, 'experiments'],
  // практики и их кандидаты
  [/^practices/, 'flow'],
  // журналы, инжект и бюджеты качества: объём и источники данных процесса
  [/^(journalKb|injectKb|injectBlocks|injectHypotheses|journalKeepIterations|finishedWithoutMetricMin|lint:|dep:|dup:|coverage-|bundle:)/, 'data'],
]);

export function processSectionOf(key) {
  return PROCESS_SECTION_RULES.find(([pattern]) => pattern.test(key))?.[1] ?? 'all';
}

const processTypeOf = (value) => (typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string');

/**
 * Настройки процесса строками реестра панели: source - store (файл процесса больше
 * не читается рантаймом, k5877), pool - прежняя подпись строк пула.
 * editable false: у панели нет writer'а настроек процесса; пул меняет pool_change
 * по команде владельца, остальное - setting_change.
 */
function processSettingEntries(store) {
  const root = projectRoot(store);
  let rows = [];
  try {
    rows = withProjectRoot(root, () => collectSettings({ root }));
  } catch (error) {
    // Реестр процесса не должен ронять экран store-настроек: показываем то, что прочиталось.
    console.error('orchestrator panel process settings:', error);
  }
  return rows.map((row) => ({
    // Реестр процесса отдаётся экраном store-настроек: канон всех его строк - store.
    source: 'store',
    key: 'process.' + row.key,
    value: row.value === null ? undefined : row.value,
    type: processTypeOf(row.value),
    section: processSectionOf(row.key),
    editable: false,
    description: row.description ?? '',
  }));
}

/** Колонки доски в реестре: WIP-лимит живёт в таблице columns, роута смены у панели нет. */
const columnSettingEntry = (store) => ({
  source: 'store',
  key: 'board.columns',
  value: store.columns.list().map(({ id, title, position, wipLimit }) => ({ id, title, position, wipLimit })),
  type: 'json',
  section: 'board',
  editable: false,
  description: 'Колонки доски: id, порядок и WIP-лимит; меняются не из панели.',
});

/** Вложения проекта поверх store: тот же корень, что у БД, актор - человек из UI. */
const attachmentsOf = (store) => createAttachmentsRepository({ store, root: projectRoot(store) });

/** Инструменты вложений панели: репозиторий общий с чтением карточки, без второго корня. */
const attachmentToolsOf = (store) => createAttachmentTools({ store, attachments: attachmentsOf(store), actor: 'user' });

/** Строгая base64: Buffer.from молча пропускает мусор, поэтому форма проверяется до декодирования. */
function decodeBase64(text) {
  const value = text.replace(/\s+/g, '');
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, 'dataBase64: ожидается base64 файла');
  }
  return Buffer.from(value, 'base64');
}

/** Временный файл под attach: свой каталог на вызов, имя исходное (mime - по расширению), каталог удаляется всегда. */
function withTempFile(name, bytes, run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orch-attach-'));
  const base = path.basename(String(name)).replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').trim();
  const file = path.join(dir, base && base !== '.' && base !== '..' ? base : 'attachment');
  try {
    fs.writeFileSync(file, bytes);
    return run(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Состояние флоу карточки для кнопок этапа: этап, доступные переходы и кто принимает решение.
 * k5907: этап берётся по фактической колонке карточки, а не по журналу: так панель не
 * показывает фантомный этап после ручного/сервисного переноса. Колонка вне флоу
 * (triage, pre_release, archive) - честный этап без переходов.
 */
function flowView(store, cardId) {
  const card = store.cards.get(cardId);
  const flow = flowForCard(card, store.settings.all());
  const stageId = stageByColumn(flow, card.columnId);
  if (!stageId) return { stage: card.columnId, owner: false, transitions: [] };
  const state = { stage: stageId };
  const transitions = Object.keys(flow.stages[state.stage]?.transitions ?? {})
    .filter((name) => name !== 'default' && name !== 'block');
  return { stage: state.stage, owner: needsOwner(flow, state), transitions };
}

/* ---------- S4: метрики - строки итераций, калибровка, start_lag ---------- */

const round1 = (value) => Math.round(value * 10) / 10;

/** Ячейка журнала итераций -> число: «12» - 12, «нет данных: …» и пустое - null (а не ноль). */
function journalNumber(value) {
  const text = String(value ?? '').trim();
  return /^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : null;
}

/** Строки итераций окна: числа журнала разобраны, окно - по дате строки (дни). */
function iterationRows(store, window) {
  const from = String(window.from).slice(0, 10);
  const to = String(window.to).slice(0, 10);
  return store.journals.iterations.list().map((row) => ({
    iteration: journalNumber(row.iteration), card: row.card, date: row.date,
    tCode: journalNumber(row.tCode), tReview: journalNumber(row.tReview),
    files: journalNumber(row.files), lines: journalNumber(row.tree),
    model: row.model || null, kind: row.kind || null,
    // k5891: ручные строки без замера помечены недостоверными (числа заменены «нет данных»).
    source: row.source ?? 'manual', unreliable: (row.source ?? 'manual') === 'unreliable',
  })).filter((row) => row.date >= from && row.date <= to);
}

/** Активные карточки In Progress: тот же predictFor, что у брифа/guard/тика/таймера. */
function activePredictions(store, calibration) {
  try {
    const column = store.columns.list().find((c) => /in progress/i.test(String(c.title ?? '')));
    if (!column) return [];
    const open = store.measurements.list({ open: true, limit: 100000 });
    const byCard = new Map();
    for (const measurement of open) {
      if (!measurement.cardId) continue;
      const prev = byCard.get(measurement.cardId);
      if (!prev || String(measurement.startTs) > String(prev.startTs)) byCard.set(measurement.cardId, measurement);
    }
    return store.cards.listByColumn(column.id).map((card) => {
      const measurement = byCard.get(card.id) ?? null;
      const complexity = card.complexity ?? measurement?.complexity ?? null;
      const baseMin = card.estimateMin ?? measurement?.estimateMin ?? null;
      const agent = measurement?.agent ?? card.currentAgent ?? null;
      const model = measurement?.model || card.currentModel || null;
      const prediction = complexity == null ? null : predictFor(complexity, {
        model, kind: card.type || null, role: /^review/i.test(String(agent ?? '')) ? 'reviewer' : 'coder',
      }, calibration);
      return {
        card: card.id, title: card.title ?? '', complexity, baseMin, agent, model,
        startedAt: measurement?.startTs ?? null,
        p50: prediction?.minutes ?? null, p80: prediction?.p80 ?? null,
        p10: prediction?.p10 ?? null, p90: prediction?.p90 ?? null,
        k: prediction?.k ?? null, n: prediction?.n ?? null,
        trust: prediction?.trust ?? null, group: prediction?.group ?? null,
        source: prediction?.source ?? null, lowData: prediction?.lowData ?? null,
      };
    });
  } catch { return []; }
}

/** Калибровка оценок из замеров store: иерархия k, квантили, качество и активные прогнозы. */
function calibrationView(store) {
  const size = calibrationWindowOf(store, DEFAULT_WINDOW);
  const records = calibrationRecordsFromStore(store);
  const calibration = calibrateCoefficients(records, { window: size });
  const quality = backtestStats(records, { window: size });
  return {
    global: calibration.global, n: calibration.n, period: calibration.period, window: size,
    excludedEmpty: calibration.excludedEmpty, excludedWait: calibration.excludedWait,
    excludedUnknownWork: calibration.excludedUnknownWork, excludedDuplicate: calibration.excludedDuplicate,
    withC: calibration.withC, namedWork: calibration.namedWork, legacyClean: calibration.legacyClean,
    unknownShare: calibration.unknownShare,
    levels: calibration.levels,
    groups: calibration.groups.map((group) => ({
      key: group.key, model: group.model, kind: group.kind, role: group.role, complexity: group.complexity,
      n: group.n, k: group.k, kRaw: group.kRaw, q10: group.q10, q80: group.q80, q90: group.q90, trust: group.trust,
    })),
    pairs: calibration.pairs.map((pair) => ({
      card: pair.card, complexity: pair.complexity, role: pair.role, model: pair.model, kind: pair.kind,
      estimate: pair.estimate, fact: pair.fact, errorPct: pair.errorPct, within30: pair.within30,
      basis: pair.basis, workUnknown: pair.workUnknown,
    })),
    quality: {
      basis: quality.basis, n: quality.n, totalPairs: quality.totalPairs, period: quality.period, window: quality.window,
      medApe: quality.medApe, shareWithin30: quality.shareWithin30, within30: quality.within30,
      biasMedian: quality.biasMedian, biasMean: quality.biasMean,
      coverage80: quality.coverage80, coverageP80: quality.coverageP80,
      baselines: quality.baselines, misses: quality.misses,
      byComplexity: quality.byComplexity, byRole: quality.byRole, byModel: quality.byModel,
    },
    active: activePredictions(store, calibration),
  };
}

/** Предел чтения замеров окна: measurements.list не имеет курсора, дефолтная страница - 100 строк. */
const MEASUREMENT_PAGE_LIMIT = 1_000_000;

/** start_lag: от входа в работу (column_enter -> in_progress) до первого замера, работа - его минуты. */
function startLagSamples(store, window) {
  const entered = new Map();
  for (const event of store.events.list({ kind: 'column_enter', afterId: 0 })) {
    const at = Date.parse(event.ts);
    if (!event.cardId || event.payload?.to !== 'in_progress') continue;
    if (Number.isFinite(at) && at < (entered.get(event.cardId) ?? Infinity)) entered.set(event.cardId, at);
  }
  const first = new Map();
  for (const row of store.measurements.list({ since: window.from, until: window.to, limit: MEASUREMENT_PAGE_LIMIT })) {
    const start = Date.parse(row.startTs);
    if (!row.cardId || !Number.isFinite(start) || start >= (first.get(row.cardId)?.start ?? Infinity)) continue;
    const finish = row.finishTs === null ? NaN : Date.parse(row.finishTs);
    first.set(row.cardId, {
      start, ts: row.startTs, workMin: Number.isFinite(finish) && finish >= start ? workMinutes(row, row.finishTs) : null,
    });
  }
  return [...first.entries()]
    .filter(([cardId, measure]) => entered.has(cardId) && entered.get(cardId) <= measure.start)
    .map(([cardId, measure]) => ({
      cardId, ts: measure.ts, workMin: measure.workMin, startLagMin: round1((measure.start - entered.get(cardId)) / 60000),
    }))
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

/** Решение эксперимента по его статусу store: ручной стоп - откат (tools/experiments.mjs). */
const EXPERIMENT_DECISION_BY_STATUS = Object.freeze({
  adopted: 'adopt', reverted: 'revert', extended: 'extend', set_aside: 'set_aside',
});

/** Строка эксперимента в контракте панели: ruleId - ключ рычага, окончание - stoppedAt. */
function experimentView(row) {
  return {
    id: row.id,
    ruleId: row.leverId,
    flagKey: row.flagKey,
    status: row.status,
    startedAt: row.startedAt,
    endedAt: row.stoppedAt,
    decisionRule: row.decisionRule,
    evaluation: null,
    decision: EXPERIMENT_DECISION_BY_STATUS[row.status] ?? null,
    decisionReason: row.result?.reason ?? null,
    stopReason: row.result?.reason ?? null,
  };
}

/** Маркер жизненного цикла эксперимента в payload settings_change -> вид строки истории. */
const EXPERIMENT_HISTORY_KINDS = Object.freeze({
  experiment_started: 'start', experiment_stopped: 'stop', experiment_note: 'settings',
});

function experimentHistoryText(event, kind) {
  if (kind === 'start') return 'старт: ' + (event.payload?.key ?? '');
  if (kind === 'stop') return 'стоп: ' + (event.payload?.new?.result?.reason ?? '');
  return 'заметка: ' + String(event.payload?.new ?? '');
}

/** История петли из событий settings_change с маркером experimentEvent (их пишет tools/experiments.mjs). */
function experimentHistory(store) {
  return store.events.list({ kind: 'settings_change', limit: EXPERIMENT_HISTORY_LIMIT })
    .filter((event) => event.payload?.experimentEvent)
    .map((event) => {
      const kind = EXPERIMENT_HISTORY_KINDS[event.payload.experimentEvent] ?? 'settings';
      return {
        id: event.id,
        at: event.ts,
        expId: event.expId,
        kind,
        actor: event.actor === 'user' || event.actor === 'lead' ? event.actor : 'system',
        text: experimentHistoryText(event, kind),
      };
    })
    .reverse();
}

/** Тон иконки центра S8 по доменному виду уведомления; неизвестный вид - нейтральный accent. */
const NOTIFICATION_SEVERITY = Object.freeze({
  ci_red: 'danger',
  gate_failed: 'warning',
  card_done: 'success',
  agent_fail: 'danger',
  lock_busy: 'warning',
  lock_released: 'accent',
  decision_needed: 'warning',
  release_ready: 'success',
  provider_error: 'danger',
  integrate_refusal: 'accent',
});

/**
 * Уведомление store -> строка центра S8 (UI-DATA-MODEL §2.9): текст из payload,
 * read по ackedAt, severity - тон иконки; доменный kind остаётся как есть.
 */
function notificationView(row) {
  const payload = row.payload ?? {};
  const text = [payload.text, payload.title].find((value) => typeof value === 'string' && value.trim());
  return {
    id: row.id,
    kind: row.kind,
    severity: NOTIFICATION_SEVERITY[row.kind] ?? 'accent',
    text: text ?? row.kind,
    createdAt: row.createdAt,
    read: Boolean(row.ackedAt),
    cardId: row.cardId,
  };
}

/** Этап замера: name и sec; мусор не ломает ответ панели. */
function measurementStageView(stage) {
  const sec = Number(stage?.sec);
  return {
    name: typeof stage?.name === 'string' && stage.name ? stage.name : 'этап',
    sec: Number.isFinite(sec) && sec > 0 ? Math.round(sec) : 0,
  };
}

/**
 * Замер store -> строка вкладки «Замеры»: id, агент, модель, старт/финиш, оценка,
 * сложность, totalMin (открыт->закрыт) и workMin (этапы без blocked), этапы, статус.
 */
function measurementView(row) {
  const closed = row.finishTs !== null;
  const start = Date.parse(row.startTs);
  const finish = closed ? Date.parse(row.finishTs) : NaN;
  const totalMin = closed && Number.isFinite(start) && Number.isFinite(finish) && finish >= start
    ? round1((finish - start) / 60000) : null;
  const stages = (Array.isArray(row.stages) ? row.stages : []).map(measurementStageView);
  const workSec = stages.reduce((sum, stage) => sum + (stage.name === 'blocked' ? 0 : stage.sec), 0);
  const workMin = workSec > 0 ? round1(workSec / 60) : null;
  // k5930: работа - сумма сегментов (запуски), паузы - отдельно: calendar = работа + паузы.
  const summary = segmentSummary(row);
  return {
    id: row.id,
    card: row.cardId,
    agent: row.agent,
    model: row.model,
    startTs: row.startTs,
    finishTs: row.finishTs,
    estimateMin: row.estimateMin,
    complexity: row.complexity,
    totalMin: closed ? summary.workMin : null,
    workMin,
    pauseMin: summary.pauseMin,
    segmentCount: summary.segments,
    paused: summary.paused,
    stages,
    stagesSource: row.stagesSource,
    open: !closed,
    status: closed ? 'closed' : 'open',
  };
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
   * k5936: на карточку - время (прогноз/прошло/остаток/перерасход), на колонку - сумма
   * прогноза или остатка (Done/Archive без суммы); считает сервер, клиент только рисует.
   */
  const board = (request) => {
    const { store, tools } = resolve(request);
    const total = cardCount(store);
    const now = new Date();
    const calibration = boardCalibration(store);
    const byCard = measurementsByCard(store);
    const cards = tools.find({ limit: Math.max(1, total) })
      .map((card) => ({ ...card, ...cardTime(card, byCard.get(card.id) ?? [], calibration, now) }));
    const byColumn = new Map();
    for (const card of cards) {
      if (!byColumn.has(card.columnId)) byColumn.set(card.columnId, []);
      byColumn.get(card.columnId).push(card);
    }
    return json(200, {
      columns: store.columns.list().map((column) => ({
        id: column.id,
        title: column.title,
        position: column.position,
        wipLimit: column.wipLimit,
        cards: store.cards.countByColumn(column.id),
        time: columnTime(column, byColumn.get(column.id) ?? []),
      })),
      cards,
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
    // URL вложения - роут панели: путь на диске не уходит клиенту, только id.
    const attachments = attachmentsOf(store).list(id)
      .map((item) => ({ ...item, url: PANEL_BASE + '/card/attachment?id=' + encodeURIComponent(item.id) }));
    return json(200, {
      ...full, comments, attachments, flow: flowView(store, id), events: full.events.slice(0, CARD_EVENT_WINDOW),
    });
  };

  /** id карточки из query для роутов вкладок: обязателен, пустой - 400. */
  const queryCardId = (request) => {
    const id = urlOf(request).searchParams.get('id');
    if (id === null || id.trim() === '') {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'id: параметр запроса обязателен');
    }
    return id;
  };

  /** Брифы карточки: те же инструменты brief_show/brief_list, что в чате; нет брифа - не ошибка. */
  const briefToolsOf = (request) => createBriefTools({ store: resolve(request).store });

  const brief = (request) => {
    const id = queryCardId(request);
    try {
      return json(200, { ok: true, brief: briefToolsOf(request).briefShow({ card: id }) });
    } catch (error) {
      if (error instanceof BriefToolError && error.code === 'BRIEF_NOT_FOUND') {
        return json(200, { ok: true, brief: null });
      }
      throw error;
    }
  };

  const briefs = (request) => {
    const id = queryCardId(request);
    const result = briefToolsOf(request).briefList({ card: id });
    return json(200, { ok: true, card: result.card, briefs: result.briefs });
  };

  /** Замеры карточки из store: новые сверху (порядок репозитория - start_ts DESC, id DESC). */
  const measures = (request) => {
    const { store } = resolve(request);
    const id = queryCardId(request);
    if (!store.cards.get(id)) {
      throw new PanelHttpError(404, 'CARD_NOT_FOUND', 'карточка «' + id + '» не найдена');
    }
    const rows = store.measurements.list({ cardId: id, limit: MEASUREMENT_PAGE_LIMIT });
    return json(200, { ok: true, card: id, measurements: rows.map(measurementView) });
  };

  /** Перенос - тот же путь, что card_move: tools.move пишет manual_move/flow_transition от актора tools. */
  const move = async (request) => {
    const { store, tools } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'id');
    const columnId = field(body, 'columnId');
    const reason = body.reason === undefined ? 'panel' : field(body, 'reason');
    const from = store.cards.get(id)?.columnId ?? null;
    const card = tools.move(id, columnId, reason, { confirm: body.confirm === true });
    // Контракт card_move панели: откуда/куда и id события переноса (доменный tools.move отдаёт карточку).
    const event = store.events.list({ cardId: id, kind: 'manual_move', limit: 1 })[0] ?? null;
    return json(200, { ok: true, from, to: card.columnId, event: event?.id ?? null });
  };

  /** Комментарий - тот же путь, что card_comment: tools.comment пишет comment_added. */
  const comment = async (request) => {
    const { store, tools } = resolve(request)
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'id');
    const content = field(body, 'content');
    if (content.length > COMMENT_MAX_LENGTH) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.COMMENT_TOO_LONG, 'комментарий длиннее ' + COMMENT_MAX_LENGTH + ' символов');
    }
    const created = tools.comment(id, content);
    const event = store.events.list({ cardId: id, kind: 'comment_added', limit: 1 })[0] ?? null;
    return json(200, { ok: true, commentId: created.id, event: event?.id ?? null });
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
    const { store, tools } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'id');
    const commentId = field(body, 'commentId');
    tools.ack(id, commentId);
    // Контракт card_ack панели: что ещё ждёт подтверждения после этой отметки.
    const ackPending = store.cards.listComments(id)
      .filter((item) => item.requiresAck && store.cards.listAcks(item.id).length === 0)
      .map((item) => item.id);
    return json(200, { ok: true, ackPending });
  };

  /** Вложение из base64: временный файл -> card_attach -> файл удаляется в любом исходе. */
  const attach = async (request) => {
    const { store } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request, MAX_ATTACH_BODY_BYTES);
    const id = field(body, 'id');
    const name = field(body, 'name');
    const bytes = decodeBase64(field(body, 'dataBase64'));
    if (bytes.length > ATTACHMENT_MAX_BYTES) {
      throw new PanelHttpError(413, 'ATTACHMENT_TOO_LARGE', 'вложение больше лимита ' + ATTACHMENT_MAX_BYTES + ' байт (' + bytes.length + ')');
    }
    const attachment = withTempFile(name, bytes, (file) => attachmentToolsOf(store).attach({ id, path: file }));
    return json(200, { ok: true, attachment });
  };

  /** Удаление вложения - тот же путь, что card_detach: файл и строка убираются. */
  const detach = async (request) => {
    const { store } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'id');
    const attachmentId = field(body, 'attachmentId');
    return json(200, { ok: true, ...attachmentToolsOf(store).detach({ id, attachmentId }) });
  };

  /** Файл вложения по id: байты с mime строки store; путь на диске проверяется и наружу не отдаётся. */
  const attachment = (request) => {
    const { store } = resolve(request);
    const id = urlOf(request).searchParams.get('id');
    if (id === null || id.trim() === '') {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'id: параметр запроса обязателен');
    }
    const row = store.cards.getAttachment(id);
    if (!row) throw new PanelHttpError(404, 'ATTACHMENT_NOT_FOUND', 'вложение «' + id + '» не найдено');
    const root = projectRoot(store);
    const base = path.join(root, '.dsh', 'attachments');
    const target = path.resolve(root, row.relPath);
    const inside = path.relative(base, target);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
      throw new PanelHttpError(400, 'ATTACHMENT_SOURCE', 'путь вложения вне .dsh/attachments');
    }
    let bytes;
    try {
      bytes = fs.readFileSync(target);
    } catch {
      throw new PanelHttpError(404, 'ATTACHMENT_NOT_FOUND', 'файл вложения «' + id + '» не найден');
    }
    return new Response(bytes, {
      status: 200,
      headers: { 'content-type': row.mime, 'cache-control': 'no-store' },
    });
  };

  /**
   * Переход этапа - тот же инструмент, что flow_event из чата. Панель собирает его из
   * того же store, что и card tools: index.js передаёт в resolve только card tools.
   */
  const flowEvent = async (request) => {
    const { store, root = null } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const card = field(body, 'card');
    const event = field(body, 'event');
    const decision = body.decision;
    if (decision !== undefined && typeof decision !== 'boolean') {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, 'decision: true или false');
    }
    const result = createFlowTools({ store, actor: 'user', root }).flowEvent({ card, event, decision });
    return json(200, result);
  };

  /** Инструменты метрик и журнала: по умолчанию от владельца (user), resolve может передать свои. */
  const metricsOf = (request) => {
    const { store, metricTools } = resolve(request);
    return metricTools ?? createMetricTools({ store, actor: 'user' });
  };

  /**
   * Метрики окна (S4): from/to и отбор агрегатов - из query, считает metric_show.
   * К агрегатам добавляются строки итераций store, калибровка по замерам и start_lag -
   * экран метрик не должен просить у роута то, чего он не отдаёт.
   */
  const metrics = (request) => {
    const { store } = resolve(request);
    const show = metricsOf(request).metricShow(
      queryArgs(request, { from: 'text', to: 'text', metrics: 'list' }),
    );
    return json(200, {
      ...show,
      iterations: iterationRows(store, show.window),
      calibration: calibrationView(store),
      startLag: startLagSamples(store, show.window),
      // k5912: производные метрики §14.2 (аддитивно; окно то же, что у metric_show).
      derived: derivedMetrics(store, { from: show.window.from, to: show.window.to }),
    });
  };

  /** Хвост журнала (S5): фильтры kind/card и курсор since/limit - из query, отдаёт log_tail. */
  const journal = (request) => json(200, metricsOf(request).logTail(
    queryArgs(request, { kind: 'text', card: 'text', since: 'integer', limit: 'integer' }),
  ));

  /** Инструменты настроек и Соула: по умолчанию от владельца, resolve может передать свои (актор в тестах). */
  const ownerTools = (request) => {
    const { store, settingTools, soulTools } = resolve(request);
    return {
      settingTools: settingTools ?? createSettingTools({ store, actor: 'user' }),
      soulTools: soulTools ?? createSoulTools({ store, actor: 'user' }),
    };
  };

  /**
   * Настройки целиком: дерево store (совместимость с инструментом) и плоский реестр S6 -
   * store-ключи, колонки и настройки процесса с источником каждой строки.
   */
  const settings = (request) => {
    const { store } = resolve(request);
    const { settingTools } = ownerTools(request);
    return json(200, {
      settings: settingTools.settingShow({}),
      registry: [
        ...settingTools.settingRegistry(),
        columnSettingEntry(store),
        ...processSettingEntries(store),
      ],
      injectBudget: injectBudgetStatus({ store }),
    });
  };

  /** Смена настройки тем же инструментом, что setting_change из чата: реестр §O.6, секреты не уходят. */
  const settingsChange = async (request) => {
    const { settingTools } = ownerTools(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    return json(200, settingTools.settingChange({
      key: field(body, 'key'), value: body.value, ownerInstruction: body.ownerInstruction,
    }));
  };

  /** Соул роли, вставки оркестратора и история версий (снапшоты без текста). */
  const soul = (request) => {
    const { soulTools } = ownerTools(request);
    const role = urlOf(request).searchParams.get('role');
    if (role === null || role.trim() === '') {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'role: параметр запроса обязателен');
    }
    return json(200, soulTools.soulShow({ role }));
  };

  /** Вставка оркестратора: в роли воркеров свободно, в Соул оркестратора - по ownerInstruction. */
  const soulInsert = async (request) => {
    const { soulTools } = ownerTools(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    return json(200, soulTools.soulInsert({
      role: field(body, 'role'), text: field(body, 'text'), ownerInstruction: body.ownerInstruction,
    }));
  };

  /** Удаление вставки по индексу: в роли воркеров свободно, в Соул оркестратора - по ownerInstruction. */
  const soulRemove = async (request) => {
    const { soulTools } = ownerTools(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    return json(200, soulTools.soulRemove({
      role: field(body, 'role'), index: body.index, ownerInstruction: body.ownerInstruction,
    }));
  };

  /** Текст Соула владельца: только user; пустая строка допустима (очистка). */
  const soulSet = async (request) => {
    const { soulTools } = ownerTools(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    if (typeof body.text !== 'string') {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'text: строка обязательна');
    }
    return json(200, soulTools.soulSet({ role: field(body, 'role'), text: body.text }));
  };

  /** Откат к версии: только user, откат пишется новой версией (история не теряется). */
  const soulRestore = async (request) => {
    const { soulTools } = ownerTools(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    return json(200, soulTools.soulRestore({ role: field(body, 'role'), version: body.version }));
  };

  /* ---------- §5A.16: агенты, релизы, эксперименты, поиск ---------- */

  /**
   * Живые субагенты для панели без caller-агента (k5899): сервис сессии из resolve, если он
   * отдал непустой список (по запомненному ведущему), иначе свежий снимок
   * .dsh/agents-live.json, который пишет тик (k5890). Нет живых - пустой список, статус из store.
   */
  const liveAgentsOf = (store, sessionAgents) => {
    const ownList = async () => {
      if (sessionAgents && typeof sessionAgents.list === 'function') {
        try {
          const rows = await sessionAgents.list();
          return Array.isArray(rows) ? rows : [];
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          return [];
        }
      }
      return [];
    };
    return {
      list: async () => {
        const rows = await ownList();
        if (rows.length) return rows;
        // k5932: если в общем store уже есть свежие heartbeat-строки (другие сессии),
        // старый общий снимок не подменяет их; без свежих строк - прежний фолбэк снимка.
        let freshStore = false;
        try {
          if (typeof store.agentLive?.list === 'function') {
            freshStore = store.agentLive.list({ now: new Date().toISOString() }).some((row) => row.fresh === true);
          }
        } catch { freshStore = false; }
        if (freshStore) return [];
        const root = projectRoot(store);
        return [...readLiveAgentsSnapshot({ root })]
          .map((name) => ({ name, status: 'running', source: 'snapshot' }));
      },
      ownList,
      ownerOf: () => (sessionAgents && typeof sessionAgents.ownerOf === 'function' ? sessionAgents.ownerOf() : null),
      // k5931: остановка живой сессии из панели (агентский экран/перехват) через DSH interrupt.
      stop: async (name) => {
        if (sessionAgents && typeof sessionAgents.stop === 'function') {
          return sessionAgents.stop(undefined, name);
        }
        throw new Error('живые субагенты сессии недоступны в панели: кнопка «Стоп» недоступна');
      },
    };
  };

  /** Инструменты спавна: live-статус, пинг и перехват те же, что у DSH-тулов; root - для lease/handover-файла. */
  const spawnToolsOf = (request) => {
    const { store, liveAgents, root = null } = resolve(request);
    return createSpawnTools({ store, actor: 'user', liveAgents: liveAgentsOf(store, liveAgents), root });
  };

  /** Инструменты пула (k5935): модельный каталог профиля и адаптер реальной пробы из resolve. */
  const poolToolsOf = async (request) => {
    const resolved = resolve(request);
    const catalog = typeof resolved.modelCatalog === 'function'
      ? await resolved.modelCatalog()
      : resolved.modelCatalog;
    return createPoolTools({
      store: resolved.store,
      actor: 'user',
      modelCatalog: Array.isArray(catalog) ? catalog : null,
      probe: typeof resolved.modelProbe === 'function' ? resolved.modelProbe : null,
      ...(typeof resolved.now === 'function' ? { now: resolved.now } : {}),
    });
  };

  /** GET /pool: список моделей пула с доступностью (активна / cooldown до until, окно, причина, проба). */
  const pool = async (request) => {
    const rows = (await poolToolsOf(request)).poolShow();
    return json(200, { ok: true, at: new Date().toISOString(), models: rows });
  };

  /** POST /pool/probe: ручная проба «Проверить сейчас» (модель или все недоступные). */
  const poolProbe = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const model = body.model;
    if (model !== undefined && model !== null && (typeof model !== 'string' || !model.trim())) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, 'model: строка provider/id или null');
    }
    const result = await (await poolToolsOf(request)).poolProbe(model ? { model } : {});
    return json(200, { ok: true, ...result });
  };

  /** Агенты страницами: курсор - смещение в списке активных, его же клиент передаёт обратно. */
  const agentStatus = async (request) => {
    const { cursor, limit } = queryArgs(request, { cursor: 'integer', limit: 'integer' });
    const start = cursor ?? 0;
    const size = limit ?? AGENT_PAGE_LIMIT;
    if (start < 0) throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, 'cursor: целое >= 0');
    if (size < 1 || size > AGENT_PAGE_LIMIT) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, 'limit: от 1 до ' + AGENT_PAGE_LIMIT);
    }
    const report = await spawnToolsOf(request).agentStatus({});
    const page = report.agents.slice(start, start + size);
    const names = new Set(page.map((agent) => agent.name));
    const next = start + page.length;
    return json(200, {
      at: report.at,
      agents: page,
      pings: report.pings.filter((ping) => names.has(ping.agent)),
      failures: report.failures.filter((failure) => names.has(failure.agent)),
      cursor: next < report.agents.length ? next : null,
    });
  };

  /** Пинг: инструмент возвращает готовое сообщение; отправку делает оркестратор, панель её не подменяет. */
  const agentPing = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    return json(200, { ok: true, ...(await spawnToolsOf(request).agentPing({ agent: field(body, 'agent') })) });
  };

  /** Остановка живой сессии агента (k5931): DSH interrupt через адаптер, событие agent_stop пишет инструмент. */
  const agentStop = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const reason = body.reason;
    if (reason !== undefined && reason !== null && typeof reason !== 'string') {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, 'reason: строка или null');
    }
    return json(200, { ok: true, ...(await spawnToolsOf(request).agentStop({ agent: field(body, 'agent'), reason: reason ?? null })) });
  };

  /** Штатный перехват зависшего потока (k5931): новый агент в том же worktree + остановка старой сессии. */
  const agentHandover = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const optional = (name) => {
      const value = body[name];
      if (value === undefined || value === null || value === '') return null;
      if (typeof value !== 'string') throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, name + ': строка или null');
      return value;
    };
    const flags = ['wipCommit', 'stopSession'];
    for (const name of flags) {
      if (body[name] !== undefined && body[name] !== null && typeof body[name] !== 'boolean') {
        throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, name + ': true или false');
      }
    }
    const result = await spawnToolsOf(request).agentHandover({
      card: field(body, 'card'),
      agent: optional('agent'),
      reason: optional('reason'),
      worktree: optional('worktree'),
      ...(body.wipCommit === true ? { wipCommit: true } : {}),
      ...(body.stopSession === false ? { stopSession: false } : {}),
    });
    return json(200, { ok: true, ...result });
  };

  /**
   * Вывод агента из пула: retired_at и терминальный статус пишет store. Отдельного вида
   * события вывода в O.2 нет, а причина не должна пропасть: agent_ttl (жизненный цикл
   * агента) получает причину в payload.
   */
  const agentRetire = async (request) => {
    const { store } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const name = field(body, 'agent');
    const reason = field(body, 'reason');
    // k5932: агент другой сессии проекта может не иметь строки в agents (только heartbeat).
    const liveRows = typeof store.agentLive?.find === 'function' ? store.agentLive.find(name) : [];
    let current = store.agents.get(name);
    if (!current && liveRows.length) {
      const freshest = liveRows.find((row) => row.fresh) ?? liveRows[0];
      store.agents.register({
        name, baseName: null, model: freshest.model ?? null, createdAt: freshest.seenAt ?? new Date().toISOString(),
      });
      current = store.agents.get(name);
    }
    if (!current) throw new PanelHttpError(404, 'AGENT_NOT_FOUND', 'агент «' + name + '» не найден');
    if (current.retiredAt) {
      throw new PanelHttpError(409, 'AGENT_ALREADY_RETIRED', 'агент «' + name + '» уже выведен ' + current.retiredAt);
    }
    const ageMin = Math.max(0, Math.round((Date.now() - Date.parse(current.createdAt)) / 60000));
    const agent = store.agents.retire(name);
    try { store.agentLive?.remove?.(name); } catch { /* heartbeat протухнет по TTL */ }
    const owner = liveRows.find((row) => row.fresh) ?? liveRows[0] ?? null;
    store.events.append({
      kind: 'agent_ttl',
      agent: name,
      actor: 'user',
      payload: {
        agent: name, ageMin, reason: 'выведен из пула: ' + reason, model: current.model ?? null,
        ...(owner?.owner ? { owner: owner.owner, sessionId: owner.sessionId ?? null } : {}),
      },
    });
    return json(200, { ok: true, agent });
  };

  /** Доменный репозиторий релизов: openStore отдаёт базовый CRUD, правила §12 - в store/releases.mjs. */
  const releaseRepos = new WeakMap();
  const releaseRepoOf = (request) => {
    const { store } = resolve(request);
    if (!releaseRepos.has(store)) releaseRepos.set(store, createReleasesRepository(store));
    return releaseRepos.get(store);
  };

  /** Адаптеры релиза: команды проверок и git-пуш исполняет хост, инструмент только ведёт правила. */
  const execAsync = promisify(exec);
  const execFileAsync = promisify(execFile);
  /** Таймаут команды проверки, если у неё нет своего timeoutMin (реестр §O.6 требует его, это запас). */
  const RELEASE_COMMAND_TIMEOUT_MIN = 10;
  const RELEASE_PUSH_TIMEOUT_MS = 5 * 60_000;

  /** Прогон проверок релиза: release.checks[i].command в корне проекта, итог - ok/numbers/секунды (§12.4). */
  const runReleaseChecks = (root) => async ({ checks }) => {
    const results = [];
    for (const check of checks) {
      const startedAt = Date.now();
      let ok = false;
      try {
        await execAsync(check.command, {
          cwd: root,
          timeout: Math.max(1, Number(check.timeoutMin) || RELEASE_COMMAND_TIMEOUT_MIN) * 60_000,
          maxBuffer: 8 * 1024 * 1024,
          windowsHide: true,
        });
        ok = true;
      } catch {
        // Ненулевой код, таймаут и отсутствие команды - одинаково «проверка не прошла», причина в ok.
        ok = false;
      }
      results.push({ name: check.name, ok, numbers: {}, durationSec: Math.round((Date.now() - startedAt) / 1000) });
    }
    return results;
  };

  /** Пуш релизной ветки: git push origin <branch> в корне проекта; отказ - строкой для PUSH_FAILED. */
  const pushReleaseBranch = (root) => async ({ branch }) => {
    try {
      const { stdout, stderr } = await execFileAsync('git', ['push', 'origin', branch], {
        cwd: root, timeout: RELEASE_PUSH_TIMEOUT_MS, windowsHide: true,
      });
      return { pushed: true, message: (stdout + stderr).trim() || undefined };
    } catch (error) {
      return { pushed: false, message: String(error?.stderr ?? error?.message ?? error).trim() };
    }
  };

  /** Релизные инструменты: правила §12 живут в tools/releases.mjs, провайдер панели - manual. */
  const releaseToolsOf = (request) => {
    const { store } = resolve(request);
    const root = projectRoot(store);
    return createReleaseTools({
      store,
      releases: releaseRepoOf(request),
      provider: createManualProvider(),
      actor: 'user',
      pushBranch: pushReleaseBranch(root),
      runChecks: runReleaseChecks(root),
    });
  };

  const releaseList = (request) => json(200, { releases: releaseRepoOf(request).list() });

  const releaseShow = (request) => {
    const { release } = queryArgs(request, { release: 'text' });
    if (release === undefined) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'release: параметр запроса обязателен');
    }
    return json(200, releaseToolsOf(request).show({ release }));
  };

  const releaseScope = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const release = field(body, 'release');
    if (!Array.isArray(body.cards) || !body.cards.length) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'cards: непустой массив id карточек обязателен');
    }
    return json(200, releaseToolsOf(request).scope({ release, cards: body.cards }));
  };

  /** Прогон проверок релиза: тот же release_checks, что в чате, команды исполняет адаптер хоста. */
  const releaseChecks = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    return json(200, await releaseToolsOf(request).checks({ release: field(body, 'release') }));
  };

  /** Пуш релиза: confirm обязателен - ветка и ПР меняют внешнее состояние (§12.6). */
  const releasePush = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    return json(200, await releaseToolsOf(request).push({
      release: field(body, 'release'), confirm: body.confirm === true,
    }));
  };

  const releaseBlock = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const reason = body.reason === undefined || body.reason === null ? null : field(body, 'reason');
    return json(200, releaseToolsOf(request).block({ release: field(body, 'release'), reason }));
  };

  /** Отмена: инструмента release_cancel нет, поэтому статус ставит store, а событие - O.2 release_cancelled. */
  const releaseCancel = async (request) => {
    const { store } = resolve(request);
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const id = field(body, 'release');
    if (body.confirm !== true) {
      throw new PanelHttpError(400, 'CONFIRM_REQUIRED', 'releaseCancel: confirm:true обязателен - отмена меняет релиз');
    }
    const repo = releaseRepoOf(request);
    const current = repo.get(id);
    if (!current) throw new PanelHttpError(404, 'RELEASE_NOT_FOUND', 'релиз «' + id + '» не найден');
    if (['done', 'cancelled'].includes(current.status)) {
      throw new PanelHttpError(400, 'INVALID_STATE', 'релиз «' + id + '» уже ' + current.status);
    }
    const release = repo.setStatus(id, 'cancelled');
    store.events.append({ kind: 'release_cancelled', actor: 'user', payload: { releaseId: id } });
    return json(200, release);
  };

  /** Инструменты эксперимента: жизненный цикл пишет tools/experiments.mjs, заметка старта - в журнал. */
  const experimentToolsOf = (request) => createExperimentTools({ store: resolve(request).store, actor: 'user' });

  const experimentList = (request) => {
    const { store } = resolve(request);
    const { status } = queryArgs(request, { status: 'text' });
    const rows = experimentToolsOf(request).experimentList(status === undefined ? {} : { status });
    return json(200, { experiments: rows.map(experimentView), history: experimentHistory(store) });
  };

  const experimentStart = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const ruleId = field(body, 'ruleId');
    const note = body.note === undefined ? null : field(body, 'note');
    const result = experimentToolsOf(request).experimentStart({ name: ruleId });
    if (note !== null) {
      // У записи эксперимента нет поля заметки: она живёт в журнале тем же settings_change, что и старт.
      resolve(request).store.events.append({
        kind: 'settings_change',
        actor: 'user',
        expId: result.experiment.id,
        payload: {
          key: 'experiments.' + result.experiment.id + '.note', old: null, new: note, experimentEvent: 'experiment_note',
        },
      });
    }
    return json(200, { ok: true, experiment: experimentView(result.experiment), eventId: result.eventId });
  };

  const experimentStop = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const result = experimentToolsOf(request).experimentStop({ id: field(body, 'id'), reason: field(body, 'reason') });
    return json(200, { ok: true, experiment: experimentView(result.experiment), eventId: result.eventId });
  };

  /** Поиск карточек: тот же card_find, что в чате; ответ - контракт card_search панели. */
  const search = (request) => {
    const { tools } = resolve(request);
    const { query, limit } = queryArgs(request, { query: 'text', limit: 'integer' });
    if (query === undefined) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.MISSING_FIELD, 'query: параметр запроса обязателен');
    }
    const size = limit ?? SEARCH_MAX_RESULTS;
    if (size < 1 || size > SEARCH_MAX_RESULTS) {
      throw new PanelHttpError(400, PANEL_ERROR_CODES.INVALID_ARGUMENT, 'limit: от 1 до ' + SEARCH_MAX_RESULTS);
    }
    const needle = query.toLowerCase();
    const cards = tools.find({ query, limit: size }).map((card) => ({
      cardId: card.id,
      title: card.title ?? '',
      column: card.columnId ?? '',
      matchType: String(card.id).toLowerCase().includes(needle) ? 'id' : 'title',
    }));
    return json(200, { cards });
  };

  /* ---------- S8: уведомления ---------- */

  /** Инструменты уведомлений: тот же путь, что notification_* в чате, актор - человек из UI. */
  const notificationToolsOf = (request) => createNotificationTools({ store: resolve(request).store, actor: 'user' });

  /** Список уведомлений: unackedOnly из query, строки store - в контракт центра S8. */
  const notifications = (request) => {
    const { unackedOnly } = queryArgs(request, { unackedOnly: 'boolean' });
    const result = notificationToolsOf(request).notificationList(unackedOnly === undefined ? {} : { unackedOnly });
    return json(200, { notifications: result.notifications.map(notificationView), unackedCount: result.unackedCount });
  };

  /** Отметка одного прочитанным: повтор идемпотентен, счётчик непрочитанных - в ответе. */
  const notificationAck = async (request) => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    return json(200, { ok: true, ...notificationToolsOf(request).notificationAck({ id: field(body, 'id') }) });
  };

  /** «Прочитать все»: по записи на каждое непрочитанное, повтор ничего не меняет. */
  const notificationsAck = async (request) => {
    assertSameOrigin(request);
    await readJsonBody(request);
    return json(200, { ok: true, ...notificationToolsOf(request).notificationAckAll({}) });
  };

  /* ---------- k5897: экран улучшений ---------- */

  /** Момент запроса: resolve может передать now() для детерминированных тестов. */
  const nowOf = (request) => {
    const source = resolve(request)?.now;
    return typeof source === 'function' ? source() : new Date();
  };

  /** GET /improvements/signals: сигналы окна с числами, открытые сигнал-кандидаты и наблюдения. */
  const improvementSignals = (request) => {
    const { store } = resolve(request);
    return json(200, { ok: true, ...improvementsSignalsView({ store, now: nowOf(request) }) });
  };

  /** GET /improvements/candidates: кандидаты улучшения; фильтры status/path/limit из query. */
  const improvementCandidates = (request) => {
    const { store } = resolve(request);
    const args = queryArgs(request, { status: 'text', path: 'text', limit: 'integer' });
    return json(200, { ok: true, ...improvementsCandidatesView({ store, ...args }) });
  };

  /** GET /improvements/inject: активные правила инжекта, бюджет и кандидаты пути inject с эффектом. */
  const improvementInject = (request) => {
    const { store } = resolve(request);
    return json(200, { ok: true, ...improvementsInjectView({ store, now: nowOf(request) }) });
  };

  /** GET /improvements/archive: архивные кандидаты с эпитафией и архивные правила инжекта. */
  const improvementArchive = (request) => {
    const { store } = resolve(request);
    return json(200, { ok: true, ...improvementsArchiveView({ store }) });
  };

  return {
    health, board, card, brief, briefs, measures, move, comment, change, ack, attach, detach, attachment, flowEvent, metrics, journal,
    settings, settingsChange, soul, soulInsert, soulRemove, soulSet, soulRestore,
    agentStatus, agentPing, agentStop, agentHandover, agentRetire, pool, poolProbe, releaseList, releaseShow, releaseScope, releaseChecks, releasePush,
    releaseBlock, releaseCancel,
    experimentList, experimentStart, experimentStop, search, notifications, notificationAck, notificationsAck,
    improvementSignals, improvementCandidates, improvementInject, improvementArchive,
  };
}

/** Проверка зависимостей до регистрации: ошибка называет параметр, а не падает в роуте. */
function assertDeps({ connection, store, tools }) {
  if (!connection || typeof connection.fetch?.register !== 'function') {
    throw new TypeError('registerPanelRoutes.connection: нужен connection.fetch.register');
  }
  const storeReady = store && ['cards', 'columns'].every((name) => typeof store[name]?.list === 'function')
    && typeof store.cards.get === 'function' && typeof store.cards.countByColumn === 'function'
    && typeof store.cards.listAcks === 'function'
    && ['listAttachments', 'getAttachment', 'addAttachment', 'removeAttachment'].every((name) => typeof store.cards[name] === 'function')
    && typeof store.events?.tail === 'function' && typeof store.measurements?.list === 'function';
  if (!storeReady) throw new TypeError('registerPanelRoutes.store: нужен открытый store (openStore)');
  const toolsReady = ['find', 'get', 'move', 'comment', 'update', 'ack'].every((name) => typeof tools?.[name] === 'function');
  if (!toolsReady) throw new TypeError('registerPanelRoutes.tools: нужны card tools (find/get/move/comment/update/ack)');
  // Роуты §5A.16 читают агентов, релизы и эксперименты прямо из store.
  const reposReady = typeof store.agents?.list === 'function' && typeof store.releases?.list === 'function'
    && typeof store.settings?.experiments?.list === 'function';
  if (!reposReady) throw new TypeError('registerPanelRoutes.store: нужны репозитории agents, releases и settings.experiments');
}

/**
 * Зарегистрировать fetch-роуты панели.
 * Возвращает массив disposer'ов (по одному на роут) - регистрировать только внутри ctx.effect,
 * иначе reload профиля удвоит роуты.
 *
 * @param {{connection: object, store?: object, tools?: object, resolve?: Function, settingTools?: object, soulTools?: object, metricTools?: object}} options
 *   connection - ctx.connection (fetch.register); store - openStore; tools - createCardTools;
 *   resolve - функция запроса -> {store, tools} для панели без сессии (проект из workspaceId);
 *   settingTools/soulTools - готовые инструменты настроек и Соула, metricTools - метрик и журнала
 *   (иначе создаются от актора user).
 * @returns {Array<() => void>} disposer'ы регистраций.
 */
export function registerPanelRoutes({ connection, store, tools, resolve, settingTools, soulTools, metricTools } = {}) {
  if (resolve === undefined) assertDeps({ connection, store, tools });
  else if (typeof resolve !== 'function') {
    throw new TypeError('registerPanelRoutes.resolve: нужна функция (request) => {store, tools}');
  }
  const handlers = createHandlers(
    resolve === undefined ? () => ({ store, tools, settingTools, soulTools, metricTools }) : resolve,
  );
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
