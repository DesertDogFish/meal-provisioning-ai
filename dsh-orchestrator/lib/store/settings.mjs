// Настройки оркестратора (k4636, k4721): реестр схем §6.6, шифрование секретов §6.8,
// token-контракт data-интерфейса, версии Соула и эксперименты.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { databaseFile, nowIso, stableStringify, withTransaction } from './db.mjs';
import { DEPRECATED_SETTINGS, deprecatedSettingReason } from './settings-audit.mjs';

export const SECRET_KEY_ENV_VARS = Object.freeze(['DSH_SECRET_KEY', 'ORCH_SECRET_KEY']);
export const SECRET_FILE_NAME = '.secret';
export const SECRET_KEY_BYTES = 32;
export const ENCRYPTED_SECRET_PREFIX = 'enc:v1:';
export const DATA_TOKEN_HEADER = 'X-Orchestrator-Token';

// --- схемы значений -------------------------------------------------------

const int = (min = 0, max = Number.MAX_SAFE_INTEGER) => ({ kind: 'integer', min, max });
const num = (min = 0, max = 1) => ({ kind: 'number', min, max });
const bool = () => ({ kind: 'boolean' });
const str = ({ nonEmpty = true } = {}) => ({ kind: 'string', nonEmpty });
const oneOf = (...values) => ({ kind: 'enum', values });
const any = () => ({ kind: 'any' });
const list = (item, { min = 0, max = 1000 } = {}) => ({ kind: 'array', item, min, max });
const obj = (shape = null, { required = [] } = {}) => ({ kind: 'object', shape, required });
const secret = (schema = str()) => ({ ...schema, secret: true });
const tokenHash = () => ({ kind: 'tokenHash' });
const isoDate = () => ({ kind: 'isoDate' });
/** Значение «есть» или null: пустой срок/дата в настройке — это null, а не пустая строка. */
const nullable = (schema) => ({ kind: 'nullable', schema });

// k5947: count 0 - модель выключена: запись остаётся в пуле, но слотов не даёт
// (spawn.normalizePool и планировщик давно допускают 0); maxWorkers 0 - модель без кодеров.
const modelEntry = () => obj(
  { model: str(), count: int(0, 32), maxWorkers: int(0, 64), supportsImages: bool() },
  { required: ['model', 'count'] },
);

// k5980: одна сторона продукта - как её узнать по путям и чем прогнать её тесты.
// parser называет разбор сводки вывода: vitest (Tests/Test Files) или maven (Tests run).
const testCommandEntry = () => obj(
  { side: str(), prefixes: list(str(), { max: 50 }), command: str(), cwd: str({ nonEmpty: false }), envFile: str({ nonEmpty: false }), parser: oneOf('vitest', 'maven') },
  { required: ['side', 'command', 'parser'] },
);

/**
 * Реестр ключей settings (§6.6). board.columns[] здесь нет намеренно: единственный владелец
 * колонок - таблица columns (§6.2). access.* - токен data-интерфейса (§6.8).
 */
