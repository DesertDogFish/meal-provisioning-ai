/**
 * k5955: каталог настроек панели S6 - слой метаданных между store-реестром и экраном.
 *
 * Здесь три вещи, которые нужны и экрану, и тестам, и не должны дублироваться по JSX:
 *   1. реестр ключей - тип контрола, подпись и человеческое описание;
 *   2. уровень строки (tier): ручная настройка, панельная, алиас, производная (только
 *      просмотр) или устаревшая - порядок показа и причина read-only;
 *   3. факты строки: диапазон/значения, что произойдёт при смене и кто читает ключ.
 *
 * Модуль чистый: только settings-audit.mjs (тот же аудит, что у сервера), без node-API,
 * поэтому его целиком забирает клиентская сборка.
 */
import { deprecatedSettingReason, settingAudit } from '../../lib/store/settings-audit.mjs'

/* ---------- реестр §6.6: тип, границы и описание ключа ---------- */

const bool = (label, hint) => ({ kind: 'boolean', label, hint })
const int = (label, hint, min, max) => ({ kind: 'number', label, hint, min, max, integer: true })
const dec = (label, hint, min, max) => ({ kind: 'number', label, hint, min, max })
const str = (label, hint, extra = {}) => ({ kind: 'string', label, hint, ...extra })
const sel = (label, hint, options, labels) => ({ kind: 'select', label, hint, options, labels })
const secret = (label, hint) => ({ kind: 'secret', label, hint })
const json = (label, hint, valueType) => ({ kind: 'json', label, hint, valueType })
const readonly = (label, hint) => ({ kind: 'readonly', label, hint })

/** Ключи раздела: один список на секцию, чтобы реестр читался как S6-навигация. */
function registryOf(section, specs) {
  return Object.entries(specs).map(([key, spec]) => [key, { section, ...spec }])
}

/**
 * Все ключи реестра §6.6 (включая устаревшие и алиасы): метаданные есть у каждого,
 * а показывает или прячет строку tier. Порядок внутри секции - порядок объявления.
 */
