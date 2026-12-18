/* k5195: API секции «Все настройки» панели: поля реестра §6.6 для формы,
   контракт settings_list/settings_set и мок-транспорт с теми же конвертами,
   что у инструментов плагина (Приложение F). Секреты наружу приходят заглушкой
   «<secret>»: значение не покидает мок до явной установки нового. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import type { ErrorEnvelope, SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/** Заглушка секрета в ответах реестра: настоящее значение в UI не отдаётся. */
export const SECRET_PLACEHOLDER = '<secret>';

export const SETTING_KINDS = ['boolean', 'number', 'select', 'string', 'secret'] as const;
export type SettingKind = (typeof SETTING_KINDS)[number];

/** Одно поле реестра для формы: тип, текущее значение, дефолт, описание и варианты select. */
export interface SettingField {
  key: string;
  kind: SettingKind;
  value: JsonValue;
  defaultValue: JsonValue;
  description: string;
  /** Только для kind=select: допустимые значения. */
  options?: string[];
}

/** Контракт инструментов секции: список полей и запись одного значения. */
export interface SettingsToolContract {
  settings_list: { args: Record<string, never>; result: { settings: SettingField[] } };
  settings_set: { args: { key: string; value: JsonValue }; result: { setting: SettingField } };
}

export type SettingsToolName = keyof SettingsToolContract;
export type SettingsToolArgs<K extends SettingsToolName> = SettingsToolContract[K]['args'];

/** Транспорт секции: тот же конверт {ok,...}, что у инструментов плагина. */
export interface SettingsTransport {
  call<K extends SettingsToolName>(name: K, args: SettingsToolArgs<K>): Promise<ToolEnvelope>;
}

/** Доменные операции секции: UI не знает имён инструментов и конвертов. */
export interface SettingsTools {
  list(): Promise<SettingField[]>;
  set(key: string, value: JsonValue): Promise<SettingField>;
}

/* ---------- реестр §6.6: скалярные ключи, которые рисует форма ---------- */

interface SettingSpec {
  kind: SettingKind;
  defaultValue: JsonValue;
  description: string;
  options?: readonly string[];
  min?: number;
  max?: number;
  integer?: boolean;
}

const bool = (defaultValue: boolean, description: string): SettingSpec => ({ kind: 'boolean', defaultValue, description });
const int = (defaultValue: number, min: number, max: number, description: string): SettingSpec => (
  { kind: 'number', defaultValue, description, min, max, integer: true }
);
const num = (defaultValue: number, min: number, max: number, description: string): SettingSpec => (
  { kind: 'number', defaultValue, description, min, max }
);
const text = (defaultValue: string, description: string): SettingSpec => ({ kind: 'string', defaultValue, description });
const oneOf = (defaultValue: string, options: readonly string[], description: string): SettingSpec => (
  { kind: 'select', defaultValue, options, description }
);
const secret = (description: string): SettingSpec => ({ kind: 'secret', defaultValue: '', description });

/**
 * Скалярные ключи реестра settings.mjs (§6.6) с типами, дефолтами и описаниями.
 * Сложные значения (пул моделей, пресеты флоу, матрица уведомлений) формой не
 * рисуются: у SettingField пять простых типов, а их редактирование - отдельные срезы.
 */