const SETTING_SCHEMAS = new Map([
  ['pool.models', list(modelEntry(), { min: 1, max: 8 })],
  ['pool.branch', str()],
  // k5877: секции процесса прежде жили только в scripts/process-config.json; теперь их
  // канон - settings store, а файл остаётся форматом импорта/экспорта.
  ['pool.approvedBy', str({ nonEmpty: false })],
  ['pool.date', str({ nonEmpty: false })],
  ['pool.deliverySince', nullable(str({ nonEmpty: false }))],
  ['pool.reviewSince', nullable(str({ nonEmpty: false }))],
  ['pool.worktreePolicy', str({ nonEmpty: false })],
  ['pool.reviewRequiredForUi', bool()],
  ['pool.uiCardsOnlyForImageModels', bool()],
  ['pool.reviewMinPriority', oneOf('low', 'medium', 'high', 'critical')],
  ['pool.reviewMinLines', int(0)],
  ['pool.midSessionChange', obj()],
  ['pool.ciReserve', obj()],
  ['pool.slotSemantics', oneOf('exclusive', 'pair')],
  // k5949: ручка «без обходов» - guard/инструменты/CLI отказывают в известных обходах.
  ['gates.forbidBypass', bool()],
  ['workers.processWipLimit', int(1, 64)],
  ['workers.reviewWipLimit', int(0, 64)],
  ['workers.reviewFirst', bool()],
  ['gates.unpushedMainMinutes', int(0)],
  ['liteWork.enabled', bool()],
  ['liteWork.skipPlan', bool()],
  ['liteWork.skipReview', bool()],
  ['liteWork.brief', oneOf('minimal')],
  ['liteWork.nonUiOnly', bool()],
  ['liteWork.maxFiles', int(1, 1000)],
  ['liteWork.maxLines', int(1, 100000)],
  ['ownerApprovals.enabled', bool()],
  ['ownerApprovals.by', str({ nonEmpty: false })],
  ['ownerApprovals.since', nullable(str())],
  ['ownerApprovals.quote', str({ nonEmpty: false })],
  ['ownerApprovals.maxAgeHours', int(1, 8760)],
  // k5877: пути журналов итерации - секция journals прежнего .dsh-orchestrator.json.
  ['journals.metrics', str()],
  ['journals.retro', str()],
  ['journals.cycle', str()],
  ['journals.raw', str()],
  ['journals.reviews', str()],
  ['journals.archive', str()],
  // k5977: продуктовые команды рантайма - только явная настройка; '' в scriptsDir отключает их.
  ['product.scriptsDir', str({ nonEmpty: false })],
  ['product.skillsDir', str({ nonEmpty: false })],
  ['product.prePush', list(str(), { max: 50 })],
  // k5980: раскладка и команды продукта - данные проекта, а не код бандла.
  ['product.projectName', str({ nonEmpty: false })],
  ['product.sourcePrefixes', list(str(), { max: 50 })],
  ['product.moneyPaths', list(str(), { max: 200 })],
  ['product.rulePaths', list(str(), { max: 200 })],
  ['product.migrationPath', str({ nonEmpty: false })],
  ['product.testCommands', list(testCommandEntry(), { max: 10 })],
  ['product.typecheckInclude', list(str(), { max: 100 })],
  ['product.coverageInclude', list(str(), { max: 50 })],
  ['review.wipLimit', int(1, 10)],
  ['agents.maxSessionMinutes', int(1, 1440)],
  ['agents.maxContextTokens', int(0)],
  ['agents.maxWorkersWarn', int(1, 64)],
  ['agents.stalePingMin', int(1, 120)],
  // k5931: зависание = нет активности/файлов/отчёта дольше N минут (пауза/стоп не считаются).
  ['agents.stallMin', int(1, 1440)],
  ['git.token', secret()],
  ['secretKeySource', oneOf('env', '.dsh/.secret')],
  ['board.mode', oneOf('kanban', 'release')],
  ['board.intakeOpen', bool()],
  // §11.5: стоп-кран доски; spawn.mjs читает его с дефолтом false и отдаёт idle('stop').
  ['board.stop', bool()],
  ['board.doneLimit', int(0, 1000)],
  ['board.archiveAfterDays', int(0, 3650)],
  ['board.theme', oneOf('system', 'light', 'dark')],
  ['board.density', oneOf('comfortable', 'compact')],
  // k5994: зеркало пресетов - запись обязана иметь имя и этапы: без них панель не отрисует пресет.
  ['flow.presets', list(obj({ name: str(), stages: list(any()) }, { required: ['name', 'stages'] }), { min: 1 })],
  ['flow.types', list(obj({ name: str(), color: str({ nonEmpty: false }), preset: str(), testing: bool(), needsImages: bool() }), { min: 1 })],
  ['flow.manualMode', bool()],
  ['release.sourceBranch', str()],
  ['release.branchPattern', str()],
  ['release.targetBranch', str()],
  ['release.checks', list(obj({ name: str(), command: str(), required: bool(), timeoutMin: int(1, 120), when: oneOf('pre-push', 'post-merge') }), { max: 50 })],
  ['release.ciTimeoutMin', int(1, 240)],
  ['release.pushBy', oneOf('owner', 'orchestrator', 'auto')],
  // GitProvider: auto - github при токене, иначе manual (git-provider/factory.mjs, дефолт auto).
  ['release.gitProvider', oneOf('auto', 'github', 'manual')],
  ['release.autoPush', bool()],
  ['release.autoMergePr', bool()],
  ['release.blockRemindMin', int(0, 1440)],
  ['automation.autoRetry', bool()],
  ['automation.failoverModels', bool()],
  ['automation.sandboxWrite', oneOf('full', 'confirm', 'readonly')],
  ['automation.agentCannotChangeSettings', bool()],
  ['automation.leadCanChangeSettings', bool()],
  ['automation.errorBudgetWindowCards', int(5, 200)],
  ['automation.errorBudgetMaxRedPct', int(1, 100)],
  ['notifications.events', obj()],
  ['notifications.sound', str()],
  ['notifications.volume', num(0, 1)],
  ['experiments.painWeights', obj()],
  ['experiments.maxConcurrent', int(1, 16)],
  ['experiments.nStopCards', int(1, 1000)],
  ['experiments.nStopEvents', int(1, 10000)],
  ['experiments.killCriterion', num(0, 1)],
  // k5924: 0 - вся история пар «оценка→факт», положительное - последние N пар.
  ['experiments.calibrationWindow', int(0, 180)],
  // k5894: жизненный цикл улучшения §15.6 - лимит инжекта, окно выбора пути и окно эффекта.
  ['improvements.injectLimit', int(1, 50)],
  ['improvements.openWindowHours', int(1, 720)],
  ['improvements.effectWindowDays', int(1, 90)],
  ['improvements.minSamples', int(2, 100)],
  // рычаги петли §15: значения рук A/B живут в decision_rule_json эксперимента
  ['stages.required', bool()],
  ['slice.maxFiles', int(1, 20)],
  ['retry.backoff', oneOf('10/30/60', '30/60/120')],
  ['brief.injectLimit', oneOf('ids', 'full')],
  // k5895: бюджет инжекта - лимит размера секции в КБ и число блоков (можно 0 для теста).
  ['brief.injectKb', num(0, 1024)],
  ['brief.injectBlocks', int(0, 10000)],
  ['injectKb', num(0, 1024)],
  ['injectBlocks', int(0, 10000)],
  ['integrate.preCheck', bool()],
  ['worktree.syncBeforeCommit', bool()],
  ['agent.reuse', bool()],
  ['storage.maxDbBytes', int(256 * 1024 * 1024, 1024 * 1024 * 1024)],
  // k5268: окно backup-копий; то же окно читает backup.mjs, fallback - BACKUP_KEEP (7).
  ['storage.backupKeep', int(1, 100)],
  ['storage.eventsDays', int(1, 3650)],
  ['storage.measurementDays', int(1, 3650)],
  // k5140: ретенция журнала событий; 0 - хранить всё, поэтому нижняя граница 0, а не 1.
  ['storage.retentionDays', int(0)],
  ['storage.pruneToMb', int(0)],
  ['tick.intervalSec', int(1, 3600)],
  // k6002: автозакрытие Done-итераций - тик ставит в durable-очередь, отдельный worker выполняет.
  ['autoIteration.enabled', bool()],
  ['autoIteration.limit', int(1, 50)],
  ['autoIteration.timeoutSec', int(10, 600)],
  ['autoIteration.maxAttempts', int(1, 20)],
  ['autoIteration.backoffSec', list(int(1), { min: 1, max: 10 })],
  // k6003: пинг доски оркестратору - выключатель, ритм в тиках, дедуп простоя и heartbeat.
  ['boardPing.enabled', bool()],
  ['boardPing.everyTicks', int(1, 1000)],
  ['boardPing.quietWhenUnchanged', bool()],
  ['boardPing.heartbeatMin', int(0, 1440)],
  ['suspended.remindMin', int(0, 1440)],
  ['prev.waitRemindMin', int(1, 10080)],
  ['orchestration.singleOrchestrator', bool()],
  ['access.dataAuth', bool()],
  ['access.tokenHash', tokenHash()],
  // маркер полноты миграции доски в store (k4971): главный признак для гейта CLI,
  // сравнение чисел остаётся страховкой для легаси-БД без маркера.
  ['migration.complete', bool()],
  ['migration.at', isoDate()],
  ['migration.counts', obj({ cards: int(0), comments: int(0), measurements: int(0) }, { required: ['cards', 'comments', 'measurements'] })],
  // легаси-алиас свитча automation.*: остаётся для старых БД и помечен устаревшим (DEPRECATED_SETTING_KEYS)
  ['agentCannotChangeSettings', bool()],
]);

