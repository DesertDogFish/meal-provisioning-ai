/**
 * S6 · Настройки: страница 06-settings макета provisions/orchestrator-panel-app
 * плюс S6.8 «Роли и Соул» (06b) и «История версий» (06c): разметка и CSS
 * разделов перенесены из макета, данные - с мока на реальные роуты панели.
 *
 * Маршруты: /settings (модели и лимиты по умолчанию), /settings/access,
 * /settings/experiments, /settings/soul, /settings/soul/history, /settings/all
 * и компактная секция «Все настройки» для /sidebar. path - hash-адрес: панель
 * живёт в iframe и не подключает react-router (так же устроен shell.jsx).
 *
 * Данные - только реальный транспорт client-src/transport.js: GET /settings
 * (дерево ключей реестра, секреты - только «задан/не задан») и POST /settings/change.
 * Роут смены вызывается через transport.call('settingsChange', ...): в карту ROUTES
 * транспорта он попадает при интеграции, а до неё честно отвечает NOT_CONNECTED.
 * Соул - GET /soul и soul_set / soul_insert / soul_restore тем же call.
 * Чего у панели нет (каталог профиля DSH, WIP колонок, показ и перевыпуск data-токена,
 * backup/prune, перенос и health реестра), экран пишет «не подключено» и не выдумывает
 * данные; журнал экспериментов читается GET /experiments.
 *
 * Валидация значения - по клиентской копии реестра §6.6: сервер проверяет то же
 * самое и остаётся единственным судьёй, копия нужна для подсказки до запроса.
 * CSS живёт строкой в styles/settings-css.js: сборка клиента - esbuild без CSS-загрузчика.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import SETTINGS_CSS from '../styles/settings-css.js'
import { createTransport, notConnected, ToolError } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'
import { Component as SettingsAccess } from './access.jsx'
import { deprecatedSettingReason } from '../../lib/store/settings-audit.mjs'

/** Главный маршрут экрана: остальные - разделы и подстраницы. */
export const path = '/settings'
export const label = 'Настройки'

/** Роли Соула: порядок и подписи - 06b-roles-soul макета. */
export const ROLES = Object.freeze([
  Object.freeze({ id: 'coder', name: 'Кодер', icon: 'i-cpu' }),
  Object.freeze({ id: 'reviewer', name: 'Ревьюер', icon: 'i-eye' }),
  Object.freeze({ id: 'tester', name: 'Тестировщик', icon: 'i-shield' }),
  Object.freeze({ id: 'orchestrator', name: 'Оркестратор', icon: 'i-user' }),
])

/** Разделы S6: id маршрута, подпись навигации и заголовок панели. */
export const SECTIONS = Object.freeze([
  Object.freeze({ id: 'models', nav: 'Модели и лимиты', icon: 'i-cpu', title: 'Модели и лимиты', description: 'Пул воркеров: модели, число слотов и лимиты агентов. Значения можно править.' }),
  Object.freeze({ id: 'access', nav: 'Доступ', icon: 'i-key', title: 'Доступ', description: 'Git-токен и доступ к данным. В UI показываются только флаги и источник секрета.' }),
  Object.freeze({ id: 'board', nav: 'Доска', icon: 'i-board', title: 'Доска', description: 'Что показывать на доске и как выглядит интерфейс.' }),
  Object.freeze({ id: 'flow', nav: 'Флоу и типы', icon: 'i-layers', title: 'Флоу и типы', description: 'Пресеты этапов и редактор типов карточек.' }),
  Object.freeze({ id: 'release', nav: 'Релиз и проверки', icon: 'i-flag', title: 'Релиз и проверки', description: 'Проверки, которые должны пройти до перехода карточки в Pre-release.' }),
  Object.freeze({ id: 'automation', nav: 'Автоматизация', icon: 'i-bolt', title: 'Автоматизация', description: 'Что оркестратор делает без участия человека.' }),
  Object.freeze({ id: 'notifications', nav: 'Уведомления', icon: 'i-bell', title: 'Уведомления', description: 'Какие события и по каким каналам приходят. Строка - событие, столбец - канал.' }),
  Object.freeze({ id: 'experiments', nav: 'Эксперименты', icon: 'i-activity', title: 'Эксперименты', description: 'Веса боли, параметры запуска и журнал экспериментов.' }),
  Object.freeze({ id: 'data', nav: 'Данные', icon: 'i-database', title: 'Данные', description: 'Где лежит база оркестратора и сколько места она занимает.' }),
  Object.freeze({ id: 'all', nav: 'Все настройки', icon: 'i-sliders', title: 'Все настройки', description: 'Реестр §6.6: значение, тип и описание каждого ключа. Секреты показываются флагом.' }),
  Object.freeze({ id: 'soul', nav: 'Роли и Соул', icon: 'i-user', title: 'Роли и Соул', description: 'Соул владельца, вставки оркестратора и история версий.' }),
])

/** Адрес раздела: hash-путь, который понимает sectionOfPath. */
export const PATH_BY_SECTION = Object.freeze(Object.fromEntries(SECTIONS.map((section) => [
  section.id,
  section.id === 'models' ? '/settings/models' : '/settings/' + section.id,
])))

/** Подмаршруты экрана для регистрации: каждый открывает тот же Component со своим путём. */
export const SUBROUTES = Object.freeze([
  ...SECTIONS.map((section) => Object.freeze({ path: PATH_BY_SECTION[section.id], label: section.nav })),
  Object.freeze({ path: '/settings/soul/history', label: 'История версий' }),
  Object.freeze({ path: '/sidebar', label: 'Все настройки в боковой панели' }),
])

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