const SETTING_REGISTRY = new Map<string, SettingSpec>([
  ['pool.branch', text('dev', 'Ветка цикла среза: сюда интегрируются принятые срезы.')],
  ['pool.slotSemantics', oneOf('exclusive', ['exclusive', 'pair'], 'Слот пула: exclusive - один кодер, pair - кодер и ревьюер одной модели.')],
  ['review.wipLimit', int(3, 1, 10, 'Сколько карточек может быть в Review, пока новые старты кодеров запрещены.')],
  ['agents.maxSessionMinutes', int(60, 1, 1440, 'Сколько минут живёт агент до пересоздания по TTL.')],
  ['agents.maxContextTokens', int(200000, 0, Number.MAX_SAFE_INTEGER, 'Порог контекста агента, после которого сессия сворачивается.')],
  ['agents.maxWorkersWarn', int(4, 1, 64, 'Порог предупреждения о числе кодеров на модель.')],
  ['agents.stalePingMin', int(10, 1, 120, 'Минут без контакта с агентом до пометки «завис».')],
  ['git.token', secret('Токен Git: нужен для чтения и записи репозитория.')],
  ['board.mode', oneOf('kanban', ['kanban', 'release'], 'Режим доски: kanban - обычный, release - по релизам.')],
  ['board.intakeOpen', bool(true, 'Принимать карточки из Triage.')],
  ['board.doneLimit', int(20, 0, 1000, 'Сколько Done-карточек держать на доске.')],
  ['board.archiveAfterDays', int(7, 0, 3650, 'Через сколько дней Done уходит в Archive.')],
  ['board.theme', oneOf('system', ['system', 'light', 'dark'], 'Тема панели.')],
  ['board.density', oneOf('comfortable', ['comfortable', 'compact'], 'Плотность интерфейса.')],
  ['flow.manualMode', bool(false, 'Останавливать переходы флоу до решения оркестратора.')],
  ['release.ciTimeoutMin', int(25, 1, 240, 'Сколько минут ждать CI релиза.')],
  ['release.pushBy', oneOf('orchestrator', ['owner', 'orchestrator', 'auto'], 'Кто пушит релиз: владелец, оркестратор или автоматически.')],
  ['release.autoPush', bool(false, 'Пушить релиз после зелёных проверок.')],
  ['release.autoMergePr', bool(false, 'Мержить ПР релиза после зелёного CI и approve.')],
  ['release.blockRemindMin', int(15, 0, 1440, 'Как часто напоминать о заблокированных мержах.')],
  ['automation.autoRetry', bool(true, 'Повторять упавшие проверки до двух раз.')],
  ['automation.failoverModels', bool(false, 'Переводить карточку на резервную модель при сбое провайдера.')],
  ['automation.sandboxWrite', oneOf('confirm', ['full', 'confirm', 'readonly'], 'Режим записи в песочнице: full, confirm или readonly.')],
  ['automation.agentCannotChangeSettings', bool(true, 'Воркеры могут только предложить изменение настроек.')],
  ['automation.leadCanChangeSettings', bool(true, 'Оркестратор меняет настройки по явной команде из чата.')],
  ['automation.errorBudgetWindowCards', int(20, 5, 200, 'Окно бюджета ошибок, карточек.')],
  ['automation.errorBudgetMaxRedPct', int(30, 1, 100, 'Порог красных в окне бюджета ошибок, %.')],
  ['notifications.sound', text('uwu', 'Звук уведомления: click, uwu или none.')],
  ['notifications.volume', num(0.5, 0, 1, 'Громкость звука уведомлений, 0..1.')],
  ['experiments.maxConcurrent', int(2, 1, 16, 'Сколько экспериментов идёт одновременно.')],
  ['experiments.nStopCards', int(12, 1, 1000, 'Сколько карточек на руку до остановки эксперимента.')],
  ['experiments.nStopEvents', int(40, 1, 10000, 'Сколько событий на руку до остановки эксперимента.')],
  ['experiments.killCriterion', num(0.1, 0, 1, 'Доля ухудшения, при которой эксперимент останавливается.')],
  ['experiments.calibrationWindow', int(20, 7, 180, 'Окно калибровки k, карточек.')],
  ['stages.required', bool(true, 'Требовать замер этапов у агента.')],
  ['slice.maxFiles', int(5, 1, 20, 'Сколько файлов может менять один срез.')],
  ['retry.backoff', oneOf('10/30/60', ['10/30/60', '30/60/120'], 'Паузы повторов в секундах.')],
  ['brief.injectLimit', oneOf('ids', ['ids', 'full'], 'Что попадает в бриф: только id (ids) или полные тексты (full).')],
  ['integrate.preCheck', bool(true, 'Гонять проверки перед интеграцией среза.')],
  ['worktree.syncBeforeCommit', bool(true, 'Синхронизировать worktree с веткой перед коммитом.')],
  ['agent.reuse', bool(true, 'Переиспользовать живого агента вместо нового на каждую карточку.')],
  ['storage.maxDbBytes', int(1073741824, 268435456, 1073741824, 'Предел размера базы, байт.')],
  ['storage.eventsDays', int(180, 1, 3650, 'Сколько дней хранить события.')],
  ['storage.measurementDays', int(365, 1, 3650, 'Сколько дней хранить замеры.')],
  ['storage.retentionDays', int(180, 0, 3650, 'Общая ретенция журнала событий, дней; 0 - хранить всё.')],
  ['storage.pruneToMb', int(600, 0, 1000000, 'До какого размера чистить базу, МБ; 0 - не чистить.')],
  ['tick.intervalSec', int(15, 1, 3600, 'Интервал тика оркестратора, секунд.')],
  ['suspended.remindMin', int(20, 0, 1440, 'Как часто напоминать о suspended-карточках.')],
  ['prev.waitRemindMin', int(60, 1, 10080, 'Сколько минут ждать prev-карточку перед напоминанием.')],
  ['orchestration.singleOrchestrator', bool(true, 'Один оркестратор на проект.')],
  ['access.dataAuth', bool(false, 'Требовать токен data-интерфейса даже с loopback.')],
  ['agentCannotChangeSettings', bool(true, 'Легаси-алиас automation.agentCannotChangeSettings.')],
]);