/** Все точные ключи реестра §6.6 в порядке объявления (для аудита и тестов k5954). */
export const SETTING_KEYS = Object.freeze([...SETTING_SCHEMAS.keys()]);

/**
 * Ключи процесса (k5877): ровно те настройки, которые переносятся между store и
 * scripts/process-config.json. Список - единственный владелец состава переноса:
 * импорт/экспорт файла читают его, а не перечисляют ключи заново.
 */
export const PROCESS_SETTING_KEYS = Object.freeze([
  'pool.models',
  'pool.branch',
  'pool.approvedBy',
  'pool.date',
  'pool.deliverySince',
  'pool.reviewSince',
  'pool.worktreePolicy',
  'pool.reviewRequiredForUi',
  'pool.uiCardsOnlyForImageModels',
  'pool.reviewMinPriority',
  'pool.reviewMinLines',
  'pool.midSessionChange',
  'pool.ciReserve',
  'workers.processWipLimit',
  'workers.reviewWipLimit',
  'workers.reviewFirst',
  'gates.unpushedMainMinutes',
  'gates.forbidBypass',
  'liteWork.enabled',
  'liteWork.skipPlan',
  'liteWork.skipReview',
  'liteWork.brief',
  'liteWork.nonUiOnly',
  'liteWork.maxFiles',
  'liteWork.maxLines',
  'agents.maxSessionMinutes',
  'agents.maxWorkersWarn',
  // k6022: автозакрытие Done-итераций переносится export/import как остальные секции.
  'autoIteration.enabled',
  'autoIteration.limit',
  'autoIteration.timeoutSec',
  'autoIteration.maxAttempts',
  'autoIteration.backoffSec',
  'ownerApprovals.enabled',
  'ownerApprovals.by',
  'ownerApprovals.since',
  'ownerApprovals.quote',
  'ownerApprovals.maxAgeHours',
  'product.scriptsDir',
  'product.skillsDir',
  'product.prePush',
  'product.projectName',
  'product.sourcePrefixes',
  'product.moneyPaths',
  'product.rulePaths',
  'product.migrationPath',
  'product.testCommands',
  'product.typecheckInclude',
  'product.coverageInclude',
]);