export const REGISTRY = new Map([
  ...registryOf('models', {
    'pool.models': json('Модели пула', 'Состав пула: модель, число слотов, предел кодеров (maxWorkers) и поддержка картинок. Штука модели = 1 кодер + 1 ревьюер.', 'array'),
    'pool.branch': str('Ветка цикла среза', 'Ветка, куда мержатся принятые срезы и откуда идёт пуш и CI.'),
    'pool.slotSemantics': sel('Слот пула', 'Как считается слот: exclusive - один кодер, pair - кодер и ревьюер одной модели.', ['exclusive', 'pair'], { exclusive: 'Один кодер', pair: 'Кодер + ревьюер' }),
    'pool.approvedBy': str('Пул согласовал', 'Кто согласовал текущий состав пула (имя владельца).'),
    'pool.date': str('Дата согласования', 'Когда согласован состав пула; пара к approvedBy.'),
    'pool.deliverySince': str('Политика ревью с даты', 'С этой даты Done-карточки проверяются политикой ревью (approve с коммитом).'),
    'pool.reviewSince': str('Обязательное ревью с даты', 'С этой даты карточки проверяются политикой обязательного ревью.'),
    'pool.worktreePolicy': str('Политика worktree', 'Кому выделять изолированное дерево: all-coders - каждому кодеру.'),
    'pool.reviewRequiredForUi': bool('Ревью для UI', 'Обязательно ли ревью для UI и вёрстки.'),
    'pool.uiCardsOnlyForImageModels': bool('UI - только моделям с картинками', 'UI-карточки при кодинге и ревью отдавать только моделям с поддержкой изображений, если такие есть в пуле.'),
    'pool.reviewMinPriority': sel('Ревью от критичности', 'С этой критичности карточка обязательно идёт через ревьюера.', ['low', 'medium', 'high', 'critical'], { low: 'Низкая', medium: 'Средняя', high: 'Высокая', critical: 'Критическая' }),
    'pool.reviewMinLines': int('Мин. строк для ревью', 'Мелкий не-UI фикс короче N строк ревью не требует (кроме гейтов, денег и миграций).', 0, 9007199254740991),
    'pool.midSessionChange': json('Смена пула в сессии', 'Можно ли менять состав пула посреди сессии и с чьим апрувом.', 'object'),
    'pool.ciReserve': json('CI-резерв', 'Временное расширение пула под CI-only карточки, пока CI красный.', 'object'),
    'workers.processWipLimit': int('Процессных в работе', 'Сколько процессных карточек может идти одновременно.', 1, 64),
    'workers.reviewWipLimit': int('Лимит Review', 'Сколько карточек держать в Review, пока новые старты кодеров запрещены.', 0, 64),
    'workers.reviewFirst': bool('Сначала ревью', 'Новые кодеры не стартуют, пока Review не разгрузится.'),
    'review.wipLimit': int('Лимит Review (алиас)', 'Старое имя workers.reviewWipLimit: читается, если канон не задан.', 1, 10),
    'agents.maxSessionMinutes': int('Максимальная сессия', 'Минут жизни агента до пересоздания по TTL.', 1, 1440),
    'agents.maxContextTokens': int('Контекст агента', 'Порог контекста, после которого сессия сворачивается.', 0, 9007199254740991),
    'agents.maxWorkersWarn': int('Порог воркеров', 'Предупреждение о числе кодеров на модель.', 1, 64),
    'agents.stalePingMin': int('Порог зависания', 'Минут без контакта с агентом до пометки «завис».', 1, 120),
    'agents.stallMin': int('Порог перехвата', 'Минут без действий, файлов и отчёта до признака «завис» и штатного перехвата.', 1, 1440),
    'agent.reuse': bool('Переиспользовать агентов', 'Живой агент вместо нового на каждую карточку.'),
  }),
  ...registryOf('access', {
    'git.token': secret('Git-токен', 'Чтение и запись репозитория. Текущее значение не показывается - только флаг «задан».'),
    'access.dataAuth': bool('Требовать data-токен', 'Токен обязателен даже с loopback-адреса.'),
    'access.tokenHash': readonly('Хэш data-токена', 'Значение не отдаётся: только флаг «задан».'),
    'secretKeySource': sel('Источник ключа секретов', 'Откуда берётся ключ шифрования секретов.', ['env', '.dsh/.secret']),
  }),
  ...registryOf('board', {
    'board.mode': sel('Режим доски', 'Отображение доски в панели: kanban - колонки, release - по релизам.', ['kanban', 'release'], { kanban: 'Канбан', release: 'Релизы' }),
    'board.intakeOpen': bool('Принимать из Triage', 'Открыт ли вход новым карточкам в первой колонке.'),
    'board.stop': bool('Стоп-кран доски', 'Останавливает спавн и работу оркестратора до выключения.'),
    'board.doneLimit': int('Лимит Done', 'Сколько завершённых карточек держать на доске.', 0, 1000),
    'board.archiveAfterDays': int('Архив: порог, дней', 'После порога карточка уходит в архив.', 0, 3650),
    'board.theme': sel('Тема', 'Тема панели.', ['system', 'light', 'dark'], { system: 'Системная', light: 'Светлая', dark: 'Тёмная' }),
    'board.density': sel('Плотность', 'Плотность интерфейса.', ['comfortable', 'compact'], { comfortable: 'Комфортная', compact: 'Компактная' }),
  }),
  ...registryOf('flow', {
    'flow.presets': json('Пресеты флоу', 'Этапы и переходы пресетов.', 'array'),
    'flow.types': json('Типы карточек', 'Цвет, пресет, Testing и картинки каждого типа.', 'array'),
    'flow.manualMode': bool('Ручной режим флоу', 'Останавливать переходы до решения оркестратора.'),
  }),
  ...registryOf('release', {
    'release.sourceBranch': str('Исходная ветка', 'Интеграционная ветка, откуда берётся релиз.'),
    'release.branchPattern': str('Шаблон релизной ветки', 'Имя релизной ветки по шаблону.'),
    'release.targetBranch': str('Целевая ветка', 'Куда мержится релиз.'),
    'release.checks': json('Проверки релиза', 'Команда, обязательность, таймаут и when каждой проверки.', 'array'),
    'release.ciTimeoutMin': int('Таймаут CI', 'Сколько минут ждать CI релиза.', 1, 240),
    'release.pushBy': sel('Кто пушит релиз', 'Владелец, оркестратор или автоматически.', ['owner', 'orchestrator', 'auto'], { owner: 'Владелец', orchestrator: 'Оркестратор', auto: 'Автоматически' }),
    'release.gitProvider': sel('Провайдер', 'auto - GitHub при токене, иначе manual.', ['auto', 'github', 'manual'], { auto: 'Авто', github: 'GitHub', manual: 'Вручную' }),
    'release.autoPush': bool('Авто-пуш', 'Пушить срез после зелёных проверок.'),
    'release.autoMergePr': bool('Авто-мерж ПР', 'Мержить ПР после зелёного CI и approve.'),
    'release.blockRemindMin': int('Напоминание блокировки', 'Как часто напоминать о заблокированных мержах.', 0, 1440),
    'integrate.preCheck': bool('Проверки перед интеграцией', 'Гонять проверки перед мержем среза.'),
    'gates.forbidBypass': bool('Запрет обходов', 'Закрывает обходные маршруты настроек: менять только штатным инструментом. Выключать может только владелец.'),
    'gates.unpushedMainMinutes': int('Незапушенный main, мин', 'Сколько минут ветка цикла может быть впереди origin до красного guard.', 0, 9007199254740991),
  }),
  ...registryOf('automation', {
    'automation.autoRetry': bool('Авто-ретраи', 'Повторять упавшие проверки до двух раз.'),
    'automation.failoverModels': bool('Failover моделей', 'Переводить карточку на резервную модель при сбое провайдера.'),
    'automation.sandboxWrite': sel('Режим записи', 'Права песочницы: full, confirm или readonly.', ['full', 'confirm', 'readonly'], { full: 'Полный доступ', confirm: 'С подтверждением', readonly: 'Только чтение' }),
    'automation.agentCannotChangeSettings': bool('Агент не меняет настройки', 'Воркеры могут только предложить изменение.'),
    'automation.leadCanChangeSettings': bool('Оркестратор меняет по команде', 'Только по явной команде владельца из чата.'),
    'automation.errorBudgetWindowCards': int('Окно бюджета ошибок', 'Сколько карточек смотреть для доли красных.', 5, 200),
    'automation.errorBudgetMaxRedPct': int('Бюджет ошибок, %', 'Порог красных в окне бюджета.', 1, 100),
    'liteWork.enabled': bool('Lite-поток', 'Простая не-UI задача без плана и отдельного ревью.'),
    'liteWork.nonUiOnly': bool('Lite только не-UI', 'Запрещать lite-поток, если срез трогает UI-файлы.'),
    'liteWork.maxFiles': int('Lite: файлов', 'Потолок файлов в lite-срезе.', 1, 1000),
    'liteWork.maxLines': int('Lite: строк', 'Потолок изменённых строк в lite-срезе.', 1, 100000),
    'liteWork.skipPlan': bool('Lite без плана', 'Идти без плана и апрува (решается кодом lite-потока).'),
    'liteWork.skipReview': bool('Lite без ревью', 'Не требовать отдельного ревью (решается кодом lite-потока).'),
    'liteWork.brief': sel('Lite: бриф', 'Состав брифа lite-задачи.', ['minimal']),
    'brief.injectKb': dec('Инжект, КБ', 'Потолок размера инжект-секции брифа в килобайтах.', 0, 1024),
    'brief.injectBlocks': int('Инжект, блоков', 'Потолок числа блоков инжекта в брифе.', 0, 10000),
    'injectKb': dec('Инжект, КБ (алиас)', 'Старое имя бюджета инжекта; читается, если не задан brief.injectKb.', 0, 1024),
    'injectBlocks': int('Инжект, блоков (алиас)', 'Старое имя числа блоков; читается, если не задан brief.injectBlocks.', 0, 10000),
    'ownerApprovals.enabled': bool('Согласование владельца', 'Требовать согласование владельца для рискованных действий.'),
    'ownerApprovals.by': str('Согласовал', 'Кто выдал согласование.'),
    'ownerApprovals.since': str('Согласование с', 'С какого времени согласование действует.'),
    'ownerApprovals.quote': str('Цитата команды', 'Цитата команды владельца, на которой основано согласование.'),
    'ownerApprovals.maxAgeHours': int('Свежесть согласования, ч', 'Сколько часов согласование считается свежим.', 1, 8760),
    'tick.intervalSec': int('Интервал тика', 'Период тика оркестратора, секунд.', 1, 3600),
    'autoIteration.enabled': bool('Автозакрытие итераций', 'Тик только ставит Done-карточку в очередь, а отдельный worker закрывает итерацию.'),
    'autoIteration.limit': int('Автозакрытие: карточек за тик', 'Сколько Done-карточек ставить в очередь за один тик.', 1, 50),
    'autoIteration.timeoutSec': int('Автозакрытие: таймаут, с', 'Жёсткий предел работы worker на карточку: после него процесс с деревом убивается.', 10, 600),
    'autoIteration.maxAttempts': int('Автозакрытие: попыток', 'Сколько раз повторять сбой до блокировки и ручного requeue.', 1, 20),
    'autoIteration.backoffSec': json('Автозакрытие: backoff, с', 'Рост паузы между попытками в секундах (массив целых).', 'array'),
    'boardPing.enabled': bool('Пинг доски', 'Раз в N тиков будить оркестратора коротким сообщением: сколько карточек ждёт и сколько слотов пула свободно.'),
    'boardPing.everyTicks': int('Пинг: каждый N-й тик', 'Ритм пинга в тиках: при интервале 60 с и 5 - раз в 5 минут.', 1, 1000),
    'boardPing.quietWhenUnchanged': bool('Пинг без повторов', 'При простое и неизменных числах молчать, напоминая раз в heartbeatMin минут.'),
    'boardPing.heartbeatMin': int('Пинг: heartbeat, мин', 'Максимальная пауза между напоминаниями при простое; 0 - напоминать каждый раз.', 0, 1440),
    'suspended.remindMin': int('Напоминание suspended', 'Как часто напоминать о suspended-карточках.', 0, 1440),
    'prev.waitRemindMin': int('Ожидание prev', 'Сколько минут ждать prev-карточку перед напоминанием.', 1, 10080),
    'orchestration.singleOrchestrator': bool('Один оркестратор', 'Один оркестратор на проект.'),
    'stages.required': bool('Требовать замеры этапов', 'Агент обязан писать stage-замеры.'),
    'slice.maxFiles': int('Файлов в срезе', 'Сколько файлов может менять один срез.', 1, 20),
    'retry.backoff': sel('Паузы повторов', 'Интервалы повторов в секундах.', ['10/30/60', '30/60/120']),
    'brief.injectLimit': sel('Что в брифе', 'Только id (ids) или полные тексты (full).', ['ids', 'full'], { ids: 'Только id', full: 'Полные тексты' }),
    'worktree.syncBeforeCommit': bool('Синхронизация worktree', 'Синхронизировать с веткой перед коммитом.'),
    'agentCannotChangeSettings': bool('Легаси: агент не меняет', 'Старое имя automation.agentCannotChangeSettings для старых БД.'),
    // k5980: раскладка продукта - данные проекта; пустые списки отключают соответствующую проверку.
    'product.scriptsDir': str('Каталог скриптов продукта', 'Где лежат продуктовые проверки (pre-push, guard); пусто - вызовы продукта отключены.'),
    'product.skillsDir': str('Каталог скилов проекта', 'Проектные (доменные) скилы для брифа; пусто - подсказка отключена.'),
    'product.prePush': json('Проверки pre-push', 'Имена продуктовых проверок перед пушем.', 'array'),
    'product.projectName': str('Имя проекта', 'Подпись проекта в панели и User-Agent git-провайдера; пусто - имя по умолчанию.'),
    'product.sourcePrefixes': json('Пути исходников', 'Префиксы продукт-путей (src/, backend/…): guard и scope отличают продукт от процесса.', 'array'),
    'product.moneyPaths': json('Денежные файлы', 'Точки денежной логики: их правка всегда идёт через ревью.', 'array'),
    'product.rulePaths': json('Файлы правил', 'Файлы правил и гейтов: их правка всегда идёт через ревью.', 'array'),
    'product.migrationPath': str('Путь миграций', 'Префикс каталога миграций БД: такие файлы идут через ревью; пусто - не выделяются.'),
    'product.testCommands': json('Команды тестов', 'Стороны продукта: префиксы путей, команда, каталог, env и разбор вывода.', 'array'),
    'product.typecheckInclude': json('Typecheck: include', 'Glob-шаблоны файлов для tsc своего среза.', 'array'),
    'product.coverageInclude': json('Coverage: include', 'Файлы конфигурации покрытия для проверки coverage-include.', 'array'),
  }),
  ...registryOf('experiments', {
    'experiments.painWeights': json('Веса боли', 'Вес каждой метрики в функции боли.', 'object'),
    'experiments.maxConcurrent': int('maxConcurrent', 'Сколько экспериментов идёт одновременно.', 1, 16),
    'experiments.nStopCards': int('nStop карточек', 'Сколько карточек на руку до остановки.', 1, 1000),
    'experiments.nStopEvents': int('nStop событий', 'Сколько событий на руку до остановки.', 1, 10000),
    'experiments.killCriterion': dec('kill-критерий', 'Доля ухудшения, при которой эксперимент останавливается (0..1).', 0, 1),
    'experiments.calibrationWindow': int('Окно калибровки', 'Окно калибровки k, карточек; 0 - вся история.', 0, 180),
    'improvements.injectLimit': int('Улучшений в бриф', 'Сколько улучшений инжектится в бриф за раз.', 1, 50),
    'improvements.openWindowHours': int('Окно выбора пути, ч', 'Сколько часов открытое улучшение ждёт выбора пути.', 1, 720),
    'improvements.effectWindowDays': int('Окно эффекта, дней', 'Сколько дней длится оценка эффекта улучшения.', 1, 90),
    'improvements.minSamples': int('Мин. наблюдений', 'Минимум наблюдений для вердикта по улучшению.', 2, 100),
  }),
  ...registryOf('data', {
    'storage.maxDbBytes': int('Предел базы', 'Предел размера базы, байт.', 256 * 1024 * 1024, 1024 * 1024 * 1024),
    'storage.backupKeep': int('Хранить backup', 'Сколько backup-копий держать.', 1, 100),
    'storage.eventsDays': int('События, дней', 'Сколько дней хранить события.', 1, 3650),
    'storage.measurementDays': int('Замеры, дней', 'Сколько дней хранить замеры.', 1, 3650),
    'storage.retentionDays': int('Ретенция журнала', 'Общая ретенция событий, дней; 0 - хранить всё.', 0, 9007199254740991),
    'storage.pruneToMb': int('Prune до', 'До какого размера чистить базу, МБ; 0 - не чистить.', 0, 9007199254740991),
    'journals.metrics': str('Журнал метрик', 'Путь журнала метрик итераций.'),
    'journals.retro': str('Журнал ретро', 'Путь журнала ретро.'),
    'journals.cycle': str('Журнал цикла', 'Путь журнала цикла улучшений.'),
    'journals.raw': str('Сырые записи', 'Путь сырых записей журнала.'),
    'journals.reviews': str('Журнал ревью', 'Путь журнала вердиктов ревью.'),
    'journals.archive': str('Архив журналов', 'Куда ротация складывает старые записи.'),
    'migration.complete': readonly('Миграция завершена', 'Маркер полноты переноса доски в store.'),
    'migration.at': readonly('Миграция: время', 'Когда маркер записан.'),
    'migration.counts': readonly('Миграция: числа', 'Карточки, комментарии и замеры на момент переноса.'),
  }),
])