/* ---------- разбор ответов ---------- */

function okOrThrow(envelope: ToolEnvelope): SuccessEnvelope {
  if (envelope.ok) return envelope;
  throw errorFromEnvelope(envelope);
}

function isRecord(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKind(value: JsonValue): value is SettingKind {
  return typeof value === 'string' && (SETTING_KINDS as readonly string[]).includes(value);
}

/** Ответ инструмента -> поле формы; неполный ответ - malformed, а не молчаливый undefined. */
function parseField(value: JsonValue | undefined): SettingField {
  if (!isRecord(value)) throw malformedError('Ответ настройки - не объект');
  const { key, kind, description } = value;
  if (typeof key !== 'string' || !key) throw malformedError('У настройки нет ключа');
  if (!isKind(kind)) throw malformedError('Настройка ' + key + ': неизвестный тип');
  if (typeof description !== 'string') throw malformedError('Настройка ' + key + ': нет описания');
  if (!('value' in value) || !('defaultValue' in value)) throw malformedError('Настройка ' + key + ': нет значения или дефолта');
  const field: SettingField = { key, kind, value: value.value as JsonValue, defaultValue: value.defaultValue as JsonValue, description };
  if (value.options !== undefined) {
    const options = value.options;
    if (!Array.isArray(options) || !options.every((item) => typeof item === 'string')) {
      throw malformedError('Настройка ' + key + ': варианты выбора - не строки');
    }
    field.options = options;
  }
  return field;
}

export function createSettingsTools(transport: SettingsTransport): SettingsTools {
  const call = <K extends SettingsToolName>(name: K, args: SettingsToolArgs<K>) => transport.call(name, args);

  return {
    async list() {
      const envelope = okOrThrow(await call('settings_list', {}));
      if (!Array.isArray(envelope.settings)) throw malformedError('Ответ settings_list без массива настроек');
      return envelope.settings.map(parseField);
    },

    async set(key, value) {
      const envelope = okOrThrow(await call('settings_set', { key, value }));
      return parseField(envelope.setting);
    },
  };
}

/* ---------- мок-транспорт: реестр в памяти, правила как у settings.mjs ---------- */

/** Конверт успеха: поля доменного ответа не Json-примитивы, границу держит cast. */
function ok(fields: Record<string, unknown> = {}): ToolEnvelope {
  return { ok: true, ...fields } as ToolEnvelope;
}

function fail(code: string, message: string, hint?: string, extra: JsonObject = {}): ToolEnvelope {
  const envelope: ErrorEnvelope = { ok: false, code, message, ...extra };
  if (hint) envelope.hint = hint;
  return envelope;
}

/** Проверка значения по реестру: null - валидно, иначе текст ошибки для поля. */
function valueProblem(key: string, spec: SettingSpec, value: JsonValue): string | null {
  switch (spec.kind) {
    case 'boolean':
      return typeof value === 'boolean' ? null : '«' + key + '»: ожидается true или false';
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '«' + key + '»: ожидается число';
      if (spec.integer && !Number.isInteger(value)) return '«' + key + '»: нужно целое число';
      if (spec.min !== undefined && value < spec.min) return '«' + key + '»: число ' + spec.min + '..' + spec.max + ', получено ' + value;
      if (spec.max !== undefined && value > spec.max) return '«' + key + '»: число ' + spec.min + '..' + spec.max + ', получено ' + value;
      return null;
    }
    case 'select':
      return spec.options?.includes(String(value)) ? null : '«' + key + '»: одно из ' + (spec.options ?? []).join(' | ');
    case 'string':
      return typeof value === 'string' && value.trim() ? null : '«' + key + '»: непустая строка обязательна';
    case 'secret':
      if (value === SECRET_PLACEHOLDER) return '«' + key + '»: заглушка <secret> - не значение: введи новый секрет или сбрось';
      return typeof value === 'string' ? null : '«' + key + '»: секрет - строка';
  }
}