/** Ключи с пространством имён: роль Соула, вставки, секреты secret.*. */
const SETTING_PATTERNS = Object.freeze([
  { pattern: /^role\.soul\.[a-z][a-z0-9_-]*$/, schema: str({ nonEmpty: false }) },
  { pattern: /^role\.insertions\.[a-z][a-z0-9_-]*$/, schema: list(any()) },
  { pattern: /^secret\.[a-z0-9_.-]+$/i, schema: secret() },
]);

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function validateAgainst(schema, value, at) {
  switch (schema.kind) {
    case 'any':
      return;
    case 'nullable':
      if (value === null) return;
      validateAgainst(schema.schema, value, at);
      return;
    case 'integer':
      if (!Number.isInteger(value)) throw new TypeError(at + ': целое число обязательно');
      if (value < schema.min || value > schema.max) throw new RangeError(at + ': целое ' + schema.min + '..' + schema.max + ', получено ' + value);
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(at + ': число обязательно');
      if (value < schema.min || value > schema.max) throw new RangeError(at + ': число ' + schema.min + '..' + schema.max + ', получено ' + value);
      return;
    case 'boolean':
      if (typeof value !== 'boolean') throw new TypeError(at + ': true или false обязательно');
      return;
    case 'string':
      if (typeof value !== 'string') throw new TypeError(at + ': строка обязательна');
      if (schema.nonEmpty && !value.trim()) throw new TypeError(at + ': непустая строка обязательна');
      return;
    case 'enum':
      if (!schema.values.includes(value)) throw new TypeError(at + ': одно из ' + schema.values.join('|') + ', получено «' + value + '»');
      return;
    case 'tokenHash':
      if (value !== '' && !(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value))) {
        throw new TypeError(at + ': sha256-хэш токена (64 hex) или пустая строка');
      }
      return;
    case 'isoDate':
      if (typeof value !== 'string' || Number.isNaN(Date.parse(value))
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
        throw new TypeError(at + ': ISO-8601 время обязательно (например 2026-12-18T00:00:00.000Z)');
      }
      return;
    case 'array':
      if (!Array.isArray(value)) throw new TypeError(at + ': массив обязателен');
      if (value.length < schema.min || value.length > schema.max) throw new RangeError(at + ': элементов ' + schema.min + '..' + schema.max + ', получено ' + value.length);
      for (let i = 0; i < value.length; i += 1) validateAgainst(schema.item, value[i], at + '[' + i + ']');
      return;
    case 'object':
      if (!isPlainObject(value)) throw new TypeError(at + ': объект обязателен');
      for (const key of schema.required) if (!(key in value)) throw new TypeError(at + '.' + key + ': обязательное поле');
      if (schema.shape) {
        for (const [key, child] of Object.entries(schema.shape)) {
          if (value[key] !== undefined) validateAgainst(child, value[key], at + '.' + key);
        }
      }
      return;
    default:
      throw new TypeError(at + ': неизвестная схема валидации ' + schema.kind);
  }
}

/** Схема ключа: точное совпадение или пространство имён; null - ключа нет в реестре. */
export function settingSchema(key) {
  if (typeof key !== 'string' || !key.trim()) throw new TypeError('settings.key: непустая строка обязательна');
  const exact = SETTING_SCHEMAS.get(key);
  if (exact) return exact;
  return SETTING_PATTERNS.find((rule) => rule.pattern.test(key))?.schema ?? null;
}

/** Секретное ли значение: такие ключи шифруются при записи (§6.8). */
export function isSecretSetting(key) {
  return settingSchema(key)?.secret === true;
}

/** Проверить значение по реестру; невалидное - исключение с путём ключа. */
export function validateSetting(key, value) {
  const schema = settingSchema(key);
  if (!schema) throw new TypeError('settings.key: неизвестный ключ «' + key + '» (реестр §6.6)');
  validateAgainst(schema, value, 'settings.' + key);
  return value;
}

/** Не блокирующие замечания: значение принято, но панель должна предупредить. */
export function settingWarnings(key, value) {
  const warnings = [];
  if (key === 'orchestration.singleOrchestrator' && value === false) {
    warnings.push('orchestration.singleOrchestrator=false не поддерживается в v1');
  }
  return warnings;
}

// --- health-check реестра (k5184) ----------------------------------------

/**
 * Ключи, которые остаются в реестре ради старых БД, но больше не читаются кодом (k5954):
 * значение принимается и валидируется, health-check и панель показывают «устарел».
 * Причины и потребители - один источник правды: settings-audit.mjs.
 */
const DEPRECATED_SETTING_KEYS = new Set(Object.keys(DEPRECATED_SETTINGS));

/** Длина предпросмотра значения: таблица читается глазами, а не парсится. */
const VALUE_PREVIEW_LIMIT = 60;

/**
 * Предпросмотр значения для отчёта: секреты (включая зашифрованные) маскируются,
 * длинное обрезается. Сырой JSON сохраняет форму значения (строка в кавычках, число как есть).
 */
function previewSettingValue(key, rawValue) {
  const text = String(rawValue ?? '');
  if (text.startsWith(ENCRYPTED_SECRET_PREFIX) || /secret|token|password/i.test(key)) return '<secret>';
  return text.length > VALUE_PREVIEW_LIMIT ? text.slice(0, VALUE_PREVIEW_LIMIT - 1) + '…' : text;
}

/**
 * k5184: здоровье реестра настроек - каждый ключ из БД попадает ровно в одну категорию:
 * known - ключ реестра §6.6 с валидным значением (его число CLI печатает как ok),
 * unknown - ключа нет в реестре (это находка, а не падение),
 * deprecated - ключ реестра, помеченный устаревшим (DEPRECATED_SETTING_KEYS),
 * invalid - ключ реестра, значение которого не прошло валидацию (текст ошибки).
 * Только читает: ничего не удаляет и не исправляет.
 */
export function settingsHealth(db) {
  const rows = db.prepare('SELECT key, value_json FROM settings ORDER BY key').all();
  const known = [];
  const unknown = [];
  const deprecated = [];
  const invalid = [];
  for (const row of rows) {
    const key = String(row.key);
    const schema = key.trim() ? settingSchema(key) : null;
    if (!schema) {
      unknown.push({ key, valuePreview: previewSettingValue(key, row.value_json) });
      continue;
    }
    if (DEPRECATED_SETTING_KEYS.has(key)) {
      deprecated.push(key);
      continue;
    }
    let value;
    try {
      value = JSON.parse(row.value_json);
    } catch (error) {
      invalid.push({ key, error: 'не JSON: ' + error.message });
      continue;
    }
    try {
      validateAgainst(schema, value, 'settings.' + key);
    } catch (error) {
      invalid.push({ key, error: error.message });
      continue;
    }
    known.push(key);
  }
  return { known, unknown, deprecated, invalid, deprecatedReasons: Object.fromEntries(deprecated.map((key) => [key, deprecatedSettingReason(key)])) };
}