/** Ключи с пространством имён: роль Соула, вставки и произвольные secret.*. */
const KEY_PATTERNS = Object.freeze([
  { pattern: /^role\.soul\./, spec: { section: 'soul', kind: 'readonly', label: 'Соул роли', hint: 'Правится в разделе «Роли и Соул».' } },
  { pattern: /^role\.insertions\./, spec: { section: 'soul', kind: 'readonly', label: 'Вставки роли', hint: 'Правятся в разделе «Роли и Соул».' } },
  { pattern: /^secret\./, spec: { section: 'access', kind: 'secret', label: 'Секрет', hint: 'Значение не отдаётся: только флаг «задан».' } },
])

/** Вид контрола по типу строки реестра хоста (number/select/secret/json/…). */
function kindOfType(type, editable) {
  if (editable === false) return 'readonly'
  switch (type) {
    case 'boolean': return 'boolean'
    case 'number': return 'number'
    case 'select': return 'select'
    case 'secret': return 'secret'
    case 'json': return 'json'
    default: return 'string'
  }
}

/** Вид контрола по значению: реестр сервера может знать больше, чем копия клиента. */
function inferKind(value) {
  if (typeof value === 'boolean') return 'boolean'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'string') return 'string'
  if (value !== null && typeof value === 'object' && !Array.isArray(value) && typeof value.set === 'boolean') return 'secret'
  return 'json'
}