export interface MockSettingsSeed {
  /** Начальные значения (и не-секретные, и секреты) поверх дефолтов реестра. */
  values?: Record<string, JsonValue>;
  /** Секреты открытым текстом: мок хранит их, но наружу отдаёт только заглушку. */
  secrets?: Record<string, string>;
}

export interface SettingsCall {
  name: SettingsToolName;
  args: unknown;
}

export interface MockSettingsTransport extends SettingsTransport {
  /** Текущее логическое значение (у секрета - открытое) для ассертов тестов. */
  value(key: string): JsonValue;
  /** Подбросить ошибку в следующий вызов инструмента. */
  failNext(name: SettingsToolName, error: ToolError): void;
  /** Журнал вызовов: доказывает, что маскированный секрет не уехал в запрос. */
  calls(): readonly SettingsCall[];
}

/**
 * Мок-транспорт секции: держит значения в памяти, валидирует по тому же реестру
 * и никогда не отдаёт секрет в settings_list - только заглушку.
 */
export function createMockSettingsTransport(seed: MockSettingsSeed = {}): MockSettingsTransport {
  const values = new Map<string, JsonValue>();
  for (const [key, spec] of SETTING_REGISTRY) values.set(key, spec.defaultValue);
  for (const [key, value] of Object.entries(seed.values ?? {})) {
    if (!SETTING_REGISTRY.has(key)) throw new TypeError('seed: ключа ' + key + ' нет в реестре');
    values.set(key, value);
  }
  for (const [key, value] of Object.entries(seed.secrets ?? {})) {
    const spec = SETTING_REGISTRY.get(key);
    if (!spec || spec.kind !== 'secret') throw new TypeError('seed: ' + key + ' - не секрет реестра');
    values.set(key, value);
  }
  const failures = new Map<SettingsToolName, ToolError[]>();
  const log: SettingsCall[] = [];

  const shownValue = (key: string, spec: SettingSpec): JsonValue => {
    const value = values.get(key) ?? spec.defaultValue;
    if (spec.kind !== 'secret') return value;
    return typeof value === 'string' && value !== '' ? SECRET_PLACEHOLDER : '';
  };

  const fieldOf = (key: string): SettingField => {
    const spec = SETTING_REGISTRY.get(key);
    if (!spec) throw new TypeError('настройки ' + key + ' нет в реестре');
    const field: SettingField = {
      key,
      kind: spec.kind,
      value: shownValue(key, spec),
      defaultValue: spec.defaultValue,
      description: spec.description,
    };
    if (spec.options) field.options = [...spec.options];
    return field;
  };

  const handlers: { [K in SettingsToolName]: (args: SettingsToolArgs<K>) => ToolEnvelope } = {
    settings_list: () => ok({ settings: [...SETTING_REGISTRY.keys()].sort().map(fieldOf) }),

    settings_set: (args) => {
      const spec = SETTING_REGISTRY.get(args.key);
      if (!spec) {
        return fail('SETTING_UNKNOWN', 'Ключ «' + args.key + '» не найден в реестре §6.6', 'settings_list() покажет всё дерево', { field: args.key });
      }
      const problem = valueProblem(args.key, spec, args.value);
      if (problem) return fail('VALIDATION', problem, undefined, { field: args.key });
      values.set(args.key, args.value);
      return ok({ setting: fieldOf(args.key) });
    },
  };

  const call = async <K extends SettingsToolName>(name: K, args: SettingsToolArgs<K>): Promise<ToolEnvelope> => {
    log.push({ name, args });
    const injected = failures.get(name)?.shift();
    if (injected) throw injected;
    return handlers[name](args);
  };

  return {
    call,
    value(key) {
      if (!SETTING_REGISTRY.has(key)) throw new TypeError('настройки ' + key + ' нет в реестре');
      return values.get(key) ?? null;
    },
    failNext(name, error) {
      const queue = failures.get(name) ?? [];
      queue.push(error);
      failures.set(name, queue);
    },
    calls() {
      return log;
    },
  };
}