// --- маркер полноты миграции (k4971) --------------------------------------

export const MIGRATION_MARKER_KEYS = Object.freeze({
  complete: 'migration.complete',
  at: 'migration.at',
  counts: 'migration.counts',
});

const MIGRATION_MARKER_KEY_SET = new Set(Object.values(MIGRATION_MARKER_KEYS));

/** Ключ маркера - производное состояние миграции, а не данные доски: в дампы не попадает. */
export function isMigrationMarkerSetting(key) {
  return MIGRATION_MARKER_KEY_SET.has(key);
}

/** Маркер из settings или null: миграция его не писала (легаси-БД, гейт по числам). */
export function readMigrationMarker(settings) {
  const complete = settings.get(MIGRATION_MARKER_KEYS.complete, null);
  if (complete === null) return null;
  const counts = settings.get(MIGRATION_MARKER_KEYS.counts, null);
  return {
    complete: complete === true,
    at: settings.get(MIGRATION_MARKER_KEYS.at, null),
    counts: counts !== null && typeof counts === 'object' ? counts : null,
  };
}

/**
 * Маркер полной миграции: сначала числа и время, complete - последним, чтобы гейт
 * не увидел половинчатый маркер. Атомарность даёт транзакция вызывающего (store.transaction).
 */
export function writeMigrationMarker(settings, { counts, at = nowIso() } = {}) {
  settings.set(MIGRATION_MARKER_KEYS.at, at);
  settings.set(MIGRATION_MARKER_KEYS.counts, counts);
  settings.set(MIGRATION_MARKER_KEYS.complete, true);
  return readMigrationMarker(settings);
}

/** Неполная миграция: явный false, чтобы гейт не поверил старому true. */
export function clearMigrationMarker(settings) {
  if (!settings.has(MIGRATION_MARKER_KEYS.complete)) return null;
  settings.set(MIGRATION_MARKER_KEYS.complete, false);
  return readMigrationMarker(settings);
}

// --- секреты (§6.8) -------------------------------------------------------

export const isEncryptedSecret = (value) => typeof value === 'string' && value.startsWith(ENCRYPTED_SECRET_PREFIX);

const keyMaterial = (material) => {
  if (Buffer.isBuffer(material) && material.length) return material;
  if (typeof material === 'string' && material.trim()) return Buffer.from(material, 'utf8');
  throw new TypeError('secret: материал ключа обязателен (DSH_SECRET_KEY или .dsh/.secret)');
};

/** AES-GCM: enc:v1:<salt>:<iv>:<cipher+tag>, ключ выводится scrypt из материала и соли. */
export function encryptSecret(plaintext, material) {
  if (typeof plaintext !== 'string') throw new TypeError('secret: значение - строка');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(keyMaterial(material), salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return ENCRYPTED_SECRET_PREFIX + [salt, iv, Buffer.concat([encrypted, cipher.getAuthTag()])]
    .map((part) => part.toString('base64')).join(':');
}

/** Обратное к encryptSecret; открытый текст возвращается как есть. */
export function decryptSecret(value, material) {
  if (!isEncryptedSecret(value)) return value;
  const parts = value.slice(ENCRYPTED_SECRET_PREFIX.length).split(':');
  if (parts.length !== 3) throw new TypeError('secret: повреждённый формат enc:v1 (нужно salt:iv:cipher)');
  const [salt, iv, payload] = parts;
  const data = Buffer.from(payload, 'base64');
  if (data.length <= 16) throw new TypeError('secret: повреждённое значение enc:v1');
  const key = crypto.scryptSync(keyMaterial(material), Buffer.from(salt, 'base64'), 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'), { authTagLength: 16 });
  decipher.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()]).toString('utf8');
}

/** .secret лежит рядом с БД (.dsh/.secret) и не должен попасть в git: свой .gitignore каталога. */
function ensureSecretIgnored(dir) {
  const ignoreFile = path.join(dir, '.gitignore');
  if (!fs.existsSync(ignoreFile)) {
    fs.writeFileSync(ignoreFile, SECRET_FILE_NAME + '\n');
    return;
  }
  const lines = fs.readFileSync(ignoreFile, 'utf8').split(/\r?\n/).map((line) => line.trim());
  if (!lines.includes(SECRET_FILE_NAME)) {
    fs.appendFileSync(ignoreFile, '\n# ключ шифрования секретов оркестратора (создан автоматически)\n' + SECRET_FILE_NAME + '\n');
  }
}

/**
 * Материал ключа: переменные профиля DSH_SECRET_KEY/ORCH_SECRET_KEY, иначе .dsh/.secret.
 * create=true - сгенерировать .secret (первый запуск); false - только прочитать существующий.
 */
export function resolveSecretKey({ dbFile = '', env = process.env, create = false } = {}) {
  for (const name of SECRET_KEY_ENV_VARS) {
    const value = env?.[name];
    if (typeof value === 'string' && value.trim()) return Buffer.from(value, 'utf8');
  }
  if (!dbFile) return null;
  const dir = path.dirname(dbFile);
  const file = path.join(dir, SECRET_FILE_NAME);
  if (fs.existsSync(file)) {
    const material = fs.readFileSync(file);
    return material.length ? material : null;
  }
  if (!create) return null;
  fs.mkdirSync(dir, { recursive: true });
  const material = crypto.randomBytes(SECRET_KEY_BYTES);
  fs.writeFileSync(file, material, { mode: 0o600 });
  ensureSecretIgnored(dir);
  return material;
}