const REGISTRY = new Map([
  ...registryOf('models', {
    'pool.models': json('Модели пула', 'Имя модели, слоты, maxWorkers и поддержка картинок.', 'array'),
    'pool.branch': str('Ветка цикла среза', 'Сюда интегрируются принятые срезы.'),
    'pool.slotSemantics': sel('Слот пула', 'exclusive - один кодер, pair - кодер и ревьюер одной модели.', ['exclusive', 'pair'], { exclusive: 'Один кодер', pair: 'Кодер + ревьюер' }),
    'review.wipLimit': int('Лимит Review', 'Сколько карточек в Review, пока новые старты кодеров запрещены.', 1, 10),
    'agents.maxSessionMinutes': int('Максимальная сессия', 'Минут жизни агента до пересоздания по TTL.', 1, 1440),
    'agents.maxContextTokens': int('Контекст агента', 'Порог контекста, после которого сессия сворачивается.', 0, Number.MAX_SAFE_INTEGER),
    'agents.maxWorkersWarn': int('Порог воркеров', 'Предупреждение о числе кодеров на модель.', 1, 64),
    'agents.stalePingMin': int('Порог зависания', 'Минут без контакта с агентом до пометки «завис».', 1, 120),
    'agents.stallMin': int('Порог перехвата', 'Минут без действий, файлов и отчёта до признака «завис» и штатного перехвата.', 1, 1440),
  }),
  ...registryOf('access', {
    'git.token': secret('Git-токен', 'Чтение и запись репозитория. Текущее значение не показывается.'),
    'access.dataAuth': bool('Требовать data-токен', 'Токен обязателен даже с loopback-адреса.'),
    'access.tokenHash': readonly('Хэш data-токена', 'Значение не отдаётся: только флаг «задан».'),
    'secretKeySource': sel('Источник ключа секретов', 'Откуда берётся ключ шифрования секретов.', ['env', '.dsh/.secret']),
  }),
  ...registryOf('board', {
    'board.mode': sel('Режим доски', 'kanban - обычный, release - по релизам.', ['kanban', 'release']),
    'board.intakeOpen': bool('Принимать из Triage', 'Открыт ли вход новым карточкам.'),
    'board.stop': bool('Стоп-кран доски', 'Останавливает работу оркестратора до выключения.'),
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
    'release.pushBy': sel('Кто пушит релиз', 'Владелец, оркестратор или автоматически.', ['owner', 'orchestrator', 'auto']),
    'release.gitProvider': sel('Провайдер', 'auto - GitHub при токене, иначе manual.', ['auto', 'github', 'manual'], { auto: 'Авто', github: 'GitHub', manual: 'manual' }),
    'release.autoPush': bool('Авто-пуш', 'Пушить срез после зелёных проверок.'),
    'release.autoMergePr': bool('Авто-мерж ПР', 'Мержить ПР после зелёного CI и approve.'),
    'release.blockRemindMin': int('Напоминание блокировки', 'Как часто напоминать о заблокированных мержах.', 0, 1440),
    'integrate.preCheck': bool('Проверки перед интеграцией', 'Гонять проверки перед мержем среза.'),
  }),
  ...registryOf('automation', {
    'automation.autoRetry': bool('Авто-ретраи', 'Повторять упавшие проверки до двух раз.'),
    'automation.failoverModels': bool('Failover моделей', 'Переводить карточку на резервную модель при сбое провайдера.'),
    'automation.sandboxWrite': sel('Режим записи', 'Права песочницы: full, confirm или readonly.', ['full', 'confirm', 'readonly'], { full: 'Полный доступ', confirm: 'С подтверждением', readonly: 'Только чтение' }),
    'automation.agentCannotChangeSettings': bool('Агент не меняет настройки', 'Воркеры могут только предложить изменение.'),
    'automation.leadCanChangeSettings': bool('Оркестратор меняет по команде', 'Только по явной команде владельца из чата.'),
    'automation.errorBudgetWindowCards': int('Окно бюджета ошибок', 'Сколько карточек смотреть для доли красных.', 5, 200),
    'automation.errorBudgetMaxRedPct': int('Бюджет ошибок, %', 'Порог красных в окне бюджета.', 1, 100),
    'tick.intervalSec': int('Интервал тика', 'Период тика оркестратора, секунд.', 1, 3600),
    'suspended.remindMin': int('Напоминание suspended', 'Как часто напоминать о suspended-карточках.', 0, 1440),
    'prev.waitRemindMin': int('Ожидание prev', 'Сколько минут ждать prev-карточку перед напоминанием.', 1, 10080),
    'orchestration.singleOrchestrator': bool('Один оркестратор', 'Один оркестратор на проект.'),
    'stages.required': bool('Требовать замеры этапов', 'Агент обязан писать stage-замеры.'),
    'slice.maxFiles': int('Файлов в срезе', 'Сколько файлов может менять один срез.', 1, 20),
    'retry.backoff': sel('Паузы повторов', 'Интервалы повторов в секундах.', ['10/30/60', '30/60/120']),
    'brief.injectLimit': sel('Что в брифе', 'Только id (ids) или полные тексты (full).', ['ids', 'full'], { ids: 'Только id', full: 'Полные тексты' }),
    'worktree.syncBeforeCommit': bool('Синхронизация worktree', 'Синхронизировать с веткой перед коммитом.'),
    'agent.reuse': bool('Переиспользовать агентов', 'Живой агент вместо нового на каждую карточку.'),
    'agentCannotChangeSettings': readonly('Легаси-алиас', 'Устаревший ключ: читается только для старых БД.'),
  }),
  ...registryOf('notifications', {
    'notifications.events': json('Матрица уведомлений', 'Событие × канал (чат, тост, звук).', 'object'),
    'notifications.sound': sel('Звук уведомления', 'Щелчок, уву или без звука.', ['click', 'uwu', 'none'], { click: 'Щелчок', uwu: 'Уву', none: 'Без' }),
    'notifications.volume': dec('Громкость', 'Громкость звука уведомлений, 0..1.', 0, 1),
  }),
  ...registryOf('experiments', {
    'experiments.painWeights': json('Веса боли', 'Вес каждой метрики в функции боли.', 'object'),
    'experiments.maxConcurrent': int('maxConcurrent', 'Сколько экспериментов идёт одновременно.', 1, 16),
    'experiments.nStopCards': int('nStop карточек', 'Сколько карточек на руку до остановки.', 1, 1000),
    'experiments.nStopEvents': int('nStop событий', 'Сколько событий на руку до остановки.', 1, 10000),
    'experiments.killCriterion': dec('kill-критерий', 'Доля ухудшения, при которой эксперимент останавливается (0..1).', 0, 1),
    'experiments.calibrationWindow': int('Окно калибровки', 'Окно калибровки k, карточек; 0 — вся история.', 0, 180),
  }),
  ...registryOf('data', {
    'storage.maxDbBytes': int('Предел базы', 'Предел размера базы, байт.', 256 * 1024 * 1024, 1024 * 1024 * 1024),
    'storage.backupKeep': int('Хранить backup', 'Сколько backup-копий держать.', 1, 100),
    'storage.eventsDays': int('События, дней', 'Сколько дней хранить события.', 1, 3650),
    'storage.measurementDays': int('Замеры, дней', 'Сколько дней хранить замеры.', 1, 3650),
    'storage.retentionDays': int('Ретенция журнала', 'Общая ретенция событий, дней; 0 - хранить всё.', 0, Number.MAX_SAFE_INTEGER),
    'storage.pruneToMb': int('Prune до', 'До какого размера чистить базу, МБ; 0 - не чистить.', 0, Number.MAX_SAFE_INTEGER),
  }),
  ...registryOf('data', {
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

/**
 * Метаданные ключа: точный клиентский реестр, строка хоста (section/type/description),
 * пространство имён или честная догадка по значению.
 */
export function settingMeta(key, value, entry) {
  const known = REGISTRY.get(key)
  // k5954: устаревший ключ показывается только для чтения с причиной, а не живым контролом.
  const reason = entry?.deprecated === true ? (entry.description || deprecatedSettingReason(key)) : null
  if (reason) {
    const hint = String(reason).replace(/^Устарело:\s*/, '')
    return { ...(known ?? { section: entry?.section ?? 'all', label: key }), kind: 'readonly', hint: 'Устарело: ' + hint }
  }
  if (known) return known
  const pattern = KEY_PATTERNS.find((rule) => rule.pattern.test(key))
  if (pattern) return pattern.spec
  if (entry?.section || entry?.type) {
    return {
      section: SECTIONS.some((item) => item.id === entry.section) ? entry.section : 'all',
      kind: kindOfType(entry.type, entry.editable),
      label: String(key).replace(/^process\./, ''),
      hint: entry.description || (entry.source && entry.source !== 'store' ? 'Настройка процесса: значение из ' + entry.source + '.' : undefined),
    }
  }
  const section = SECTIONS.some((item) => item.id === key.split('.')[0]) ? key.split('.')[0] : 'all'
  return { section, kind: inferKind(value), label: key, hint: 'Ключа нет в клиентском реестре: тип выведен из значения.', unknown: true }
}

/** Вид контрола по значению: реестр сервера может знать больше, чем копия клиента. */
function inferKind(value) {
  if (typeof value === 'boolean') return 'boolean'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'string') return 'string'
  if (value !== null && typeof value === 'object' && !Array.isArray(value) && typeof value.set === 'boolean') return 'secret'
  return 'json'
}

/* ---------- дерево настроек -> плоские ключи ---------- */

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Секрет с провода: {set} вместо значения - значение не покидает сервер (§6.8). */
function isSecretMark(value) {
  return isPlainObject(value) && Object.keys(value).length === 1 && typeof value.set === 'boolean'
}

/**
 * Плоский список ключей из дерева setting_show: группа раскрывается, а значение
 * известного ключа (массив, объект) остаётся листом. Секрет - флаг {set}.
 */
export function flattenSettings(tree, prefix = '') {
  if (!isPlainObject(tree)) throw new ToolError('MALFORMED', 'Дерево настроек - не объект')
  const entries = []
  for (const [name, value] of Object.entries(tree)) {
    const key = prefix ? prefix + '.' + name : name
    const leaf = REGISTRY.has(key) || isSecretMark(value) || !isPlainObject(value) || Object.keys(value).length === 0
    if (leaf) entries.push({ key, value, secret: isSecretMark(value) })
    else entries.push(...flattenSettings(value, key))
  }
  return entries.sort((left, right) => left.key.localeCompare(right.key))
}

/** Строка реестра хоста: key обязателен, остальные поля контракта - с дефолтами. */
function registryEntryOf(raw) {
  if (!isPlainObject(raw) || typeof raw.key !== 'string' || !raw.key) return null
  return {
    key: raw.key,
    value: raw.value,
    secret: isSecretMark(raw.value),
    source: typeof raw.source === 'string' ? raw.source : 'store',
    type: typeof raw.type === 'string' ? raw.type : null,
    section: typeof raw.section === 'string' ? raw.section : null,
    editable: raw.editable !== false,
    deprecated: raw.deprecated === true,
    description: typeof raw.description === 'string' ? raw.description : '',
  }
}

/**
 * Ответ роута /settings -> записи формы. Новый контракт {settings, registry}: реестр хоста
 * главный, дерево добавляет ключи, которых в нём нет. Старый ответ только с деревом работает
 * как раньше. При полном реестре недостающие ключи клиентского реестра добавляются строкой
 * «не задано», чтобы вкладка не была пустой.
 */
export function parseSettings(value) {
  if (!isPlainObject(value)) throw new ToolError('MALFORMED', 'Ответ настроек - не объект')
  const registry = Array.isArray(value.registry) ? value.registry.map(registryEntryOf).filter(Boolean) : null
  if (registry === null && !isPlainObject(value.settings)) throw new ToolError('MALFORMED', 'В ответе нет дерева settings')
  const entries = new Map()
  for (const entry of registry ?? []) entries.set(entry.key, entry)
  if (isPlainObject(value.settings)) {
    for (const entry of flattenSettings(value.settings)) if (!entries.has(entry.key)) entries.set(entry.key, entry)
  }
  if (registry !== null) {
    for (const key of REGISTRY.keys()) {
      if (!entries.has(key)) entries.set(key, { key, value: undefined, missing: true, source: 'store', editable: false })
    }
  }
  return [...entries.values()].sort((left, right) => left.key.localeCompare(right.key))
}

/** GET /settings через транспорт панели. */
export async function loadSettings(transport) {
  return parseSettings(await transport.settings())
}

/** Значение одинаково: порядок ключей объекта не делает поле изменённым. */
function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']'
  if (isPlainObject(value)) {
    return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}'
  }
  return JSON.stringify(value)
}

/** Черновик по умолчанию: JSON - текстом редактора, секрет - пустым вводом. */
export function initialDraft(meta, entry) {
  if (meta.kind === 'secret') return ''
  if (meta.kind === 'json') return JSON.stringify(entry.value, null, 2)
  if (meta.kind === 'readonly') return ''
  return entry.value
}

/** Один ключ формы: метаданные реестра, черновик и признак правки. */
export function fieldView(entry, drafts) {
  const meta = settingMeta(entry.key, entry.value, entry)
  const edited = Object.prototype.hasOwnProperty.call(drafts, entry.key)
  const draft = edited ? drafts[entry.key] : initialDraft(meta, entry)
  return { entry, meta, draft, edited, dirty: edited && isDirty(entry, meta, draft) }
}

/** Черновик отличается от сохранённого значения. */
export function isDirty(entry, meta, draft) {
  if (meta.kind === 'readonly') return false
  if (meta.kind === 'secret') return typeof draft === 'string' && draft !== ''
  try {
    return stableJson(toValue(meta, draft)) !== stableJson(entry.value)
  } catch {
    return true
  }
}

/** Черновик -> значение запроса: число числом, JSON разобранным. */
export function toValue(meta, draft) {
  if (meta.kind === 'number') {
    if (typeof draft === 'string' && draft.trim() === '') return Number.NaN
    return Number(draft)
  }
  if (meta.kind === 'json') return typeof draft === 'string' ? JSON.parse(draft) : draft
  return draft
}

/** Клиентская проверка до запроса: реестр сервера остаётся единственным судьёй. */
export function validateDraft(meta, draft) {
  switch (meta.kind) {
    case 'readonly':
      return 'Ключ только для чтения'
    case 'boolean':
      return typeof draft === 'boolean' ? null : 'Включи или выключи'
    case 'number': {
      if (draft === '' || draft === null || draft === undefined) return 'Введи число'
      const value = Number(draft)
      if (!Number.isFinite(value)) return 'Введи число'
      if (meta.integer && !Number.isInteger(value)) return 'Нужно целое число'
      if (meta.min !== undefined && value < meta.min) return 'Не меньше ' + meta.min
      if (meta.max !== undefined && value > meta.max) return 'Не больше ' + meta.max
      return null
    }
    case 'select':
      return (meta.options ?? []).includes(String(draft)) ? null : 'Выбери значение из списка'
    case 'string':
      return typeof draft === 'string' && draft.trim() ? null : 'Строка не может быть пустой'
    case 'secret':
      return typeof draft === 'string' && draft ? null : 'Введи новый секрет'
    case 'json': {
      let parsed
      try {
        parsed = typeof draft === 'string' ? JSON.parse(draft) : draft
      } catch {
        return 'Невалидный JSON'
      }
      if (meta.valueType === 'array' && !Array.isArray(parsed)) return 'Ожидается JSON-массив'
      if (meta.valueType === 'object' && !isPlainObject(parsed)) return 'Ожидается JSON-объект'
      return null
    }
    default:
      return null
  }
}

/** Показ значения: секрет - флаг, пустая строка - «не задан», сложное - JSON. */
export function formatSettingValue(value) {
  if (value === undefined) return 'не задано'
  if (isSecretMark(value)) return value.set ? 'задан' : 'не задан'
  if (value === '') return 'не задан'
  if (value !== null && typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** Единица измерения по ключу: реестр §6.6 не хранит её отдельным полем. */
export function unitOf(key) {
  if (/(Minutes|Min)$/.test(key)) return 'мин'
  if (/Sec$/.test(key)) return 'сек'
  if (/Tokens$/.test(key)) return 'токенов'
  if (/Days$/.test(key)) return 'дней'
  if (/Pct$/.test(key)) return '%'
  if (/Bytes$/.test(key)) return 'байт'
  if (/Mb$/.test(key)) return 'МБ'
  if (key === 'notifications.volume' || key === 'experiments.killCriterion') return 'доля'
  return ''
}

/** Подпись типа для строки реестра. */
export function kindLabel(kind) {
  switch (kind) {
    case 'boolean': return 'переключатель'
    case 'number': return 'число'
    case 'select': return 'выбор'
    case 'string': return 'строка'
    case 'secret': return 'секрет'
    case 'json': return 'JSON'
    default: return 'только чтение'
  }
}

/** Группы по префиксу ключа: секции реестра идут по алфавиту. */
export function groupSettings(entries) {
  const groups = new Map()
  for (const entry of entries) {
    const dot = entry.key.indexOf('.')
    const prefix = dot > 0 ? entry.key.slice(0, dot) : 'общие'
    const list = groups.get(prefix) ?? []
    list.push(entry)
    groups.set(prefix, list)
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([prefix, list]) => ({ prefix, entries: list }))
}

/** Ошибка транспорта -> копия состояния S10: причина и подсказка по коду. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return { message, hint: 'У инструмента нет роута панели: проверьте, что плагин оркестратора загружен.' }
  }
  if (cause?.code === 'MALFORMED') {
    return { message, hint: 'Ответ не совпал с контрактом: обновите панель и плагин.' }
  }
  return { message }
}

/* ---------- запись: граница транспорта ---------- */

/**
 * Записать одно значение. Роут POST /settings/change один ключ на вызов, поэтому
 * «Сохранить» шлёт по вызову на изменённый ключ, а не пачку: иначе часть ключей
 * потерялась бы молча. Пока роута нет в ROUTES транспорта - честный NOT_CONNECTED.
 */
export async function changeSetting(transport, key, value, ownerInstruction) {
  if (typeof transport?.call !== 'function') throw notConnected('settingsChange')
  const args = { key, value }
  if (typeof ownerInstruction === 'string' && ownerInstruction.trim()) args.ownerInstruction = ownerInstruction.trim()
  return transport.call('settingsChange', args)
}

/** Инструмент панели через тот же общий call: soul_set, soul_insert, soul_restore. */
async function callTool(transport, name, args) {
  if (typeof transport?.call !== 'function') throw notConnected(name)
  return transport.call(name, args)
}

/* ---------- маршрут: hash без react-router, как в shell.jsx ---------- */

function readPath() {
  const hash = String(globalThis.location?.hash ?? '').replace(/^#/, '')
  return hash.startsWith('/') ? hash : '/settings'
}

/** Текущий путь экрана: начальный из пропа (тесты) или из hash, дальше - hashchange. */
export function useRoutePath(initial) {
  const [current, setCurrent] = useState(() => initial ?? readPath())
  useEffect(() => {
    const onChange = () => setCurrent(readPath())
    globalThis.addEventListener?.('hashchange', onChange)
    return () => globalThis.removeEventListener?.('hashchange', onChange)
  }, [])
  const navigate = useCallback((next) => {
    setCurrent(next)
    if (!initial && globalThis.location) globalThis.location.hash = next
  }, [initial])
  return [current, navigate]
}

/** Раздел по пути: /settings без хвоста - «Модели и лимиты», как состояние models макета. */
export function sectionOfPath(path) {
  const clean = String(path ?? '').replace(/\/+$/, '') || '/settings'
  if (clean === '/sidebar') return 'sidebar'
  const match = /^\/settings(?:\/(.*))?$/.exec(clean)
  if (!match) return 'models'
  const rest = match[1] ?? ''
  if (!rest) return 'models'
  if (rest === 'soul') return 'soul'
  if (rest === 'soul/history') return 'soul-history'
  return SECTIONS.some((section) => section.id === rest) ? rest : 'models'
}

/** Путь раздела для навигации и подмаршрутов. */
export function pathOfSection(id) {
  if (id === 'sidebar') return '/sidebar'
  if (id === 'soul-history') return '/settings/soul/history'
  return PATH_BY_SECTION[id] ?? '/settings'
}

/* ---------- модель настроек ---------- */

/**
 * Настройки из транспорта плюс черновики одной формы: загрузка, по одному
 * settings/change на изменённый ключ, тост и сброс.
 */
function useSettings(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [drafts, setDrafts] = useState({})
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [instructions, setInstructions] = useState({})
  const [needsInstruction, setNeedsInstruction] = useState({})
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.entries ? prev : { status: 'loading' }))
    loadSettings(transport).then(
      (entries) => {
        if (alive) setState({ status: entries.length ? 'ready' : 'empty', entries })
      },
      (cause) => {
        if (!alive) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeError(cause),
          lastEntries: prev.entries ?? prev.lastEntries,
        }))
      },
    )
    return () => { alive = false }
  }, [transport, attempt])

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  const entries = state.entries ?? state.lastEntries ?? []
  const views = useMemo(() => new Map(entries.map((entry) => [entry.key, fieldView(entry, drafts)])), [entries, drafts])
  const dirtyKeys = useMemo(
    () => [...views.values()].filter((view) => view.dirty).map((view) => view.entry.key).sort(),
    [views],
  )

  const setDraft = useCallback((key, value) => {
    setDrafts((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setToast(null)
  }, [])

  const resetDraft = useCallback((key) => {
    setDrafts((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  const discard = useCallback(() => {
    setDrafts({})
    setErrors({})
    setInstructions({})
    setNeedsInstruction({})
  }, [])

  const setInstruction = useCallback((key, text) => {
    setInstructions((prev) => ({ ...prev, [key]: text }))
  }, [])

  /** Успех снимает запрос команды владельца: следующая правка снова обычная. */
  const clearInstruction = useCallback((key) => {
    setInstructions((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setNeedsInstruction((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  const save = useCallback(async (only) => {
    const keys = (only ?? dirtyKeys).filter((key) => views.get(key)?.dirty)
    if (!keys.length) return true
    const problems = {}
    for (const key of keys) {
      const problem = validateDraft(views.get(key).meta, views.get(key).draft)
      if (problem) problems[key] = problem
    }
    if (Object.keys(problems).length) {
      setErrors((prev) => ({ ...prev, ...problems }))
      setToast({ tone: 'error', text: 'Есть ошибки: исправь поля с красной отметкой' })
      return false
    }
    setSaving(true)
    let saved = 0
    let failed = false
    for (const key of keys) {
      const view = views.get(key)
      try {
        await changeSetting(transport, key, toValue(view.meta, view.draft), instructions[key])
        saved += 1
        resetDraft(key)
        clearInstruction(key)
      } catch (cause) {
        failed = true
        const message = cause?.message ?? String(cause)
        setErrors((prev) => ({ ...prev, [key]: message }))
        if (cause?.code === 'NEEDS_OWNER_INSTRUCTION') setNeedsInstruction((prev) => ({ ...prev, [key]: true }))
        setToast({ tone: 'error', text: message })
        break
      }
    }
    setSaving(false)
    if (saved) {
      setToast({ tone: 'success', text: 'Сохранено настроек: ' + saved })
      reload()
    }
    return !failed
  }, [clearInstruction, dirtyKeys, instructions, reload, resetDraft, transport, views])

  return {
    state, entries, views, dirtyKeys, errors, saving, toast, instructions, needsInstruction,
    setToast, setDraft, resetDraft, setInstruction, discard, save, reload,
  }
}

/* ---------- модель Соула ---------- */

/** Ответ /soul: текст, вставки и версии (версии без текста снапшота). */
export function parseSoul(value) {
  if (!isPlainObject(value)) throw new ToolError('MALFORMED', 'Ответ Соула - не объект')
  return {
    role: typeof value.role === 'string' ? value.role : '',
    soul: typeof value.soul === 'string' ? value.soul : '',
    insertions: Array.isArray(value.insertions) ? value.insertions : [],
    versions: Array.isArray(value.versions) ? value.versions : [],
  }
}

/** Соул роли из GET /soul: loading -> ready, сбой -> error | offline. */
function useSoul(transport, role) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data ? prev : { status: 'loading' }))
    if (typeof transport?.soul !== 'function') {
      setState({ status: 'error', error: { message: 'Транспорт не умеет читать Соул: нет метода soul' } })
      return undefined
    }
    transport.soul(role).then(
      (value) => {
        if (alive) setState({ status: 'ready', data: parseSoul(value) })
      },
      (cause) => {
        if (!alive) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeError(cause),
          lastData: prev.data ?? prev.lastData,
        }))
      },
    )
    return () => { alive = false }
  }, [transport, role, attempt])

  return [state, reload]
}

/* ---------- контролы формы ---------- */

/** Честный пробел: роут или инструмент панели этого не отдаёт. */
function NotConnected({ what }) {
  return <p className="field-hint hint-lock"><i className="i i-lock" aria-hidden="true" />не подключено: {what}</p>
}

function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        checked={checked === true}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch-track" />
    </label>
  )
}

function Seg({ label, value, options, labels, onChange, disabled }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className={option === value ? 'is-active' : undefined}
          aria-pressed={option === value}
          disabled={disabled}
          onClick={() => onChange(option)}
        >
          {labels?.[option] ?? option}
        </button>
      ))}
    </div>
  )
}