/** Секции экрана - их id приходят из settings.jsx; каталог не зависит от JSX. */
const SECTION_IDS = Object.freeze(['models', 'access', 'board', 'flow', 'release', 'automation', 'notifications', 'experiments', 'data', 'all', 'soul'])
const SECTIONS_SOME = (id) => typeof id === 'string' && SECTION_IDS.includes(id)

/** Секция строки: явная у хоста, затем префикс ключа, иначе «все». */
function sectionFor(key, entry) {
  if (SECTIONS_SOME(entry?.section)) return entry.section
  const prefix = String(key ?? '').split('.')[0]
  return SECTIONS_SOME(prefix) ? prefix : 'all'
}

/**
 * Метаданные ключа: точный клиентский реестр, строка хоста (section/type/description),
 * пространство имён или честная догадка по значению.
 */
export function settingMeta(key, value, entry) {
  const known = REGISTRY.get(key)
  const audit = settingAudit(key)
  // k5954: устаревший ключ показывается только для чтения с причиной, а не живым контролом.
  const reason = entry?.deprecated === true || audit?.verdict === 'deprecated'
    ? (entry?.description || deprecatedSettingReason(key) || 'ключ не читается кодом')
    : null
  if (reason) {
    const hint = String(reason).replace(/^Устарело:\s*/, '')
    return { ...(known ?? { section: sectionFor(key, entry), label: key }), kind: 'readonly', hint: 'Устарело: ' + hint }
  }
  if (audit?.verdict === 'alias') {
    const base = known ?? { section: sectionFor(key, entry), label: key }
    const canon = canonicalKeyOf(key)
    return { ...base, kind: 'readonly', hint: (base.hint ? base.hint + ' ' : '') + 'Алиас: канон ' + canon + '.' }
  }
  if (known) return known
  const pattern = KEY_PATTERNS.find((rule) => rule.pattern.test(key))
  if (pattern) return pattern.spec
  if (entry?.section || entry?.type) {
    return {
      section: SECTIONS_SOME(entry.section) ? entry.section : 'all',
      kind: kindOfType(entry.type, entry.editable),
      label: String(key).replace(/^process\./, ''),
      hint: entry.description || (entry.source && entry.source !== 'store' ? 'Настройка процесса: значение из ' + entry.source + '.' : undefined),
    }
  }
  const section = sectionFor(key)
  return { section, kind: inferKind(value), label: key, hint: 'Ключа нет в клиентском реестре: тип выведен из значения.', unknown: true }
}