// --- token-контракт data-интерфейса (§6.8) --------------------------------

/** Loopback по умолчанию слушается без токена; всё остальное - только с токеном. */
export function isLoopbackAddress(address) {
  const value = String(address ?? '').trim().toLowerCase();
  if (!value) return false;
  if (value === 'localhost' || value === '::1' || value === '127.0.0.1') return true;
  if (value.startsWith('::ffff:')) return value.slice('::ffff:'.length) === '127.0.0.1';
  return /^127\./.test(value);
}

export function hashDataToken(token) {
  if (typeof token !== 'string' || !token) throw new TypeError('token: непустая строка обязательна');
  return crypto.createHash('sha256').update(token).digest('hex');
}

function timingSafeHexEqual(left, right) {
  const a = Buffer.from(String(left), 'utf8');
  const b = Buffer.from(String(right), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Решение по запросу к data-интерфейсу: заголовок X-Orchestrator-Token обязателен,
 * если адрес не loopback или включён access.dataAuth. Сам токен не хранится - только sha256.
 */
export function authorizeDataRequest({ token = '', remoteAddress = '', tokenHash = '', requireToken = false } = {}) {
  if (isLoopbackAddress(remoteAddress) && !requireToken) return { allowed: true, reason: 'loopback' };
  if (typeof tokenHash !== 'string' || !tokenHash) return { allowed: false, reason: 'access.tokenHash не настроен' };
  if (!token) return { allowed: false, reason: 'нужен заголовок ' + DATA_TOKEN_HEADER };
  if (!timingSafeHexEqual(hashDataToken(token), tokenHash)) return { allowed: false, reason: 'неверный токен' };
  return { allowed: true, reason: 'token' };
}

/** Настройки авторизации data-интерфейса из store: свитч и хэш токена. */
export function dataAuthFromSettings(settings) {
  return {
    requireToken: settings.get('access.dataAuth', false) === true,
    tokenHash: settings.get('access.tokenHash', ''),
  };
}

// --- репозитории ----------------------------------------------------------

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

export function createSettingsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM settings WHERE key = ?');
  const allStmt = db.prepare('SELECT * FROM settings ORDER BY key');
  const upsertStmt = db.prepare(
    'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) '
    + 'ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at',
  );
  const removeStmt = db.prepare('DELETE FROM settings WHERE key = ?');
  const dbFile = databaseFile(db);
  const warned = new Set();
  const warnOnce = (message) => {
    if (warned.has(message)) return;
    warned.add(message);
    console.warn(message);
  };
  const material = (create) => resolveSecretKey({ dbFile, env: process.env, create });

  /** Чтение значения: секреты расшифровываются, без ключа - fallback с предупреждением. */
  const readValue = (key, row, fallback) => {
    let value;
    try {
      value = JSON.parse(row.value_json);
    } catch {
      return fallback;
    }
    if (!isSecretSetting(key) || !isEncryptedSecret(value)) return value;
    const keyMaterial = material(false);
    if (!keyMaterial) {
      warnOnce('settings.' + key + ': секрет зашифрован, а ключ (' + SECRET_KEY_ENV_VARS.join('/') + ' или .dsh/.secret) не найден - значение недоступно');
      return fallback;
    }
    try {
      return decryptSecret(value, keyMaterial);
    } catch {
      warnOnce('settings.' + key + ': секрет не расшифровывается текущим ключом - введи токен заново');
      return fallback;
    }
  };

  return {
    /** Все ключи в порядке имени: перенос настроек не расшифровывает секреты, которые не нужны. */
    keys: () => allStmt.all().map((row) => row.key),
    /** Значение любого JSON-типа; отсутствующий ключ даёт fallback. */
    get(key, fallback = null) {
      const row = getStmt.get(key);
      return row ? readValue(key, row, fallback) : fallback;
    },
    has: (key) => Boolean(getStmt.get(key)),
    /**
     * Запись с валидацией по реестру §6.6: невалидное отклоняется до SQL.
     * Секреты шифруются (§6.8); без ключа - открытый текст с предупреждением.
     * Возвращается логическое (открытое) значение, не сохранённое представление.
     */
    set(key, value, updatedAt = nowIso()) {
      validateSetting(key, value);
      const json = JSON.stringify(value);
      if (json === undefined) throw new TypeError('settings.value: значение должно быть сериализуемо в JSON');
      let stored = value;
      if (isSecretSetting(key) && typeof value === 'string' && value !== '') {
        const keyMaterial = material(true);
        if (keyMaterial) stored = encryptSecret(value, keyMaterial);
        else warnOnce('settings.' + key + ': ключ шифрования недоступен - секрет сохранён открытым текстом');
      }
      upsertStmt.run(key, JSON.stringify(stored), updatedAt);
      return JSON.parse(json);
    },
    /** Все настройки объектом; нерасшифровываемые секреты пропускаются. */
    all() {
      const result = {};
      for (const row of allStmt.all()) {
        const value = readValue(row.key, row, undefined);
        if (value !== undefined) result[row.key] = value;
      }
      return result;
    },
    remove: (key) => removeStmt.run(key).changes > 0,
    /** Версии Соула: история и откат (§17.3). */
    souls: createSoulVersionsRepository(db),
    /** Эксперименты: пре-регистрация и результат. */
    experiments: createExperimentsRepository(db),
  };
}

const toSoul = (row) => (row
  ? { role: row.role, version: row.version, soulText: row.soul_text, changedBy: row.changed_by, changedAt: row.changed_at }
  : null);

/** Версии Соула: add пишет следующую версию, старые не перезаписываются. */
export function createSoulVersionsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM soul_versions WHERE role = ? AND version = ?');
  const listStmt = db.prepare('SELECT * FROM soul_versions WHERE role = ? ORDER BY version DESC');
  const nextStmt = db.prepare('SELECT COALESCE(MAX(version), 0) + 1 AS n FROM soul_versions WHERE role = ?');
  const insertStmt = db.prepare('INSERT INTO soul_versions (role, version, soul_text, changed_by, changed_at) VALUES (?, ?, ?, ?, ?)');
  return {
    add({ role, soulText, changedBy = 'owner', changedAt = nowIso() }) {
      requireText(role, 'soul_versions.role');
      requireText(changedBy, 'soul_versions.changedBy');
      if (typeof soulText !== 'string') throw new TypeError('soul_versions.soulText: строка обязательна');
      const version = Number(nextStmt.get(role).n);
      insertStmt.run(role, version, soulText, changedBy, changedAt);
      return toSoul(getStmt.get(role, version));
    },
    get: (role, version) => toSoul(getStmt.get(role, version)),
    latest: (role) => toSoul(listStmt.get(role)) ?? null,
    list: (role) => listStmt.all(role).map(toSoul),
  };
}

