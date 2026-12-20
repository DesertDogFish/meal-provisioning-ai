/**
 * Дефолты конфигурации режима: значения пакета, когда проект ничего не задал.
 *
 * Проект переопределяет их в .dsh-orchestrator.json (отслеживаемый файл в корне).
 * scripts/process-config.json читается на время перехода как legacy-источник: проектный
 * файл сильнее по каждому ключу, старый не удаляется до полного перехода.
 * Форма - прежняя форма process-config.json: pool (вместе с branch и review*), workers,
 * gates, liteWork, agents, ownerApprovals. Числа совпадают с владельцами правил:
 * coder-pool.mjs (пул), review-first.mjs (Review), process-card.mjs (слоты), push-gate.mjs
 * (ворота), review-policy.mjs (порог ревью), agent-lifecycle.mjs (жизнь агента).
 */

/** Порог ревью по строкам: один владелец - здесь, review-policy.mjs реэкспортирует. */
export const DEFAULT_REVIEW_MIN_LINES = 10;

const isIntAtLeast = (min) => (value) => (Number.isInteger(value) && value >= min ? true : 'целое >= ' + min);
const isBoolean = (value) => (typeof value === 'boolean' ? true : 'true|false');
const isText = (value) => (typeof value === 'string' ? true : 'строка');
const isStringList = (value) => (Array.isArray(value) && value.every((item) => typeof item === 'string')
  ? true : 'массив строк');
// k5980: сторона продукта - как узнать её пути и чем прогнать тесты.
const isTestCommands = (value) => (Array.isArray(value) && value.every((item) => item
  && typeof item === 'object'
  && typeof item.side === 'string' && item.side.trim()
  && typeof item.command === 'string' && item.command.trim()
  && ['vitest', 'maven'].includes(item.parser))
  ? true : 'массив { side, command, parser: vitest|maven, prefixes?, cwd?, envFile? }');

/** Схема известных ключей: секция -> ключ -> проверка (true или описание ожидаемого).
 * Незнакомые ключи не проверяются, но сохраняются: схема не должна терять данные при импорте. */
export const CONFIG_SCHEMA = Object.freeze({
  pool: Object.freeze({
    models: (value) => (Array.isArray(value) && value.every((unit) => unit
      && typeof unit.model === 'string' && unit.model.trim() && Number.isInteger(unit.count) && unit.count >= 1)
      ? true : 'массив { model: строка, count: целое >= 1 }'),
    branch: (value) => (typeof value === 'string' && value.trim() ? true : 'непустая строка (ветка цикла)'),
    worktreePolicy: isText,
    reviewRequiredForUi: isBoolean,
    uiCardsOnlyForImageModels: isBoolean,
    reviewMinPriority: (value) => (['low', 'medium', 'high', 'critical'].includes(value)
      ? true : 'low|medium|high|critical'),
    reviewMinLines: isIntAtLeast(0),
  }),
  workers: Object.freeze({
    processWipLimit: isIntAtLeast(1),
    reviewWipLimit: isIntAtLeast(0),
    reviewFirst: isBoolean,
  }),
  gates: Object.freeze({ unpushedMainMinutes: isIntAtLeast(0), forbidBypass: isBoolean }),
  liteWork: Object.freeze({
    enabled: isBoolean,
    skipPlan: isBoolean,
    skipReview: isBoolean,
    brief: (value) => (value === 'minimal' ? true : 'minimal'),
    nonUiOnly: isBoolean,
    maxFiles: isIntAtLeast(1),
    maxLines: isIntAtLeast(1),
  }),
  agents: Object.freeze({ maxSessionMinutes: isIntAtLeast(0), maxWorkersWarn: isIntAtLeast(1) }),
  // k6022: автозакрытие Done-итераций - границы те же, что у реестра settings.
  autoIteration: Object.freeze({
    enabled: isBoolean,
    limit: (value) => (Number.isInteger(value) && value >= 1 && value <= 50 ? true : 'целое 1..50'),
    timeoutSec: (value) => (Number.isInteger(value) && value >= 10 && value <= 600 ? true : 'целое 10..600'),
    maxAttempts: (value) => (Number.isInteger(value) && value >= 1 && value <= 20 ? true : 'целое 1..20'),
    backoffSec: (value) => (Array.isArray(value) && value.length >= 1 && value.length <= 10
      && value.every((item) => Number.isInteger(item) && item >= 1)
      ? true : 'массив целых >= 1 (1-10 ступеней)'),
  }),
  // k5977: раскладка продукта - только по явной настройке, не хардкодом в рантайме.
  product: Object.freeze({
    scriptsDir: isText,
    skillsDir: isText,
    prePush: (value) => (Array.isArray(value) && value.every((item) => typeof item === 'string')
      ? true : 'массив имён продуктовых скриптов'),
    projectName: isText,
    sourcePrefixes: isStringList,
    moneyPaths: isStringList,
    rulePaths: isStringList,
    migrationPath: isText,
    testCommands: isTestCommands,
    typecheckInclude: isStringList,
    coverageInclude: isStringList,
  }),
  ownerApprovals: Object.freeze({
    enabled: isBoolean,
    by: isText,
    since: (value) => (value === null || typeof value === 'string' ? true : 'null или ISO-дата'),
    quote: isText,
    maxAgeHours: isIntAtLeast(1),
  }),
});

/** Полный набор дефолтов: без проектного файла режим работает на нём. */
export const DEFAULT_CONFIG = Object.freeze({
  pool: Object.freeze({
    branch: 'main',
    reviewRequiredForUi: true,
    uiCardsOnlyForImageModels: true,
    reviewMinPriority: 'high',
    reviewMinLines: DEFAULT_REVIEW_MIN_LINES,
  }),
  workers: Object.freeze({ processWipLimit: 1, reviewWipLimit: 2, reviewFirst: true }),
  // k5949: обходы запрещены, только если владелец включил ручку явно.
  gates: Object.freeze({ unpushedMainMinutes: 30, forbidBypass: false }),
  liteWork: Object.freeze({
    enabled: false, skipPlan: true, skipReview: true, brief: 'minimal', nonUiOnly: true, maxFiles: 3, maxLines: 40,
  }),
  agents: Object.freeze({ maxSessionMinutes: 60, maxWorkersWarn: 12 }),
  // k5977: каталог продуктовых скриптов и проверки pre-push; [] и '' отключают вызовы продукта.
  // k5978: каталог проектных (доменных) скилов; отсутствие каталога или '' отключают подсказку.
  // k5980: раскладка продукта пустая по умолчанию - проект объявляет её сам: пустой
  // список отключает соответствующую проверку (продукт-путей нет), а не угадывает чужие.
  product: Object.freeze({
    scriptsDir: 'scripts',
    skillsDir: 'skills',
    prePush: ['check-coverage-include', 'ci-local'],
    projectName: '',
    sourcePrefixes: Object.freeze([]),
    moneyPaths: Object.freeze([]),
    rulePaths: Object.freeze([]),
    migrationPath: '',
    testCommands: Object.freeze([]),
    typecheckInclude: Object.freeze([]),
    coverageInclude: Object.freeze([]),
  }),
  ownerApprovals: Object.freeze({ enabled: false, by: 'owner', since: null, quote: '', maxAgeHours: 24 }),
});