/** Демо-инструменты без бэкенда: реестр с дефолтами и пустым секретом. */
export function createDemoSettingsTools(): SettingsTools {
  return createSettingsTools(createMockSettingsTransport());
}

/** Подпись типа для UI: короткая и по-русски. */
export function settingKindLabel(kind: SettingKind): string {
  switch (kind) {
    case 'boolean': return 'переключатель';
    case 'number': return 'число';
    case 'select': return 'выбор';
    case 'string': return 'строка';
    case 'secret': return 'секрет';
  }
}

/** Единица измерения по ключу: реестр §6.6 не хранит её отдельным полем. */
export function settingUnit(key: string): string {
  if (/(Minutes|Min)$/.test(key)) return 'мин';
  if (/Sec$/.test(key)) return 'сек';
  if (/Tokens$/.test(key)) return 'токенов';
  if (/Days$/.test(key)) return 'дней';
  if (/Pct$/.test(key)) return '%';
  if (/Bytes$/.test(key)) return 'байт';
  if (/Mb$/.test(key)) return 'МБ';
  if (key === 'notifications.volume' || key === 'experiments.killCriterion') return 'доля';
  return '';
}

/** Показ значения: секрет - заглушка, пустая строка - «не задан», сложное - JSON. */
export function formatSettingValue(value: JsonValue): string {
  if (value === '') return 'не задан';
  if (Array.isArray(value) || (typeof value === 'object' && value !== null)) return JSON.stringify(value);
  return String(value);
}

/** Группировка по префиксу ключа (до первой точки): секции формы идут по алфавиту. */
export function groupSettingFields(fields: readonly SettingField[]): { prefix: string; fields: SettingField[] }[] {
  const groups = new Map<string, SettingField[]>();
  for (const field of fields) {
    const dot = field.key.indexOf('.');
    const prefix = dot > 0 ? field.key.slice(0, dot) : 'общие';
    const list = groups.get(prefix) ?? [];
    list.push(field);
    groups.set(prefix, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([prefix, list]) => ({ prefix, fields: list.sort((a, b) => a.key.localeCompare(b.key)) }));
}