const toExperiment = (row) => (row
  ? {
    id: row.id,
    leverId: row.lever_id,
    title: row.title,
    flagKey: row.flag_key,
    metric: row.metric,
    direction: row.direction,
    thresholdPct: row.threshold_pct,
    nStopCards: row.n_stop_cards,
    nStopEvents: row.n_stop_events,
    status: row.status,
    priors: JSON.parse(row.priors_json),
    decisionRule: JSON.parse(row.decision_rule_json),
    result: row.result_json === null ? null : JSON.parse(row.result_json),
    startedAt: row.started_at,
    stoppedAt: row.stopped_at,
  }
  : null);

/** Эксперименты: пре-регистрация (decision_rule_json) пишется до старта и не меняется. */
export function createExperimentsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM experiments WHERE id = ?');
  const listStmt = db.prepare('SELECT * FROM experiments ORDER BY started_at, id');
  const insertStmt = db.prepare(
    'INSERT INTO experiments (id, lever_id, title, flag_key, metric, direction, threshold_pct, n_stop_cards, n_stop_events, '
    + 'status, priors_json, decision_rule_json, result_json, started_at, stopped_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  return {
    create({
      id, leverId, title, flagKey, metric, direction, thresholdPct, nStopCards, nStopEvents,
      status = 'running', priors = {}, decisionRule = {}, result = null, startedAt = nowIso(), stoppedAt = null,
    }) {
      requireText(id, 'experiments.id');
      requireText(leverId, 'experiments.leverId');
      requireText(title, 'experiments.title');
      requireText(flagKey, 'experiments.flagKey');
      requireText(metric, 'experiments.metric');
      if (!['up', 'down'].includes(direction)) throw new TypeError('experiments.direction: up или down');
      const values = [thresholdPct, nStopCards, nStopEvents].every((value) => Number.isFinite(value));
      if (!values) throw new TypeError('experiments: thresholdPct, nStopCards и nStopEvents - числа');
      insertStmt.run(
        id, leverId, title, flagKey, metric, direction, thresholdPct, nStopCards, nStopEvents, status,
        JSON.stringify(priors ?? {}), JSON.stringify(decisionRule ?? {}),
        result === null ? null : JSON.stringify(result), startedAt, stoppedAt,
      );
      return toExperiment(getStmt.get(id));
    },
    get: (id) => toExperiment(getStmt.get(id)),
    list: () => listStmt.all().map(toExperiment),
    /** Меняются только статус и результат: пре-регистрация после старта неприкосновенна. */
    update(id, { status, result, stoppedAt } = {}) {
      const row = getStmt.get(id);
      if (!row) return null;
      const statuses = ['running', 'adopted', 'reverted', 'extended', 'set_aside'];
      if (status !== undefined && !statuses.includes(status)) throw new TypeError('experiments.status: одно из ' + statuses.join('|'));
      db.prepare('UPDATE experiments SET status = COALESCE(?, status), result_json = COALESCE(?, result_json), stopped_at = COALESCE(?, stopped_at) WHERE id = ?')
        .run(status ?? null, result === undefined ? null : JSON.stringify(result), stoppedAt ?? null, id);
      return toExperiment(getStmt.get(id));
    },
  };
}

// --- перенос настроек между инсталляциями (k5175) -------------------------

/** Заглушка секрета в выгрузке: значение секрета не покидает store без явного флага. */
export const SECRET_PLACEHOLDER = '<secret>';

const isPlainObjectValue = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Экспорт настроек объектом «ключ → значение» для переноса на другую инсталляцию.
 * redacted=true (по умолчанию) заменяет секреты (§6.8) заглушкой и не расшифровывает их;
 * redacted=false выгружает и секреты открытым текстом - только по явному требованию.
 * Маркер миграции - производное состояние БД (как в board-io), а не настройка: не переносится.
 */