/* ---------- уровни строки: ручная / панельная / алиас / производная / устаревшая ---------- */

/** Порядок показа: ручные сверху, затем панельные, служебные, производные и устаревшие. */
export const TIER_ORDER = Object.freeze(['manual', 'panel', 'alias', 'derived', 'deprecated'])

/** Подписи и пояснения уровней: одни и те же в секциях, фолдах и фильтрах. */
export const TIERS = Object.freeze({
  manual: Object.freeze({ title: 'Ручные настройки', badge: 'ручная', note: 'Меняется здесь: значение уходит в store через setting_change.' }),
  panel: Object.freeze({ title: 'Ручные настройки', badge: 'панель', note: 'Меняет только отображение панели.' }),
  alias: Object.freeze({ title: 'Служебные и алиасы', badge: 'алиас', note: 'Запасной ключ канона: правится канон, здесь только просмотр.' }),
  derived: Object.freeze({ title: 'Только просмотр', badge: 'просмотр', note: 'Производное или служебное значение: меняется в источнике, не здесь.' }),
  deprecated: Object.freeze({ title: 'Устаревшее', badge: 'устарело', note: 'Значение принимается ради старых БД, но код его не читает.' }),
})

/** Алиасы store: старое имя -> канон. Совпадает с data аудита k5954. */
export const ALIAS_CANON = Object.freeze({
  'review.wipLimit': 'workers.reviewWipLimit',
  'injectKb': 'brief.injectKb',
  'injectBlocks': 'brief.injectBlocks',
})