function NumberControl({ id, meta, draft, invalid, onChange }) {
  const input = (
    <input
      id={id}
      className="input"
      type="number"
      min={meta.min}
      max={meta.max}
      step={meta.integer ? 1 : 'any'}
      value={draft}
      aria-invalid={invalid}
      onChange={(event) => onChange(event.target.value)}
    />
  )
  const unit = meta.unit ?? ''
  return unit ? <div className="unit-input">{input}<span>{unit}</span></div> : input
}

function SelectControl({ id, meta, draft, invalid, onChange }) {
  return (
    <div className="select-wrap">
      <select id={id} className="select" value={String(draft)} aria-invalid={invalid} onChange={(event) => onChange(event.target.value)}>
        {(meta.options ?? []).map((option) => <option key={option} value={option}>{meta.labels?.[option] ?? option}</option>)}
      </select>
      <i className="i i-chev-down" aria-hidden="true" />
    </div>
  )
}

function TextControl({ id, draft, invalid, onChange }) {
  return (
    <input
      id={id}
      className="input"
      type="text"
      value={String(draft ?? '')}
      aria-invalid={invalid}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

function JsonControl({ id, meta, draft, invalid, onChange }) {
  return (
    <textarea
      id={id}
      className="set-json"
      aria-label={meta.label}
      aria-invalid={invalid}
      spellCheck={false}
      value={String(draft ?? '')}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

/** Секрет: текущее значение - только флаг, ввод - новое значение. */
function SecretControl({ id, entry, draft, invalid, onChange }) {
  const set = isSecretMark(entry.value) && entry.value.set === true
  return (
    <div className="setall-secret">
      <code className={'setall-secret-value' + (set ? '' : ' is-empty')}>{set ? 'задан' : 'не задан'}</code>
      <input
        id={id}
        className="input"
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder="Новое значение"
        aria-invalid={invalid}
        value={typeof draft === 'string' ? draft : ''}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

/* ---------- редактор списка объектов (pool.models, release.checks, flow.types) ---------- */

const LIST_SPECS = Object.freeze({
  'pool.models': {
    addLabel: 'Добавить модель',
    empty: { model: '', count: 1, maxWorkers: 1, supportsImages: false },
    columns: [
      { key: 'model', label: 'Модель', type: 'text' },
      { key: 'supportsImages', label: 'Картинки', type: 'switch' },
      { key: 'count', label: 'Слотов', type: 'number', min: 0, max: 32 },
      { key: 'maxWorkers', label: 'maxWorkers', type: 'number', min: 0, max: 64 },
    ],
  },
  'release.checks': {
    addLabel: 'Добавить проверку',
    empty: { name: '', command: '', required: true, timeoutMin: 5, when: 'pre-push' },
    columns: [
      { key: 'required', label: 'Обяз.', type: 'switch' },
      { key: 'name', label: 'Проверка', type: 'text' },
      { key: 'command', label: 'Команда', type: 'text' },
      { key: 'timeoutMin', label: 'Таймаут', type: 'number', min: 1, max: 120 },
      { key: 'when', label: 'when', type: 'select', options: ['pre-push', 'post-merge'] },
    ],
  },
  'flow.types': {
    addLabel: 'Добавить тип',
    empty: { name: '', color: '#93C5FD', preset: 'standard', testing: false, needsImages: false },
    columns: [
      { key: 'name', label: 'Тип', type: 'text' },
      { key: 'color', label: 'Цвет', type: 'color' },
      { key: 'preset', label: 'Пресет', type: 'text' },
      { key: 'testing', label: 'Testing', type: 'switch' },
      { key: 'needsImages', label: 'Картинки', type: 'switch' },
    ],
  },
})

function ListCell({ column, value, label, onChange }) {
  if (column.type === 'switch') return <Switch checked={value === true} label={label} onChange={onChange} />
  if (column.type === 'number') {
    return <input className="input input-sm" type="number" min={column.min} max={column.max} value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} />
  }
  if (column.type === 'select') {
    return (
      <div className="select-wrap">
        <select className="select dense" value={String(value ?? '')} aria-label={label} onChange={(event) => onChange(event.target.value)}>
          {(column.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
        <i className="i i-chev-down" aria-hidden="true" />
      </div>
    )
  }
  if (column.type === 'color') {
    return <input className="type-color" type="color" value={String(value ?? '#000000')} aria-label={label} onChange={(event) => onChange(event.target.value)} />
  }
  return <input className="input input-sm" type="text" value={String(value ?? '')} aria-label={label} onChange={(event) => onChange(event.target.value)} />
}

/** Список объектов с добавлением, удалением и правкой полей: одно значение settings. */
function ListEditor({ keyName, spec, value, onChange }) {
  const rows = Array.isArray(value) ? value : []
  const patch = (index, column, next) => onChange(rows.map((row, i) => (i === index ? { ...row, [column]: next } : row)))
  return (
    <div className="set-models">
      <div className="set-model-row set-model-head">
        {spec.columns.map((column) => <span key={column.key}>{column.label}</span>)}
        <span />
      </div>
      {rows.length === 0 ? <p className="field-hint">Список пуст.</p> : null}
      {rows.map((row, index) => (
        <div className="set-model-row" key={index} data-row={index}>
          {spec.columns.map((column) => (
            <ListCell
              key={column.key}
              column={column}
              value={row?.[column.key]}
              label={keyName + '[' + index + '].' + column.key}
              onChange={(next) => patch(index, column.key, next)}
            />
          ))}
          <button className="btn-icon" type="button" aria-label={'Удалить строку ' + (index + 1)} onClick={() => onChange(rows.filter((_, i) => i !== index))}>
            <i className="i i-trash" aria-hidden="true" />
          </button>
        </div>
      ))}
      <div>
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => onChange([...rows, { ...spec.empty }])}>
          <i className="i i-plus" aria-hidden="true" />{spec.addLabel}
        </button>
      </div>
    </div>
  )
}

/** Подписи источников строки реестра: store - сама БД, остальное - файлы процесса. */
const SOURCE_LABELS = Object.freeze({ store: 'store', 'process-config': 'process-config', pool: 'pool' })

/** Одна строка реестра: подпись ключа, тип, описание, контрол и ошибка. */
function SettingBlock({ view, error, onChange, onReset, onSave, saving, needsInstruction, instruction, onInstruction }) {
  const { entry, meta, draft, dirty } = view
  const id = 'set-' + entry.key.replace(/[^a-z0-9]+/gi, '-')
  const invalid = Boolean(error)
  let control

  if (entry.missing) {
    return (
      <div className="setall-row" data-setting={entry.key}>
        <div className="setall-row-head">
          <span className="setall-key">{meta.label ?? entry.key}</span>
          <span className="setall-kind">{kindLabel(meta.kind)}</span>
        </div>
        {meta.hint ? <p className="setall-desc">{meta.hint}</p> : null}
        <div className="setall-control"><span className="tag">не задано</span></div>
      </div>
    )
  }

  switch (meta.kind) {
    case 'boolean':
      control = <Switch checked={draft === true} label={meta.label} onChange={onChange} />
      break
    case 'number':
      control = <NumberControl id={id} meta={{ ...meta, unit: meta.unit ?? unitOf(entry.key) }} draft={draft} invalid={invalid} onChange={onChange} />
      break
    case 'select':
      control = (meta.options ?? []).length <= 3
        ? <Seg label={meta.label} value={String(draft)} options={meta.options ?? []} labels={meta.labels} onChange={onChange} />
        : <SelectControl id={id} meta={meta} draft={draft} invalid={invalid} onChange={onChange} />
      break
    case 'secret':
      control = <SecretControl id={id} entry={entry} draft={draft} invalid={invalid} onChange={onChange} />
      break
    case 'readonly':
      control = <span className="tag">{formatSettingValue(entry.value)}</span>
      break
    case 'json':
      control = LIST_SPECS[entry.key] && Array.isArray(entry.value)
        ? <ListEditor keyName={entry.key} spec={LIST_SPECS[entry.key]} value={draft} onChange={onChange} />
        : <JsonControl id={id} meta={meta} draft={draft} invalid={invalid} onChange={onChange} />
      break
    default:
      control = <TextControl id={id} draft={draft} invalid={invalid} onChange={onChange} />
  }

  return (
    <div className={'setall-row' + (error ? ' has-error' : '')} data-setting={entry.key}>
      <div className="setall-row-head">
        <label className="setall-key" id={id + '-label'} htmlFor={id}>{meta.label ?? entry.key}</label>
        <span className="setall-kind">
          {kindLabel(meta.kind)}{meta.unknown ? ' · вне реестра' : ''}
          {entry.source && entry.source !== 'store' ? ' · ' + (SOURCE_LABELS[entry.source] ?? entry.source) : ''}
        </span>
      </div>
      {meta.label && meta.label !== entry.key ? <p className="setall-desc set-mono">{entry.key}</p> : null}
      {meta.hint ? <p className="setall-desc">{meta.hint}</p> : null}
      <div className="setall-control">{control}</div>
      {error ? <p className="setall-error" role="alert">{error}</p> : null}
      {needsInstruction ? (
        <div className="setall-actions">
          <input
            className="input"
            type="text"
            aria-label={'Команда владельца для ' + entry.key}
            placeholder="Команда владельца: цитата или пересказ"
            value={instruction ?? ''}
            onChange={(event) => onInstruction(event.target.value)}
          />
          <button className="btn btn-primary btn-sm" type="button" disabled={saving || !String(instruction ?? '').trim()} onClick={onSave}>
            Повторить с командой
          </button>
        </div>
      ) : null}
      {dirty ? (
        <div className="setall-actions">
          <button className="btn btn-primary btn-sm" type="button" disabled={saving} onClick={onSave}>Сохранить</button>
          <button className="btn btn-ghost btn-sm" type="button" disabled={saving} onClick={onReset}>Сбросить</button>
        </div>
      ) : null}
    </div>
  )
}

/* ---------- разделы: какие ключи в какой группе ---------- */

const GROUPS = Object.freeze({
  models: [
    { title: 'Пул воркеров', keys: ['pool.models', 'pool.branch', 'pool.slotSemantics'] },
    { title: 'Лимиты', keys: ['review.wipLimit', 'agents.maxSessionMinutes', 'agents.maxContextTokens', 'agents.maxWorkersWarn', 'agents.stalePingMin', 'agents.stallMin', 'agent.reuse'] },
  ],
  access: [
    { title: 'Секреты', keys: ['git.token', 'secretKeySource'] },
    { title: 'Data-интерфейс', keys: ['access.dataAuth', 'access.tokenHash'] },
  ],
  board: [
    { title: 'Поведение доски', keys: ['board.mode', 'board.intakeOpen', 'board.stop', 'board.doneLimit', 'board.archiveAfterDays'] },
    { title: 'Вид', keys: ['board.theme', 'board.density'] },
  ],
  flow: [
    { title: 'Флоу', keys: ['flow.manualMode', 'flow.presets'] },
    { title: 'Типы карточек', keys: ['flow.types'] },
  ],
  release: [
    { title: 'Ветки', keys: ['release.sourceBranch', 'release.branchPattern', 'release.targetBranch'] },
    { title: 'Проверки', keys: ['release.checks', 'release.ciTimeoutMin', 'integrate.preCheck'] },
    { title: 'Пуш и мерж', keys: ['release.pushBy', 'release.gitProvider', 'release.autoPush', 'release.autoMergePr', 'release.blockRemindMin'] },
  ],
  automation: [
    { title: 'Что делает оркестратор', keys: ['automation.autoRetry', 'automation.failoverModels', 'automation.sandboxWrite', 'automation.agentCannotChangeSettings', 'automation.leadCanChangeSettings', 'automation.errorBudgetWindowCards', 'automation.errorBudgetMaxRedPct'] },
    { title: 'Тик и ожидания', keys: ['tick.intervalSec', 'suspended.remindMin', 'prev.waitRemindMin', 'orchestration.singleOrchestrator'] },
    { title: 'Срезы и брифы', keys: ['stages.required', 'slice.maxFiles', 'retry.backoff', 'brief.injectLimit', 'worktree.syncBeforeCommit', 'agentCannotChangeSettings'] },
  ],
  notifications: [
    { title: 'Каналы', keys: ['notifications.events', 'notifications.sound', 'notifications.volume'] },
  ],
  experiments: [
    { title: 'Параметры', keys: ['experiments.maxConcurrent', 'experiments.nStopCards', 'experiments.nStopEvents', 'experiments.killCriterion', 'experiments.calibrationWindow', 'experiments.painWeights'] },
  ],
  data: [
    { title: 'Хранилище', keys: ['storage.maxDbBytes', 'storage.backupKeep', 'storage.eventsDays', 'storage.measurementDays', 'storage.retentionDays', 'storage.pruneToMb'] },
    { title: 'Миграция доски в store', keys: ['migration.complete', 'migration.at', 'migration.counts'] },
  ],
})

/** Группы раздела: явный порядок, затем ключи реестра, которых нет в списке. */
export function groupsOf(sectionId, entries) {
  const present = new Set(entries.map((entry) => entry.key))
  const explicit = GROUPS[sectionId] ?? []
  const used = new Set(explicit.flatMap((group) => group.keys))
  const groups = explicit
    .map((group) => ({ title: group.title, entries: group.keys.filter((key) => present.has(key)).map((key) => entries.find((entry) => entry.key === key)) }))
    .filter((group) => group.entries.length > 0)
  const rest = entries
    .filter((entry) => !used.has(entry.key) && settingMeta(entry.key, entry.value, entry).section === sectionId)
    .sort((left, right) => left.key.localeCompare(right.key))
  if (rest.length) groups.push({ title: 'Прочее', entries: rest })
  return groups
}

/* ---------- панель раздела ---------- */



/** Поиск по ключу, подписи и описанию: строка реестра «Все настройки». */
export function matchesSettingQuery(entry, query) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const meta = settingMeta(entry.key, entry.value, entry)
  return [entry.key, meta.label ?? '', meta.hint ?? '', (meta.options ?? []).join(' '), entry.source ?? '']
    .join(' ')
    .toLowerCase()
    .includes(q)
}



/** Строки одного раздела: группа за группой, каждая - карточкой реестра. */
function SettingRows({ entries, model }) {
  return (
    <div className="setall-group">
      {entries.map((entry) => (
        <SettingBlock
          key={entry.key}
          view={model.views.get(entry.key)}
          error={model.errors[entry.key]}
          saving={model.saving}
          needsInstruction={Boolean(model.needsInstruction[entry.key])}
          instruction={model.instructions[entry.key] ?? ''}
          onInstruction={(value) => model.setInstruction(entry.key, value)}
          onChange={(value) => model.setDraft(entry.key, value)}
          onReset={() => model.resetDraft(entry.key)}
          onSave={() => void model.save([entry.key])}
        />
      ))}
    </div>
  )
}

function Pane({ section, model, extra }) {
  const groups = groupsOf(section.id, model.entries)
  return (
    <section className="set-pane" data-pane={section.id} aria-label={section.title}>
      <div className="set-head">
        <h2>{section.title}</h2>
        <p>{section.description}</p>
      </div>
      {groups.map((group) => (
        <div className="set-group" key={group.title}>
          <div className="flow-subhead">
            <h3>{group.title}</h3>
            <span>{group.entries.length}</span>
          </div>
          <SettingRows entries={group.entries} model={model} />
        </div>
      ))}
      {groups.length === 0 ? <p className="setall-empty">В этом разделе нет настроек: реестр не отдал ни одного ключа.</p> : null}
      {extra}
    </section>
  )
}

/** Сводка пула: слоты считаются по черновику, а не по выдуманным числам макета. */
function ModelsExtra({ model }) {
  const view = model.views.get('pool.models')
  const rows = Array.isArray(view?.draft) ? view.draft : []
  const slots = rows.reduce((sum, row) => sum + (Number(row?.count) || 0), 0)
  const processWip = model.views.get('process.processWipLimit')?.entry.value
  const wip = typeof processWip === 'number' ? processWip : slots
  return (
    <>
      <div className="models-summary">
        <span className="models-summary-label">Слотов в пуле</span>
        <span className="models-summary-value">{slots}</span>
        <span className="models-summary-note">порог WIP {wip}</span>
      </div>
      <div className="dsh-catalog">
        <div className="dsh-catalog-head">
          <span>Доступно в профиле DSH</span>
          <span className="tag">read-only</span>
        </div>
        <NotConnected what="каталог моделей профиля DSH: панель не читает файл профиля" />
      </div>
    </>
  )
}

/** Доступ: токен data-интерфейса показывается и перевыпускается роутами, которых у панели нет. */
function AccessExtra() {
  return (
    <div className="access-card">
      <div className="access-card-head">
        <div>
          <div className="option-title">Data-токен</div>
          <p className="option-desc">Показ один раз, перевыпуск и копирование.</p>
        </div>
      </div>
      <NotConnected what="показ, перевыпуск и копирование data-токена: у панели нет роутов токена" />
    </div>
  )
}

/** Доска: колонки из строки реестра board.columns; смена WIP-лимита роута не имеет. */
function BoardExtra({ model }) {
  const columns = model.views.get('board.columns')?.entry.value
  const rows = Array.isArray(columns) ? columns : []
  return (
    <div className="col-settings">
      <div className="col-settings-head" aria-hidden="true">
        <span>Колонка</span>
        <span>id</span>
        <span>WIP-лимит</span>
      </div>
      {rows.length === 0
        ? <NotConnected what="WIP-лимиты колонок: колонки не пришли в реестре" />
        : rows.map((column) => (
          <div className="col-settings-row" key={column.id}>
            <span>{column.title ?? column.id}</span>
            <span className="col-id">{column.id}</span>
            <input className="input" type="number" value={column.wipLimit ?? 0} readOnly aria-label={'WIP-лимит колонки ' + column.id} />
          </div>
        ))}
    </div>
  )
}

/** Флоу: карточки пресетов из значения flow.presets (редактируются JSON-полем выше). */
function FlowExtra({ model }) {
  const view = model.views.get('flow.presets')
  const presets = Array.isArray(view?.draft) ? view.draft : []
  if (presets.length === 0) return null
  return (
    <div className="flow-presets">
      {presets.map((preset, index) => (
        <article className="flow-preset" key={String(preset?.name ?? index)}>
          <div className="flow-preset-head">
            <span className="flow-preset-title">{String(preset?.name ?? 'пресет ' + (index + 1))}</span>
            <span className="tag">read-only</span>
          </div>
          <div className="flow-stages">
            <div className="flow-stage">
              <span className="flow-stage-meta">этапов: {Array.isArray(preset?.stages) ? preset.stages.length : 0}</span>
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}

/**
 * Эксперименты: журнал петли из GET /experiments - активные эксперименты и история
 * старт/стоп/заметки. Роут у панели есть (transport experimentList), поэтому блок
 * показывает данные; «не подключено» остаётся только честным отказом NOT_CONNECTED,
 * а пустой store - это пустой журнал, а не отсутствие связи.
 */
function ExperimentsExtra({ transport }) {
  const [state, setState] = useState({ status: 'loading' })
  useEffect(() => {
    let alive = true
    callTool(transport, 'experimentList', {}).then(
      (value) => {
        if (!alive) return
        setState({
          status: 'ready',
          experiments: Array.isArray(value?.experiments) ? value.experiments : [],
          history: Array.isArray(value?.history) ? value.history : [],
        })
      },
      (cause) => {
        if (!alive) return
        setState({
          status: cause?.code === 'NOT_CONNECTED' ? 'not-connected' : 'error',
          error: cause?.message ?? String(cause),
        })
      },
    )
    return () => { alive = false }
  }, [transport])

  const experiments = state.experiments ?? []
  const history = state.history ?? []
  return (
    <div className="setall-group">
      <h3 className="setall-group-title">
        Журнал экспериментов
        <span className="count-chip">
          {state.status === 'ready' ? experiments.length + ' акт. · ' + history.length : '…'}
        </span>
      </h3>
      <div className="setall-row">
        {state.status === 'loading' ? <p className="field-hint">Загрузка журнала экспериментов…</p> : null}
        {state.status === 'not-connected' ? <NotConnected what="журнал экспериментов" /> : null}
        {state.status === 'error' ? <p className="field-hint hint-lock">{state.error}</p> : null}
        {state.status === 'ready' && experiments.length === 0 && history.length === 0
          ? <p className="field-hint">Экспериментов пока нет - журнал пуст.</p>
          : null}
        {experiments.map((item) => (
          <p className="field-hint" key={'exp-' + item.id}>
            <span className="tag">{item.status ?? '?'}</span>
            {' '}
            {item.ruleId ?? item.flagKey ?? item.id}
            {item.decision ? ' · решение: ' + item.decision : ''}
            {item.decisionReason ? ' · ' + item.decisionReason : ''}
          </p>
        ))}
        {history.slice(-5).reverse().map((item) => (
          <p className="field-hint" key={'hist-' + item.id}>
            {formatStamp(item.at)}
            {' · '}
            {item.kind}
            {' · '}
            {item.text}
          </p>
        ))}
      </div>
    </div>
  )
}

/** Данные: путь, размер и обслуживание базы - отдельные роуты, которых у панели нет. */
function DataExtra() {
  return (
    <>
      <div className="field">
        <span className="field-label">База и обслуживание</span>
        <NotConnected what="путь и размер базы, экспорт, prune, backup и восстановление" />
      </div>
      <p className="field-hint hint-lock">
        <i className="i i-lock" aria-hidden="true" />
        Backup, prune и восстановление - только владелец.
      </p>
    </>
  )
}

/** Дополнительные блоки раздела: только то, что макет рисует рядом с полями. */
function extraOf(sectionId, model, transport) {
  switch (sectionId) {
    case 'models': return <ModelsExtra model={model} />
    case 'access': return <SettingsAccess />
    case 'board': return <BoardExtra model={model} />
    case 'flow': return <FlowExtra model={model} />
    case 'experiments': return <ExperimentsExtra transport={transport} />
    case 'data': return <DataExtra />
    default: return null
  }
}

/* ---------- «Все настройки»: реестр одним списком ---------- */

function AllRegistry({ model, compact = false }) {
  const [query, setQuery] = useState('')
  const visible = useMemo(() => model.entries.filter((entry) => matchesSettingQuery(entry, query)), [model.entries, query])
  const groups = useMemo(() => groupSettings(visible), [visible])

  return (
    <div className={'setall' + (compact ? ' setall-compact' : '')} aria-label="Все настройки">
      <div className="setall-head">
        <h2>Все настройки</h2>
        <p>Реестр §6.6: значение, тип и описание каждого ключа. Секреты показываются флагом.</p>
      </div>
      <div className="setall-toolbar">
        <input
          className="input setall-search"
          type="search"
          placeholder="Поиск по ключу или описанию"
          aria-label="Поиск по настройкам"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="setall-count" role="status">
          {model.entries.length ? visible.length + ' из ' + model.entries.length : '…'}
        </span>
      </div>
      <NotConnected what="health-check реестра и перенос настроек файлом: у панели нет этих роутов" />
      {groups.length === 0 ? (
        <p className="setall-empty">Ничего не найдено{query.trim() ? ' по «' + query.trim() + '»' : ''}.</p>
      ) : groups.map((group) => (
        <section className="setall-group" aria-label={'Группа ' + group.prefix} key={group.prefix}>
          <h3 className="setall-group-title">
            {group.prefix}
            <span className="count-chip">{group.entries.length}</span>
          </h3>
          {group.entries.map((entry) => (
            <SettingBlock
              key={entry.key}
              view={model.views.get(entry.key)}
              error={model.errors[entry.key]}
              saving={model.saving}
              needsInstruction={Boolean(model.needsInstruction[entry.key])}
              instruction={model.instructions[entry.key] ?? ''}
              onInstruction={(value) => model.setInstruction(entry.key, value)}
              onChange={(value) => model.setDraft(entry.key, value)}
              onReset={() => model.resetDraft(entry.key)}
              onSave={() => void model.save([entry.key])}
            />
          ))}
        </section>
      ))}
    </div>
  )
}

/* ---------- Роли и Соул (S6.8) ---------- */

function roleName(role) {
  return ROLES.find((item) => item.id === role)?.name ?? role
}

/** Метка версии/времени: как в 06c - дата, время и автор без выдуманных чисел. */
function formatStamp(value) {
  if (typeof value !== 'string' || !value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (number) => String(number).padStart(2, '0')
  return pad(date.getDate()) + '.' + pad(date.getMonth() + 1) + '.' + date.getFullYear() + ', ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

/** Текст вставки: строка или объект {text, author, at} из role-soul. */
function insertionOf(value) {
  if (typeof value === 'string') return { text: value, author: '', at: null }
  if (isPlainObject(value)) {
    return {
      text: typeof value.text === 'string' ? value.text : JSON.stringify(value),
      author: typeof value.author === 'string' ? value.author : '',
      at: typeof value.at === 'string' ? value.at : null,
    }
  }
  return { text: JSON.stringify(value), author: '', at: null }
}

/** Общий отказ действия: текст ошибки транспорта и честная подсказка по NOT_CONNECTED. */
function actionError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') return 'не подключено: ' + message
  return message
}

/** Редактор Соула: роли, текст владельца, вставки оркестратора и версии. */
function SoulScreen({ transport, onNavigate }) {
  const [role, setRole] = useState(ROLES[0].id)
  const [state, reload] = useSoul(transport, role)
  const [draft, setDraft] = useState(null)
  const [insertText, setInsertText] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const areaRef = useRef(null)

  const data = state.data ?? state.lastData
  useEffect(() => {
    setDraft(null)
    setInsertText('')
    setNotice(null)
    setError(null)
  }, [role])
  useEffect(() => {
    setDraft(null)
  }, [data?.soul])

  const run = async (action) => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const message = await action()
      if (message) setNotice(message)
      reload()
    } catch (cause) {
      setError(actionError(cause))
    } finally {
      setBusy(false)
    }
  }

  const soulText = draft ?? data?.soul ?? ''
  const insertions = data?.insertions ?? []
  const versions = data?.versions ?? []

  /** Обёртка выделения markdown-маркерами: курсор остаётся вокруг вставки. */
  const surround = (before, after = before) => {
    const area = areaRef.current
    const start = area?.selectionStart ?? soulText.length
    const end = area?.selectionEnd ?? soulText.length
    setDraft(soulText.slice(0, start) + before + soulText.slice(start, end) + after + soulText.slice(end))
    area?.focus()
  }

  return (
    <div className="rs-body" aria-label="Роли и Соул">
      <div className="rs-cols">
        <aside className="rs-roles" aria-label="Роли">
          <div className="rs-roles-head">
            <span className="rs-kicker">Роли</span>
            <span className="count-chip">{ROLES.length}</span>
          </div>
          <div className="rs-role-list">
            {ROLES.map((item) => (
              <button
                key={item.id}
                className="role-item"
                type="button"
                data-role={item.id}
                aria-pressed={item.id === role}
                onClick={() => setRole(item.id)}
              >
                <span className="role-top">
                  <span className="role-icon" aria-hidden="true"><i className={'i ' + item.icon} /></span>
                  <span className="role-name">{item.name}</span>
                </span>
                <span className="role-badges">
                  {item.id === role ? <span className="role-badge">Открыта</span> : null}
                  {item.id === role ? <span className="role-count">{insertions.length} вставок</span> : null}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section className="rs-main" aria-label={'Соул роли ' + roleName(role)}>
          <div className="rs-main-head">
            <div>
              <div className="rs-kicker">Соул владельца</div>
              <h2 className="rs-role-title">{roleName(role)}</h2>
            </div>
            <span className="tag">Markdown</span>
          </div>

          {data ? (
            <>
              <div className="rs-editor-wrap">
                <div className="md-editor rs-editor">
                  <div className="md-toolbar" role="toolbar" aria-label="Форматирование Соула">
                    <button className="md-btn" type="button" aria-label="Жирный" onClick={() => surround('**')}>B</button>
                    <button className="md-btn" type="button" aria-label="Список" onClick={() => setDraft((soulText ? soulText + '\n' : '') + '- ')}><i className="i i-journal" aria-hidden="true" /></button>
                    <button className="md-btn" type="button" aria-label="Код" onClick={() => surround('\u0060')}>{'</>'}</button>
                  </div>
                  <textarea
                    ref={areaRef}
                    className="md-area"
                    aria-label={'Соул владельца - ' + roleName(role)}
                    spellCheck={false}
                    value={soulText}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                </div>
              </div>
              <div className="set-row-actions">
                <button
                  className="btn btn-primary btn-sm"
                  type="button"
                  disabled={busy || draft === null || draft === data.soul}
                  onClick={() => void run(async () => {
                    await callTool(transport, 'soulSet', { role, text: soulText })
                    setDraft(null)
                    return 'Соул сохранён: новая версия в истории.'
                  })}
                >
                  <i className="i i-check" aria-hidden="true" />Сохранить Соул
                </button>
                {draft !== null ? <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDraft(null)}>Отмена</button> : null}
              </div>
            </>
          ) : (
            <div className="orch-states">
              <StateView state={state} onRetry={reload} skeleton="list" />
            </div>
          )}
          <p className="rs-main-hint">Порядок в итоговом брифе: Соул → вставки → инжект → задание.</p>
        </section>

        <aside className="rs-feed" aria-label="Вставки оркестратора">
          <div className="rs-feed-head">
            <span className="rs-feed-title">Вставки оркестратора</span>
            <span className="count-chip">{insertions.length}</span>
          </div>
          {insertions.length ? (
            <div className="insert-list">
              {insertions.map((value, index) => {
                const insertion = insertionOf(value)
                return (
                  <article className="insert-card" key={index}>
                    <div className="insert-meta">
                      <span className="insert-author">{insertion.author || 'оркестратор'}</span>
                      {insertion.at ? <span className="insert-time">{formatStamp(insertion.at)}</span> : null}
                      <button
                        className="insert-remove"
                        type="button"
                        disabled={busy}
                        aria-label={'Убрать вставку ' + (index + 1)}
                        onClick={() => void run(async () => {
                          await callTool(transport, 'soulRemove', { role, index })
                          return 'Вставка удалена.'
                        })}
                      >
                        убрать
                      </button>
                    </div>
                    <p className="insert-text">{insertion.text}</p>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="insert-empty" role="status">
              <i className="i i-layers" aria-hidden="true" />
              <span>Вставок пока нет - добавьте первую.</span>
            </div>
          )}
          <div className="insert-add">
            <label className="rs-field-label" htmlFor="insert-text">Добавить вставку</label>
            <textarea
              className="insert-input"
              id="insert-text"
              placeholder="Короткое правило для роли…"
              spellCheck={false}
              value={insertText}
              onChange={(event) => setInsertText(event.target.value)}
            />
            <div className="insert-add-row">
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={busy || !insertText.trim()}
                onClick={() => void run(async () => {
                  await callTool(transport, 'soulInsert', { role, text: insertText })
                  setInsertText('')
                  return 'Вставка добавлена.'
                })}
              >
                <i className="i i-plus" aria-hidden="true" />Добавить
              </button>
            </div>
          </div>
        </aside>
      </div>

      {notice ? <p className="setall-notice" role="status">{notice}</p> : null}
      {error ? <p className="setall-error" role="alert">{error}</p> : null}

      <details className="brief-preview" open>
        <summary className="brief-summary">
          <span className="brief-summary-main">
            <span className="brief-title">История версий</span>
            <span className="brief-meta">{versions.length} версий</span>
          </span>
          <i className="i i-chev-down brief-chevron" aria-hidden="true" />
        </summary>
        <div className="brief-body">
          {versions.length === 0 ? <p className="field-hint">Версий нет.</p> : versions.slice(0, 6).map((version) => (
            <div className="rs-snapshot" key={version.version}>
              <div className="rs-snapshot-main">
                <span className="rs-snapshot-ver">v{version.version}</span>
                <span className="rs-snapshot-meta">{formatStamp(version.changedAt)} · {version.changedBy ?? 'владелец'}</span>
              </div>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy}
                onClick={() => void run(async () => {
                  await callTool(transport, 'soulRestore', { role, version: version.version })
                  return 'Восстановлено из v' + version.version + ': создана новая версия.'
                })}
              >
                Восстановить
              </button>
            </div>
          ))}
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => onNavigate('/settings/soul/history')}>
            Открыть историю полностью
          </button>
        </div>
      </details>
    </div>
  )
}

/** История версий Соула: список версий и метаданные выбранной (текст снапшота роут не отдаёт). */
function SoulHistoryScreen({ transport, onNavigate }) {
  const [role, setRole] = useState(ROLES[0].id)
  const [state, reload] = useSoul(transport, role)
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)

  const data = state.data ?? state.lastData
  const versions = data?.versions ?? []
  useEffect(() => {
    setSelected(null)
    setNotice(null)
    setError(null)
  }, [role])
  const current = versions.find((version) => version.version === selected) ?? versions[0] ?? null

  const restore = async () => {
    if (!current) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await callTool(transport, 'soulRestore', { role, version: current.version })
      setNotice('Восстановлено из v' + current.version + ': создана новая версия, текущая не пропала.')
      reload()
    } catch (cause) {
      setError(actionError(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hist-body" aria-label="История версий Соула">
      <aside className="hist-list" aria-label={'Версии роли ' + roleName(role)}>
        <div className="hist-list-head">
          <span className="hist-kicker">Роль</span>
          <div className="select-wrap">
            <select className="select" aria-label="Роль истории" value={role} onChange={(event) => setRole(event.target.value)}>
              {ROLES.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <i className="i i-chev-down" aria-hidden="true" />
          </div>
          <span className="tag">{versions.length} версий</span>
        </div>
        <p className="hist-list-hint">Выберите версию, чтобы посмотреть метаданные.</p>
        <div className="hist-items">
          {versions.map((version, index) => (
            <button
              key={version.version}
              className={'hist-item' + (current?.version === version.version ? ' is-selected' : '')}
              type="button"
              aria-current={current?.version === version.version ? 'true' : undefined}
              onClick={() => setSelected(version.version)}
            >
              <span className="hist-version">v{version.version}{index === 0 ? <span className="tag">текущая</span> : null}</span>
              <span className="hist-meta">{formatStamp(version.changedAt)} · {version.changedBy ?? 'владелец'}</span>
            </button>
          ))}
          {versions.length === 0 ? <p className="field-hint">Версий нет.</p> : null}
        </div>
      </aside>

      <section className="hist-detail" aria-label={current ? 'Версия v' + current.version : 'Версия не выбрана'}>
        {current ? (
          <>
            <div className="hist-detail-head">
              <div>
                <div className="hist-kicker">Версия v{current.version}</div>
                <h2 className="hist-title">{roleName(role)}</h2>
                <p className="hist-sub">{formatStamp(current.changedAt)} · {current.changedBy ?? 'владелец'}</p>
              </div>
              <span className="tag">Соул и вставки</span>
            </div>
            <section className="hist-section" aria-label="Изменения Соула">
              <h3 className="hist-section-title">Соул</h3>
              <div className="hist-same">Текст снапшота роут /soul не отдаёт: версия приходит номером, автором и временем. Восстановление соберёт новую версию из текста этой.</div>
            </section>
            <section className="hist-section" aria-label="Изменения вставок">
              <h3 className="hist-section-title">Вставки</h3>
              <div className="hist-same">Текущих вставок: {data?.insertions?.length ?? 0}. История вставок по версиям не отдаётся.</div>
            </section>
            <div className="hist-detail-foot">
              <span className="hist-hint">Восстановление создаст новую версию - текущая не пропадёт.</span>
              <div className="modal-actions">
                <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void restore()}>
                  <i className="i i-refresh" aria-hidden="true" />Восстановить
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="orch-states">
            <StateView state={state} onRetry={reload} skeleton="list" empty={{ title: 'Версий нет', text: 'Соул этой роли ещё не сохранялся.' }} />
          </div>
        )}
        {notice ? <p className="setall-notice" role="status">{notice}</p> : null}
        {error ? <p className="setall-error" role="alert">{error}</p> : null}
        <button className="btn btn-ghost btn-sm hist-back" type="button" onClick={() => onNavigate('/settings/soul')}>
          <i className="i i-arrow-left" aria-hidden="true" />Роли и Соул
        </button>
      </section>
    </div>
  )
}

/* ---------- каркас экрана ---------- */

function SettingsNav({ section, onNavigate }) {
  return (
    <nav className="settings-nav" aria-label="Разделы настроек">
      <div className="set-nav">
        {SECTIONS.map((item) => (
          <a
            key={item.id}
            className="set-nav-item"
            data-nav={item.id}
            href={'#' + pathOfSection(item.id)}
            aria-current={section === item.id ? 'page' : undefined}
            onClick={(event) => {
              event.preventDefault()
              onNavigate(pathOfSection(item.id))
            }}
          >
            <i className={'i ' + item.icon} aria-hidden="true" />
            {item.nav}
          </a>
        ))}
      </div>
    </nav>
  )
}

function SettingsFooter({ model }) {
  const dirty = model.dirtyKeys.length
  return (
    <div className="settings-foot">
      <span className="modal-hint" role="status">
        {dirty ? 'Несохранённых изменений: ' + dirty : 'Изменения применяются после сохранения'}
      </span>
      <div className="modal-actions">
        <button className="btn btn-secondary" type="button" disabled={!dirty || model.saving} onClick={model.discard}>
          Отмена
        </button>
        <button className="btn btn-primary" type="button" disabled={!dirty || model.saving} onClick={() => void model.save()}>
          <i className="i i-check" aria-hidden="true" />
          {model.saving ? 'Сохраняю…' : 'Сохранить'}
        </button>
      </div>
    </div>
  )
}

/**
 * Экран S6: навигация разделов, панель по маршруту, общий футер сохранения.
 * route - начальный путь (тесты и прямая регистрация подмаршрута); без него
 * путь берётся из hash и обновляется по hashchange, как в shell.jsx.
 */
export function SettingsApp({ transport: provided, route }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const model = useSettings(transport)
  const [current, navigate] = useRoutePath(route)
  const [pending, setPending] = useState(null)
  const section = sectionOfPath(current)
  const isSoulRoute = section === 'soul' || section === 'soul-history'
  const activeSection = SECTIONS.find((item) => item.id === section)
  const dirty = model.dirtyKeys.length

  const go = useCallback((next) => {
    if (next === current) return
    if (dirty) setPending(next)
    else navigate(next)
  }, [current, dirty, navigate])

  useEffect(() => {
    if (!dirty) return undefined
    const onLeave = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    globalThis.addEventListener?.('beforeunload', onLeave)
    return () => globalThis.removeEventListener?.('beforeunload', onLeave)
  }, [dirty])

  const stateForView = { ...model.state, data: model.entries, lastData: model.state.lastEntries }

  return (
    <section className="orch-settings" data-state={section} aria-label="Настройки оркестратора">
      <style>{SETTINGS_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="settings-layout" data-state={section}>
        {section === 'sidebar' ? null : <SettingsNav section={section} onNavigate={go} />}
        <div className={'settings-content' + (isSoulRoute ? ' is-route' : '') + (section === 'sidebar' ? ' is-sidebar' : '')}>
          {isSoulRoute ? (
            <>
              <div className="settings-route-head">
                <div className="settings-route-head-left">
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => go(section === 'soul-history' ? '/settings/soul' : '/settings')}>
                    <i className="i i-arrow-left" aria-hidden="true" />
                    {section === 'soul-history' ? 'Роли и Соул' : 'Настройки'}
                  </button>
                  <span className="settings-route-title">{section === 'soul-history' ? 'История версий' : 'Роли и Соул'}</span>
                </div>
                <span className="settings-route-sub">{section === 'soul-history' ? 'версии Соула' : 'GET /soul'}</span>
              </div>
              {section === 'soul-history'
                ? <SoulHistoryScreen transport={transport} onNavigate={go} />
                : <SoulScreen transport={transport} onNavigate={go} />}
            </>
          ) : (
            <div className="orch-states settings-state-view">
              <StateView
                state={stateForView}
                onRetry={model.reload}
                skeleton="list"
                empty={{ title: 'Настроек нет', text: 'Store вернул пустой реестр настроек.' }}
              >
                {() => (section === 'all' || section === 'sidebar'
                  ? <AllRegistry model={model} compact={section === 'sidebar'} />
                  : <Pane section={activeSection ?? SECTIONS[0]} model={model} extra={extraOf(section, model, transport)} />)}
              </StateView>
            </div>
          )}
        </div>
      </div>

      {isSoulRoute ? null : <SettingsFooter model={model} />}

      {model.toast ? (
        <div className={'set-toast is-' + model.toast.tone} role="status">
          <i className={'i ' + (model.toast.tone === 'error' ? 'i-alert' : 'i-check')} aria-hidden="true" />
          {model.toast.text}
        </div>
      ) : null}

      {pending ? (
        <>
          <div className="set-confirm-backdrop" aria-hidden="true" onClick={() => setPending(null)} />
          <div className="set-confirm" role="alertdialog" aria-modal="true" aria-labelledby="set-confirm-title">
            <h2 id="set-confirm-title">Уйти без сохранения?</h2>
            <p>Несохранённых изменений: {dirty}. Они пропадут.</p>
            <div className="set-confirm-actions">
              <button className="btn btn-secondary" type="button" onClick={() => setPending(null)}>Остаться</button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  const next = pending
                  setPending(null)
                  model.discard()
                  navigate(next)
                }}
              >
                Уйти
              </button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  )
}

export const Component = SettingsApp
export default { path, label, Component }