export function exportSettings(db, { redacted = true } = {}) {
  if (typeof redacted !== 'boolean') throw new TypeError('exportSettings.redacted: true или false');
  const settings = createSettingsRepository(db);
  const result = {};
  for (const key of settings.keys()) {
    if (isMigrationMarkerSetting(key)) continue;
    if (redacted && isSecretSetting(key)) {
      result[key] = SECRET_PLACEHOLDER;
      continue;
    }
    const value = settings.get(key, undefined);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

/**
 * Импорт настроек из объекта exportSettings.
 * Сначала весь файл валидируется по реестру §6.6 (неизвестный ключ - ошибка с его именем,
 * до записи ничего не доходит), потом значения сравниваются с БД и применяются одной транзакцией.
 * dryRun=true (по умолчанию) только строит план: applied - что было бы записано.
 * Возврат: applied [{key, old, new}], skipped [{key, reason}], unchanged [key].
 * Заглушка "<secret>" секрет не перезаписывает; маркер миграции не импортируется.
 */
export function importSettings(db, data, { dryRun = true } = {}) {
  if (!isPlainObjectValue(data)) throw new TypeError('importSettings.data: объект «ключ → значение» обязателен');
  if (typeof dryRun !== 'boolean') throw new TypeError('importSettings.dryRun: true или false');
  const settings = createSettingsRepository(db);
  const skipped = [];
  const accepted = [];
  for (const [key, value] of Object.entries(data).sort(([a], [b]) => a.localeCompare(b))) {
    validateSetting(key, value);
    if (isMigrationMarkerSetting(key)) {
      skipped.push({ key, reason: 'маркер миграции - производное состояние БД' });
      continue;
    }
    if (isSecretSetting(key) && value === SECRET_PLACEHOLDER) {
      skipped.push({ key, reason: 'секрет не переносится заглушкой' });
      continue;
    }
    accepted.push([key, value]);
  }
  const applied = [];
  const unchanged = [];
  for (const [key, value] of accepted) {
    const old = settings.get(key, null);
    if (settings.has(key) && stableStringify(old) === stableStringify(value)) {
      unchanged.push(key);
      continue;
    }
    const shown = (item) => (isSecretSetting(key) ? SECRET_PLACEHOLDER : item);
    applied.push({ key, old: shown(old), new: shown(value) });
  }
  if (!dryRun) {
    withTransaction(db, () => {
      for (const change of applied) settings.set(change.key, data[change.key]);
    });
  }
  return { applied, skipped, unchanged };
}

// --- миграция устаревших ключей (k5191) -----------------------------------

/**
 * Известные переименования ключей settings: старый ключ → канонический (§6.6).
 * Реестр хранит только канон; старые ключи остаются в БД инсталляций и переносятся миграцией.
 */
export const SETTINGS_RENAME_MAP = Object.freeze({
  'metrics.calibrationWindow': 'experiments.calibrationWindow',
  'pool.reviewWipLimit': 'review.wipLimit',
  'retention.eventsDays': 'storage.eventsDays',
  'retention.measurementDays': 'storage.measurementDays',
});

/**
 * План миграции по текущему состоянию store: переименовать / удалить дубль / оставить.
 * Дубль - новый ключ уже есть: старый удаляется, значение нового не меняется.
 * Невалидное по реестру нового ключа значение не переносится: старый ключ остаётся как есть.
 */
function planSettingsMigration(settings, renameMap) {
  const renames = [];
  const skipped = [];
  for (const [from, to] of Object.entries(renameMap).sort(([a], [b]) => a.localeCompare(b))) {
    if (typeof to !== 'string' || !to.trim()) throw new TypeError('migrateSettings.renameMap: для «' + from + '» нужен непустой новый ключ');
    if (from === to) throw new TypeError('migrateSettings.renameMap: «' + from + '» переименован сам в себя');
    if (!settings.has(from)) continue;
    if (settings.has(to)) {
      skipped.push({ from, reason: 'duplicate' });
      continue;
    }
    const value = settings.get(from, undefined);
    try {
      if (value === undefined) throw new TypeError('значение не читается');
      validateSetting(to, value);
    } catch {
      skipped.push({ from, reason: 'invalid' });
      continue;
    }
    renames.push({ from, to, value });
  }
  return { renames, skipped };
}

/**
 * Миграция устаревших ключей settings по карте переименований (k5191).
 * Каждая пара старый → новый: если новый ключ уже есть - старый удаляется (duplicate),
 * иначе значение переносится с валидацией по реестру §6.6 (invalid - ключ не трогается).
 * Ключи вне карты не трогаются; всё применяется одной транзакцией, повтор идемпотентен.
 * dryRun=true только строит план и ничего не пишет.
 * Возврат: renamed [{from, to}], skipped [{from, reason: duplicate|invalid}].
 */
export function migrateSettings(db, { renameMap = SETTINGS_RENAME_MAP, dryRun = false } = {}) {
  if (!isPlainObjectValue(renameMap)) throw new TypeError('migrateSettings.renameMap: объект «старый ключ → новый» обязателен');
  if (typeof dryRun !== 'boolean') throw new TypeError('migrateSettings.dryRun: true или false');
  const settings = createSettingsRepository(db);
  const run = () => {
    const { renames, skipped } = planSettingsMigration(settings, renameMap);
    if (!dryRun) {
      for (const { from, to, value } of renames) {
        settings.set(to, value);
        settings.remove(from);
      }
      for (const { from, reason } of skipped) {
        if (reason === 'duplicate') settings.remove(from);
      }
    }
    return { renamed: renames.map(({ from, to }) => ({ from, to })), skipped };
  };
  return dryRun ? run() : withTransaction(db, run);
}