/**
 * Зеркала process.* -> ключ store. Только строки, которые collectSettings берёт из
 * store (source «store → …»): значения процесса из файлов и констант не дублируются.
 */
export const PROCESS_CANON = Object.freeze({
  'process.pool.branch': 'pool.branch',
  'process.pool.deliverySince': 'pool.deliverySince',
  'process.pool.reviewRequiredForUi': 'pool.reviewRequiredForUi',
  'process.pool.uiCardsOnlyForImageModels': 'pool.uiCardsOnlyForImageModels',
  'process.pool.reviewMinPriority': 'pool.reviewMinPriority',
  'process.pool.reviewMinLines': 'pool.reviewMinLines',
  'process.pool.worktreePolicy': 'pool.worktreePolicy',
  'process.processWipLimit': 'workers.processWipLimit',
  'process.reviewWipLimit': 'workers.reviewWipLimit',
  'process.reviewFirst': 'workers.reviewFirst',
  'process.gates.unpushedMainMinutes': 'gates.unpushedMainMinutes',
  'process.liteWork.enabled': 'liteWork.enabled',
  'process.liteWork.nonUiOnly': 'liteWork.nonUiOnly',
  'process.liteWork.maxFiles': 'liteWork.maxFiles',
  'process.liteWork.maxLines': 'liteWork.maxLines',
  'process.liteWork.skipPlan': 'liteWork.skipPlan',
  'process.liteWork.skipReview': 'liteWork.skipReview',
  'process.liteWork.brief': 'liteWork.brief',
})

/** Канонический ключ: алиас store или зеркало process.*; null - ключ самодостаточный. */
export function canonicalKeyOf(key) {
  return ALIAS_CANON[key] ?? PROCESS_CANON[key] ?? null
}

/** Уровень строки: deprecated важнее всего, затем алиас, readonly/производное, панель. */
export function tierOf(key, meta, entry, audit = settingAudit(key)) {
  if (entry?.deprecated === true || audit?.verdict === 'deprecated') return 'deprecated'
  if (audit?.verdict === 'alias') return 'alias'
  if (meta?.kind === 'readonly' || (entry?.editable === false && entry?.missing !== true)) return 'derived'
  if (audit?.verdict === 'panel') return 'panel'
  return 'manual'
}

/* ---------- факты строки: диапазон, эффект, потребитель, причина read-only ---------- */

/** Диапазон или допустимые значения контрола - человеческой строкой. */
export function describeRange(meta) {
  if (!meta) return 'не задано'
  switch (meta.kind) {
    case 'number': {
      const unit = meta.unit ? ' ' + meta.unit : ''
      if (meta.min !== undefined && meta.max !== undefined) return 'от ' + meta.min + ' до ' + meta.max + unit
      if (meta.min !== undefined) return 'не меньше ' + meta.min + unit
      if (meta.max !== undefined) return 'не больше ' + meta.max + unit
      return meta.integer ? 'целое число' : 'число'
    }
    case 'select':
      return (meta.options ?? []).map((option) => (meta.labels?.[option] ? option + ' (' + meta.labels[option] + ')' : option)).join(' · ') || 'нет вариантов'
    case 'boolean': return 'вкл / выкл'
    case 'secret': return 'новое значение; текущее не показывается'
    case 'json': return meta.valueType === 'array' ? 'JSON-массив' : meta.valueType === 'object' ? 'JSON-объект' : 'JSON'
    case 'readonly': return 'только просмотр'
    default: return 'строка'
  }
}

/**
 * Что произойдёт при смене. Точные формулировки для ключей, где последствие неочевидно;
 * для остальных - честное общее правило по типу контрола.
 */
const EFFECTS = Object.freeze({
  'pool.models': 'Меняет состав пула, число слотов и лимит кодеров. Действует на новые старты; живые агенты доработают текущий заход.',
  'pool.branch': 'Меняет ветку цикла: срезы мержатся сюда, отсюда идёт пуш и CI. Незапушенные коммиты старой ветки остаются.',
  'workers.processWipLimit': 'Ограничивает число одновременно идущих процессных карточек: лишние ждут в Todo.',
  'workers.reviewWipLimit': 'Сверх лимита новые кодеры не стартуют, пока Review не разгрузится.',
  'workers.reviewFirst': 'Включает правило «сначала ревью»: старт кодера ждёт разгрузки Review.',
  'board.mode': 'Меняет только отображение панели: серверная логика режим доски не читает.',
  'board.intakeOpen': 'false закрывает приём: новые карточки в первой колонке создать нельзя.',
  'board.stop': 'true останавливает спавн и работу оркестратора до выключения.',
  'git.token': 'Токен шифруется в store и не возвращается в UI; действует для следующих git-операций.',
  'access.dataAuth': 'true требует data-токен даже с loopback-адреса.',
  'gates.forbidBypass': 'true закрывает обходные маршруты настроек; выключить может только владелец.',
  'gates.unpushedMainMinutes': 'Guard краснеет, если ветка цикла впереди origin дольше N минут.',
  'liteWork.enabled': 'Включает или выключает lite-поток для новых срезов.',
  'liteWork.maxFiles': 'Срез больше N файлов перестаёт быть lite и идёт обычным путём.',
  'liteWork.maxLines': 'Срез длиннее N строк перестаёт быть lite и идёт обычным путём.',
  'brief.injectKb': 'Меняет бюджет инжекта: слишком большая секция обрезается по лимиту.',
  'brief.injectBlocks': 'Меняет число блоков инжекта, которые попадут в бриф.',
  'agents.maxSessionMinutes': 'Живая сессия свернётся по TTL и стартует заново при следующей работе.',
  'agents.stallMin': 'Меняет, через сколько минут без активности замер считается зависшим и перехватывается.',
  'storage.retentionDays': 'Следующий prune_run удалит события старше окна; 0 - хранить всё.',
})

export function describeEffect(key, meta, entry) {
  const audit = settingAudit(key)
  if (audit?.verdict === 'deprecated') return 'Ничего: ключ не читается кодом, значение хранится ради старых БД.'
  if (audit?.verdict === 'alias') return 'Меняет только запасное значение: канон ' + canonicalKeyOf(key) + ' важнее.'
  if (audit?.verdict === 'panel') return EFFECTS[key] ?? 'Меняет только отображение панели.'
  if (EFFECTS[key]) return EFFECTS[key]
  if (meta?.kind === 'readonly') return 'Значение меняется в источнике, не здесь.'
  if (meta?.kind === 'secret') return 'Секрет шифруется в store и не возвращается в UI; действует для следующих операций.'
  if (meta?.kind === 'boolean') return 'После сохранения включает или выключает поведение, которое читает ключ.'
  if (meta?.kind === 'number') return 'После сохранения сервер проверит диапазон и запишет число в store; читатели увидят новое значение.'
  if (meta?.kind === 'select') return 'После сохранения переключает режим на выбранное значение.'
  if (meta?.kind === 'json') return 'После сохранения список или объект заменяется целиком; сервер проверит форму.'
  if (meta?.kind === 'string') return 'После сохранения строка применяется к следующим операциям.'
  return 'После сохранения значение применяется к следующим операциям.'
}

/** Кто читает ключ: аудит k5954, источник строки процесса или честное «не размечен». */
export function describeConsumer(key, entry) {
  const audit = settingAudit(key)
  if (audit?.consumer) return audit.consumer
  if (entry?.source && entry.source !== 'store') return 'источник: ' + entry.source
  if (String(key).startsWith('process.')) return 'процесс guard (производное значение)'
  return 'в аудите не размечен'
}

/** Причина, почему строка только для просмотра; null - строка редактируемая. */
export function readonlyReasonOf(key, meta, entry, audit = settingAudit(key)) {
  if (entry?.deprecated === true || audit?.verdict === 'deprecated') {
    const reason = entry?.description && String(entry.description).startsWith('Устарело:')
      ? String(entry.description)
      : 'Устарело: ' + (deprecatedSettingReason(key) ?? 'ключ не читается кодом')
    return reason
  }
  if (audit?.verdict === 'alias') {
    return 'Алиас: канон ' + canonicalKeyOf(key) + '. Меняй канонический ключ, чтобы не было двух значений.'
  }
  if (entry?.missing === true) return 'Ключа нет в store: действует значение по умолчанию.'
  if (String(key).startsWith('process.')) {
    return 'Производное значение процесса' + (entry?.source ? ' (источник: ' + entry.source + ')' : '') + ': считается из store, файлов процесса и констант.'
  }
  if (key === 'board.columns') return 'Колонки и WIP-лимиты живут в таблице колонок: панель их не меняет.'
  if (String(key).startsWith('migration.')) return 'Маркер миграции пишется автоматически при переносе доски в store.'
  if (key === 'access.tokenHash') return 'Хэш data-токена не отдаётся: только флаг «задан».'
  if (String(key).startsWith('role.')) return 'Правится в разделе «Роли и Соул».'
  if (meta?.kind === 'readonly') return 'Ключ доступен только для просмотра.'
  return null
}

/**
 * Разложение реестра на уровни. Зеркала process.* прячутся: их значение уже стоит
 * в store-ключе (а если ключ не задан, оно показывается как «действует»).
 */
export function partitionEntries(entries = []) {
  const list = entries.map((entry) => ({ ...entry }))
  const byKey = new Map(list.map((entry) => [entry.key, entry]))
  const hidden = new Set()
  for (const entry of list) {
    if (!String(entry.key).startsWith('process.')) continue
    const canon = PROCESS_CANON[entry.key]
    const target = canon ? byKey.get(canon) : null
    if (!target) continue
    if (target.missing === true || target.value === undefined) {
      target.effective = { value: entry.value, source: entry.source ?? 'process', from: entry.key }
    }
    hidden.add(entry.key)
  }
  const buckets = { manual: [], panel: [], alias: [], derived: [], deprecated: [] }
  for (const entry of list) {
    if (hidden.has(entry.key)) continue
    const meta = settingMeta(entry.key, entry.value, entry)
    buckets[tierOf(entry.key, meta, entry)].push(entry)
  }
  return buckets
}

/** Значение по умолчанию для «не задано»: разумный старт контрола, не запись. */
export function defaultDraft(meta) {
  switch (meta?.kind) {
    case 'boolean': return false
    case 'number': return meta.min ?? 0
    case 'select': return (meta.options ?? [])[0] ?? ''
    case 'json': return meta.valueType === 'array' ? '[]' : '{}'
    default: return ''
  }
}

/** Группа строки в фолде «только просмотр»: process.pool.size -> process:pool. */
export function derivedGroupOf(entry) {
  const key = String(entry?.key ?? '')
  if (key.startsWith('process.')) {
    const rest = key.slice('process.'.length)
    const head = rest.split(/[.:]/)[0]
    return 'process:' + head
  }
  const dot = key.indexOf('.')
  return dot > 0 ? key.slice(0, dot) : 'общие'
}

const DERIVED_GROUP_TITLES = Object.freeze({
  'process:pool': 'Пул (производное)',
  'process:liteWork': 'Lite-поток (производное)',
  'process:journalKb': 'Журналы',
  'process:lint': 'Качество: lint',
  'process:dep': 'Качество: зависимости',
  'process:dup': 'Качество: дубли',
  'process:coverage-front': 'Покрытие фронта',
  'process:coverage-back': 'Покрытие бэка',
  'process:bundle': 'Бандл',
  'process:gates': 'Ворота процесса',
  'process:practices': 'Практики',
  'process:verdictN': 'Гипотезы',
  'process:deadlineRounds': 'Гипотезы',
  'process:staleAfter': 'Гипотезы',
  board: 'Доска',
  migration: 'Миграция',
  access: 'Доступ',
  role: 'Роли и Соул',
  secret: 'Секреты',
})

/** Заголовок группы фолда: известное имя или сам префикс. */
export function derivedGroupTitle(id) {
  return DERIVED_GROUP_TITLES[id] ?? id.replace(/^process:/, '')
}
