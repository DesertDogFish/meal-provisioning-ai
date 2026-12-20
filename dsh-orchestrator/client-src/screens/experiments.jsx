/**
 * 5A.11 · Эксперименты: страница S4 (/metrics/experiments) и S6
 * (/settings/experiments) макета provisions/orchestrator-panel-app перенесена
 * 1:1 - разметка, компоненты, состояния и CSS (styles/experiments-css.js).
 *
 * Данные - только транспорт панели (../transport.js), без мока:
 *   experimentList  {}                    -> { experiments: Experiment[], history?: HistoryEntry[],
 *                                             errorBudget?: ErrorBudget }
 *   experimentStart { ruleId, note? }     -> Experiment
 *   experimentStop  { id, reason }        -> Experiment
 *   experimentReport {}                  -> { records: DecisionRow[], summary?: DecisionSummary }
 *   settings        {}                    -> дерево реестра §6.6 (GET /settings)
 *   settingsChange  { key, value }        -> сохранённое значение (POST /settings/change)
 * Experiment - запись петли: id, ruleId, status (running|adopted|reverted|extended|set_aside),
 * decisionRule { metric, nStopCards, nStopEvents, armValues }, evaluation { effectPct,
 * ciPct: [low, high] | null, nA, nB, eventsA, eventsB } | null, decision, decisionReason,
 * stopReason. DecisionRow - строка журнала решений: id, ruleId, decision
 * (adopt|revert|extend|set_aside), effectPct, ci, nCards, stoppedAt.
 * Инструмента без роута транспорт отвечает NOT_CONNECTED - экран честно пишет
 * «не подключено» и не выдумывает эксперименты. Роутов experiment* в ROUTES
 * транспорта ещё нет: экран заполнится, когда оркестратор их подключит.
 * Настройки читаются из реального GET /settings; запись идёт по одному ключу
 * на вызов settingsChange (пока роута нет - честный NOT_CONNECTED).
 *
 * Состояния S10 - ./states.jsx; CSS живёт строкой в ../styles/experiments-css.js
 * (сборка клиента - esbuild без CSS-загрузчика).
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import EXPERIMENTS_CSS from '../styles/experiments-css.js'
import { createTransport, isNotConnected, notConnected, ToolError } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'
import { isDeprecatedSetting } from '../../lib/store/settings-audit.mjs'

/* ---------- рычаги §15.3 ---------- */

export const EXPERIMENT_LEVERS = Object.freeze([
  { no: 1, key: 'stages.required', variants: 'обязательно / нет', metric: 'доля итераций с первого раза', rule: '≥10 п.п.', direction: 'up' },
  { no: 2, key: 'agents.maxSessionMinutes', variants: '60 / 45', metric: 'total_min, падения', rule: 'медиана −10% при 95% CI', direction: 'down' },
  { no: 3, key: 'review.wipLimit', variants: '3 / 1', metric: 'queue Review, MTTR', rule: '−20% queue', direction: 'down' },
  { no: 4, key: 'slice.maxFiles', variants: '5 / 3', metric: 'implement_min, rounds', rule: 'меньше rounds', direction: 'down' },
  { no: 5, key: 'retry.backoff', variants: '10/30/60 / 30/60/120', metric: 'восстановление провайдера', rule: 'меньше провалов', direction: 'down' },
  { no: 6, key: 'brief.injectLimit', variants: 'номера H / с текстом', metric: 'повторные нарушения', rule: '−50% повторов', direction: 'down' },
  { no: 7, key: 'integrate.preCheck', variants: 'авто-список файлов / ручной', metric: 'integrate_refusal', rule: '0 отказов по файлам', direction: 'down' },
  { no: 8, key: 'worktree.syncBeforeCommit', variants: 'да / нет', metric: 'ложные красные guard', rule: '−80%', direction: 'down' },
  { no: 9, key: 'release.pushBy', variants: 'owner / auto', metric: 'готовность→пуш', rule: '−50% времени', direction: 'down' },
  { no: 10, key: 'pool.maxWorkers', variants: '1 / 3 на модель', metric: 'throughput, токены/карточка', rule: 'больше без роста токенов', direction: 'up' },
  { no: 11, key: 'agent.reuse', variants: 'переиспользовать / новый', metric: 'total_min, качество', rule: 'дешевле без падения', direction: 'down' },
  { no: 12, key: 'done.limit', variants: '15 / 10', metric: 'откаты, потери', rule: '0 откатов', direction: 'down' },
].filter((lever) => !isDeprecatedSetting(lever.key)))

export function leverOf(key) {
  return EXPERIMENT_LEVERS.find((lever) => lever.key === key)
}

/* ---------- словари эксперимента ---------- */

export const EXPERIMENT_STATUSES = Object.freeze(['running', 'adopted', 'reverted', 'extended', 'set_aside'])
export const EXPERIMENT_DECISIONS = Object.freeze(['adopt', 'revert', 'extend', 'set_aside'])

export const STATUS_LABELS = Object.freeze({
  running: 'идёт',
  adopted: 'принят',
  reverted: 'откачен',
  extended: 'продолжаем',
  set_aside: 'отложен',
})

export const DECISION_LABELS = Object.freeze({
  adopt: 'adopt',
  revert: 'revert',
  extend: 'extend',
  set_aside: 'set-aside',
})

/** Подписи чипов журнала решений: решение человеческим словом. */
export const DECISION_CHIP_LABELS = Object.freeze({
  adopt: 'принят',
  revert: 'откачен',
  extend: 'продлён',
  set_aside: 'отложен',
})

export function isExperimentStatus(value) {
  return typeof value === 'string' && EXPERIMENT_STATUSES.includes(value)
}

export function isExperimentDecision(value) {
  return typeof value === 'string' && EXPERIMENT_DECISIONS.includes(value)
}

/* ---------- настройки петли ---------- */

export const PAIN_METRICS = Object.freeze(['t_code', 't_review', 'error', 'flow_efficiency'])

export const PAIN_METRIC_LABELS = Object.freeze({
  t_code: 't_code',
  t_review: 't_review',
  error: 'ошибка',
  flow_efficiency: 'flow efficiency',
})

/** §15.3: n_stop - не меньше 15 карточек ИЛИ 50 событий на руку. */
export const MIN_N_STOP_CARDS = 15
export const MIN_N_STOP_EVENTS = 50

export const DEFAULT_EXPERIMENTS_SETTINGS = Object.freeze({
  painWeights: Object.freeze({ t_code: 1, t_review: 0.6, error: 0.8, flow_efficiency: 0.4 }),
  maxConcurrent: 2,
  nStopCards: MIN_N_STOP_CARDS,
  nStopEvents: MIN_N_STOP_EVENTS,
  killCriterionPct: 40,
  calibrationWindowCards: 180,
  errorBudgetThresholdPct: 20,
})

/* ---------- инструменты транспорта ---------- */

/** Клиентские имена experiment-роутов в ROUTES транспорта (camelCase, как flowEvent). */
export const EXPERIMENT_TOOLS = Object.freeze({
  list: 'experimentList',
  start: 'experimentStart',
  stop: 'experimentStop',
  report: 'experimentReport',
})

/** Настройки петли живут в общем реестре: чтение - GET /settings, запись - по ключу. */
export const SETTINGS_TOOL = 'settings'
export const SETTINGS_CHANGE_TOOL = 'settingsChange'

/* ---------- разбор ответов ---------- */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

function malformed(message) {
  throw new ToolError('MALFORMED', message)
}

const numberOr = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

const stringOrNull = (value) => (typeof value === 'string' && value ? value : null)

export function parseExperiment(value) {
  if (!isObject(value)) malformed('Эксперимент - не объект')
  const { id, ruleId, status } = value
  if (typeof id !== 'string' || !id) malformed('У эксперимента нет id')
  if (typeof ruleId !== 'string' || !ruleId) malformed('У эксперимента ' + id + ' нет ruleId')
  if (!isExperimentStatus(status)) malformed('У эксперимента ' + id + ' неизвестный статус')

  const rule = isObject(value.decisionRule) ? value.decisionRule : {}
  const arms = isObject(rule.armValues) ? rule.armValues : {}
  const evaluation = isObject(value.evaluation) ? value.evaluation : null
  const ci = evaluation && Array.isArray(evaluation.ciPct) ? evaluation.ciPct : []

  return {
    id,
    ruleId,
    flagKey: typeof value.flagKey === 'string' ? value.flagKey : ruleId,
    status,
    startedAt: typeof value.startedAt === 'string' ? value.startedAt : '',
    endedAt: stringOrNull(value.endedAt),
    decisionRule: {
      metric: typeof rule.metric === 'string' ? rule.metric : ruleId,
      direction: rule.direction === 'down' ? 'down' : 'up',
      thresholdPct: numberOr(rule.thresholdPct, 0),
      nStopCards: numberOr(rule.nStopCards, MIN_N_STOP_CARDS),
      nStopEvents: numberOr(rule.nStopEvents, MIN_N_STOP_EVENTS),
      armValues: { A: arms.A ?? null, B: arms.B ?? null },
      owner: typeof rule.owner === 'string' ? rule.owner : 'lead',
    },
    evaluation: evaluation
      ? {
          effectPct: numberOrNull(evaluation.effectPct),
          ciPct: [numberOrNull(ci[0]), numberOrNull(ci[1])],
          pPositive: numberOrNull(evaluation.pPositive),
          nA: numberOr(evaluation.nA, 0),
          nB: numberOr(evaluation.nB, 0),
          eventsA: numberOr(evaluation.eventsA, 0),
          eventsB: numberOr(evaluation.eventsB, 0),
        }
      : null,
    decision: isExperimentDecision(value.decision) ? value.decision : null,
    decisionReason: stringOrNull(value.decisionReason),
    stopReason: stringOrNull(value.stopReason),
  }
}

export function parseErrorBudget(value) {
  const raw = isObject(value) ? value : {}
  return {
    red: numberOr(raw.red, 0),
    windowCards: numberOr(raw.windowCards, 0),
    thresholdPct: numberOr(raw.thresholdPct, DEFAULT_EXPERIMENTS_SETTINGS.errorBudgetThresholdPct),
  }
}

function parseHistoryEntry(value) {
  if (!isObject(value) || typeof value.id !== 'number' || typeof value.text !== 'string') {
    malformed('Запись журнала экспериментов битая')
  }
  const kinds = ['start', 'stop', 'decision', 'settings']
  return {
    id: value.id,
    at: typeof value.at === 'string' ? value.at : '',
    expId: stringOrNull(value.expId),
    kind: typeof value.kind === 'string' && kinds.includes(value.kind) ? value.kind : 'settings',
    actor: value.actor === 'user' || value.actor === 'lead' ? value.actor : 'system',
    text: value.text,
  }
}

/** Ответ experiment_list -> обзор: эксперименты, журнал и бюджет ошибок. */
export function parseOverview(value) {
  if (!isObject(value)) malformed('Ответ экспериментов - не объект')
  if (!Array.isArray(value.experiments)) malformed('Ответ experiment_list без списка экспериментов')
  return {
    experiments: value.experiments.map(parseExperiment),
    history: Array.isArray(value.history) ? value.history.map(parseHistoryEntry) : [],
    errorBudget: parseErrorBudget(value.errorBudget),
  }
}

function parseCi(value) {
  if (value === null || value === undefined) return null
  const pair = Array.isArray(value) ? value : []
  const [low, high] = pair
  if (pair.length !== 2 || typeof low !== 'number' || !Number.isFinite(low) || typeof high !== 'number' || !Number.isFinite(high)) {
    malformed('ci строки журнала - [low, high] из двух чисел или null')
  }
  return [low, high]
}

function parseDecisionRow(value) {
  if (!isObject(value)) malformed('Строка журнала экспериментов - не объект')
  const { id, ruleId, decision } = value
  if (typeof id !== 'string' || !id) malformed('У строки журнала нет id')
  if (typeof ruleId !== 'string' || !ruleId) malformed('У строки ' + id + ' нет ruleId')
  if (!isExperimentDecision(decision)) malformed('У строки ' + id + ' неизвестное решение')
  return {
    id,
    ruleId,
    decision,
    effectPct: numberOrNull(value.effectPct),
    ci: parseCi(value.ci),
    nCards: numberOrNull(value.nCards) ?? 0,
    stoppedAt: typeof value.stoppedAt === 'string' && value.stoppedAt ? value.stoppedAt : null,
  }
}

function parseSummary(value) {
  return {
    adopted: numberOrNull(value.adopted) ?? 0,
    reverted: numberOrNull(value.reverted) ?? 0,
    extended: numberOrNull(value.extended) ?? 0,
    avgEffect: numberOrNull(value.avgEffect),
  }
}

const round2 = (value) => Math.round(value * 100) / 100

/**
 * Сводка по строкам журнала. extended считает только завершённые продления
 * (extend со stoppedAt): extend без stoppedAt - идущий эксперимент, а не решение.
 * Средний эффект - по принятым строкам с конечным effectPct.
 */
export function summarizeDecisions(records) {
  let adopted = 0
  let reverted = 0
  let extended = 0
  let effectSum = 0
  let effectN = 0
  for (const record of records) {
    if (record.decision === 'adopt') {
      adopted += 1
      if (record.effectPct !== null && Number.isFinite(record.effectPct)) {
        effectSum += record.effectPct
        effectN += 1
      }
    } else if (record.decision === 'revert') {
      reverted += 1
    } else if (record.decision === 'extend' && record.stoppedAt !== null) {
      extended += 1
    }
  }
  return { adopted, reverted, extended, avgEffect: effectN ? round2(effectSum / effectN) : null }
}

/** Ответ experiment_report -> строки журнала и сводка (если инструмент её не прислал - считаем сами). */
export function parseReport(value) {
  if (!isObject(value)) malformed('Ответ журнала решений - не объект')
  if (!Array.isArray(value.records)) malformed('Ответ experiment_report без строк журнала')
  const records = value.records.map(parseDecisionRow)
  const summary = isObject(value.summary) ? parseSummary(value.summary) : summarizeDecisions(records)
  return { records, summary }
}

/* ---------- настройки: реестр §6.6 <-> модель формы ---------- */

/**
 * Поля формы и их ключи реестра. scale - коэффициент показа: killCriterion в
 * реестре доля 0..1, а форма показывает процент; при записи делится обратно.
 * errorBudgetThresholdPct живёт в automation: отдельного ключа в experiments нет.
 */
export const SETTINGS_MAP = Object.freeze([
  { field: 'painWeights', key: 'experiments.painWeights' },
  { field: 'maxConcurrent', key: 'experiments.maxConcurrent' },
  { field: 'nStopCards', key: 'experiments.nStopCards' },
  { field: 'nStopEvents', key: 'experiments.nStopEvents' },
  { field: 'killCriterionPct', key: 'experiments.killCriterion', scale: 100 },
  { field: 'calibrationWindowCards', key: 'experiments.calibrationWindow' },
  { field: 'errorBudgetThresholdPct', key: 'automation.errorBudgetMaxRedPct' },
])

function valueAt(tree, key) {
  // Реестр отдаёт вложенное дерево, но плоский ключ тоже принимаем: форма не гадает о раскладке.
  if (isObject(tree) && key in tree) return tree[key]
  let node = tree
  for (const part of key.split('.')) {
    if (!isObject(node) || !(part in node)) return undefined
    node = node[part]
  }
  return node
}

function defaultSettings() {
  return { ...DEFAULT_EXPERIMENTS_SETTINGS, painWeights: { ...DEFAULT_EXPERIMENTS_SETTINGS.painWeights } }
}

/** GET /settings -> модель формы: недостающий ключ остаётся значением по умолчанию. */
export function parseSettings(value) {
  if (!isObject(value)) malformed('Ответ настроек - не объект')
  if (!isObject(value.settings)) malformed('В ответе нет дерева settings')
  const tree = value.settings
  const model = defaultSettings()

  for (const { field, key, scale } of SETTINGS_MAP) {
    const raw = valueAt(tree, key)
    if (field === 'painWeights') {
      if (!isObject(raw)) continue
      for (const metric of PAIN_METRICS) {
        const weight = raw[metric]
        if (typeof weight === 'number' && Number.isFinite(weight)) model.painWeights[metric] = weight
      }
      continue
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue
    model[field] = scale ? round2(raw * scale) : raw
  }
  return model
}

/** Модель формы -> пары {key, value} только по изменившимся полям (один ключ на вызов). */
export function settingsChanges(model, baseline) {
  const changes = []
  for (const { field, key, scale } of SETTINGS_MAP) {
    if (field === 'painWeights') {
      const changed = PAIN_METRICS.some((metric) => model.painWeights[metric] !== baseline.painWeights[metric])
      if (changed) changes.push({ key, value: { ...model.painWeights } })
      continue
    }
    if (model[field] === baseline[field]) continue
    changes.push({ key, value: scale ? model[field] / scale : model[field] })
  }
  return changes
}

export function validateExperimentsSettings(draft) {
  const errors = {}
  let anyWeight = false
  for (const metric of PAIN_METRICS) {
    const weight = draft.painWeights[metric]
    if (!Number.isFinite(weight) || weight < 0) errors['painWeights.' + metric] = 'Вес - число от 0'
    else if (weight > 0) anyWeight = true
  }
  if (!anyWeight) errors['painWeights.t_code'] = 'Хотя бы один вес больше нуля'

  if (!Number.isInteger(draft.maxConcurrent) || draft.maxConcurrent < 1 || draft.maxConcurrent > 10) {
    errors.maxConcurrent = 'Целое от 1 до 10'
  }
  if (!Number.isInteger(draft.nStopCards) || draft.nStopCards < 1) {
    errors.nStopCards = 'Целое ≥ 1'
  } else if (draft.nStopCards < MIN_N_STOP_CARDS && (!Number.isInteger(draft.nStopEvents) || draft.nStopEvents < MIN_N_STOP_EVENTS)) {
    errors.nStopCards = '§15.3: не меньше ' + MIN_N_STOP_CARDS + ' карточек или ' + MIN_N_STOP_EVENTS + ' событий на руку'
  }
  if (!Number.isInteger(draft.nStopEvents) || draft.nStopEvents < 1) errors.nStopEvents = 'Целое ≥ 1'
  if (!Number.isFinite(draft.killCriterionPct) || draft.killCriterionPct < 0 || draft.killCriterionPct > 100) {
    errors.killCriterionPct = 'Процент от 0 до 100'
  }
  if (!Number.isInteger(draft.calibrationWindowCards) || draft.calibrationWindowCards < 0) {
    errors.calibrationWindowCards = 'Целое ≥ 0 (0 — вся история)'
  }
  if (!Number.isFinite(draft.errorBudgetThresholdPct) || draft.errorBudgetThresholdPct < 0 || draft.errorBudgetThresholdPct > 100) {
    errors.errorBudgetThresholdPct = 'Процент от 0 до 100'
  }
  return errors
}

export function hasSettingsErrors(errors) {
  return Object.keys(errors).length > 0
}

/** Равенство настроек по всем полям: от него зависит активность Save. */
export function settingsEqual(a, b) {
  return (
    a.maxConcurrent === b.maxConcurrent &&
    a.nStopCards === b.nStopCards &&
    a.nStopEvents === b.nStopEvents &&
    a.killCriterionPct === b.killCriterionPct &&
    a.calibrationWindowCards === b.calibrationWindowCards &&
    a.errorBudgetThresholdPct === b.errorBudgetThresholdPct &&
    PAIN_METRICS.every((metric) => a.painWeights[metric] === b.painWeights[metric])
  )
}

/* ---------- формат для экрана ---------- */

const MINUS = '−'

export function formatPct(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const rounded = Math.round(value)
  return (rounded < 0 ? MINUS : rounded > 0 ? '+' : '') + Math.abs(rounded) + '%'
}

export function formatCi(ci) {
  if (!ci) return 'CI [—, —]'
  return 'CI [' + formatPct(ci[0]) + ', ' + formatPct(ci[1]) + ']'
}

/** ISO-дата в короткий вид панели: 2026-12-12T... -> 12.12. */
export function formatDay(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  return match ? match[3] + '.' + match[2] : '—'
}

/* ---------- расчёты ---------- */

export function errorBudgetShare(budget) {
  return budget.windowCards > 0 ? (budget.red / budget.windowCards) * 100 : 0
}

export function errorBudgetExceeded(budget) {
  return errorBudgetShare(budget) > budget.thresholdPct
}

function clampPct(value) {
  return Math.max(0, Math.min(100, value))
}

/** Прогресс рук до n_stop: карточки - минимум из двух рук, проценты ограничены 0..100. */
export function experimentProgress(experiment) {
  const rule = experiment.decisionRule
  const evaluation = experiment.evaluation
  const cards = Math.min(evaluation?.nA ?? 0, evaluation?.nB ?? 0)
  const events = Math.min(evaluation?.eventsA ?? 0, evaluation?.eventsB ?? 0)
  return {
    cards,
    events,
    cardsPct: rule.nStopCards > 0 ? clampPct((cards / rule.nStopCards) * 100) : 100,
    eventsPct: rule.nStopEvents > 0 ? clampPct((events / rule.nStopEvents) * 100) : 100,
    reached: (rule.nStopCards > 0 && cards >= rule.nStopCards) || (rule.nStopEvents > 0 && events >= rule.nStopEvents),
  }
}

/** Строки без дублей по id: остаётся последняя версия, порядок - первого появления. */
export function dedupeById(items) {
  const byId = new Map()
  for (const item of items) byId.set(item.id, item)
  return [...byId.values()]
}

const signedPctOf = (value) => (value === null ? 'нет данных' : formatPct(value))

function decisionText(experiment) {
  if (experiment.status === 'running') return ''
  if (experiment.status === 'adopted') {
    const evaluation = experiment.evaluation
    return formatPct(evaluation?.effectPct ?? null) + ' ' + formatCi(evaluation?.ciPct) + ' · решение ' + DECISION_LABELS[experiment.decision ?? 'adopt']
  }
  return 'причина: ' + (experiment.decisionReason ?? experiment.stopReason ?? 'нет данных')
}

/* ---------- состояния S10 ---------- */

/** Ошибка транспорта -> копия состояния S10: заголовок, причина, подсказка. */
export function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return {
      title: 'Эксперименты не подключены',
      message,
      hint: 'У experiment-инструмента нет роута панели: экран заполнится, когда оркестратор подключит experiment-роуты.',
    }
  }
  if (cause?.code === 'MALFORMED') {
    return { title: 'Ответ экспериментов не по контракту', message, hint: 'Обновите панель и плагин оркестратора.' }
  }
  return { message }
}

/** Текст ошибки действия: отсутствие роута называется прямо, а не тонет в общем отказе. */
export function actionErrorText(cause) {
  const message = cause?.message ?? String(cause)
  return isNotConnected(cause) ? 'не подключено: ' + message : message
}

function dataOf(state) {
  if (state.status === 'ready') return state.data
  if (state.status === 'empty') return undefined
  return state.lastData
}

/** Запрос с состояниями S10: loading -> ready | empty, сбой -> error | offline, снимок остаётся. */
function useQuery(load, deps, options = {}) {
  const [state, setState] = useState({ status: 'loading' })
  const [nonce, setNonce] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load
  const emptyRef = useRef(options.emptyWhen)
  emptyRef.current = options.emptyWhen ?? ((data) => Array.isArray(data) && data.length === 0)

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data !== undefined || prev.lastData !== undefined ? prev : { status: 'loading' }))
    loadRef.current().then(
      (data) => {
        if (!alive) return
        setState(emptyRef.current(data) ? { status: 'empty', data } : { status: 'ready', data })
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
    // deps задаёт вызывающий: load намеренно не в списке (новая лямбда каждый рендер).
  }, [nonce, ...deps])

  const reload = useCallback(() => setNonce((value) => value + 1), [])
  return [state, reload]
}

/* ---------- транспорт ---------- */

async function callTool(transport, tool, args) {
  if (typeof transport?.call !== 'function') throw notConnected(tool)
  return transport.call(tool, args)
}

export async function loadOverview(transport) {
  return parseOverview(await callTool(transport, EXPERIMENT_TOOLS.list, {}))
}

export async function loadDecisionReport(transport) {
  return parseReport(await callTool(transport, EXPERIMENT_TOOLS.report, {}))
}

export async function loadSettings(transport) {
  return parseSettings(await callTool(transport, SETTINGS_TOOL, {}))
}

/**
 * Сохранить изменённые поля: settingsChange принимает один ключ на вызов, поэтому
 * «Сохранить» шлёт по вызову на изменение, а не пачку. После записи модель
 * перечитывается из реестра - сервер остаётся единственным судьёй значений.
 */
export async function saveSettings(transport, model, baseline) {
  for (const change of settingsChanges(model, baseline)) {
    await callTool(transport, SETTINGS_CHANGE_TOOL, change)
  }
  return loadSettings(transport)
}

/* ---------- части экрана ---------- */

function StartForm({ busy, onStart, onCancel }) {
  const [ruleId, setRuleId] = useState(EXPERIMENT_LEVERS[0].key)
  const [note, setNote] = useState('')
  const lever = leverOf(ruleId)

  function submit(event) {
    event.preventDefault()
    onStart(ruleId, note.trim())
  }

  return (
    <form className="exp-start" onSubmit={submit} aria-label="Запустить эксперимент">
      <div className="field">
        <label className="field-label" htmlFor="exp-lever">Рычаг</label>
        <div className="select-wrap">
          <select data-tip="Выбор рычага эксперимента: ключ, метрика и варианты" className="select" id="exp-lever" value={ruleId} onChange={(event) => setRuleId(event.target.value)}>
            {EXPERIMENT_LEVERS.map((item) => (
              <option key={item.key} value={item.key}>{item.no}. {item.key} · {item.metric}</option>
            ))}
          </select>
          <i className="i i-chev-down" aria-hidden="true" />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="exp-note">Заметка</label>
        <input className="input" id="exp-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="что меняем и зачем" />
      </div>
      <div className="exp-card-actions" style={{ marginTop: 0 }}>
        <button data-tip="Запустить эксперимент на выбранном рычаге" className="btn btn-primary btn-sm" type="submit" disabled={busy}>
          <i className="i i-play" aria-hidden="true" />Запустить
        </button>
        <button data-tip="Закрыть без запуска" className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>Отмена</button>
      </div>
      {lever ? <p className="exp-meta" style={{ gridColumn: '1 / -1' }}>правило: {lever.rule} · варианты: {lever.variants}</p> : null}
    </form>
  )
}

function StopForm({ experiment, busy, onStop, onCancel }) {
  const [reason, setReason] = useState('')

  function submit(event) {
    event.preventDefault()
    onStop(experiment.id, reason.trim())
  }

  return (
    <form className="exp-stop" onSubmit={submit} aria-label={'Остановить ' + experiment.id}>
      <div className="field">
        <label className="field-label" htmlFor={'stop-' + experiment.id}>Причина остановки</label>
        <input
          className="input"
          id={'stop-' + experiment.id}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="почему останавливаем - попадёт в журнал"
        />
      </div>
      <button data-tip="Остановить эксперимент: причина попадёт в журнал" className="btn btn-danger btn-sm" type="submit" disabled={busy || !reason.trim()}>Остановить эксперимент</button>
      <button data-tip="Не останавливать эксперимент" className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>Отмена</button>
    </form>
  )
}

function RunningCard({ experiment, busy, onStop }) {
  const [stopOpen, setStopOpen] = useState(false)
  const progress = experimentProgress(experiment)
  const lever = leverOf(experiment.ruleId)

  return (
    <article className="metric-card exp-card" aria-label={'Эксперимент ' + experiment.id + ': ' + experiment.ruleId}>
      <div className="metric-head">
        <h3>{experiment.ruleId}</h3>
        <span className="exp-status is-running">{STATUS_LABELS[experiment.status]}</span>
      </div>
      <p className="exp-meta">{lever?.metric ?? experiment.decisionRule.metric} · n_stop {experiment.decisionRule.nStopCards} карточек / {experiment.decisionRule.nStopEvents} событий</p>
      <div className="exp-arms">
        <span className="exp-arm">A <strong>{experiment.evaluation?.nA ?? 0}</strong></span>
        <span className="exp-arm">B <strong>{experiment.evaluation?.nB ?? 0}</strong></span>
      </div>
      <div className="exp-effect">
        <span className="exp-effect-value">{signedPctOf(experiment.evaluation?.effectPct ?? null)}</span>
        <span className="exp-ci">{formatCi(experiment.evaluation?.ciPct)}</span>
      </div>
      <div className="exp-progress" aria-label={'Прогресс до n_stop: ' + experiment.id}>
        <div className="exp-progress-row"><span>карточки {progress.cards}/{experiment.decisionRule.nStopCards}</span><span>{Math.round(progress.cardsPct)}%</span></div>
        <div className="exp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.cardsPct)} aria-label={'карточек на руку: ' + progress.cards + ' из ' + experiment.decisionRule.nStopCards}>
          <i style={{ width: progress.cardsPct + '%' }} />
        </div>
        <div className="exp-progress-row"><span>события {progress.events}/{experiment.decisionRule.nStopEvents}</span><span>{Math.round(progress.eventsPct)}%</span></div>
        <div className="exp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.eventsPct)} aria-label={'событий на руку: ' + progress.events + ' из ' + experiment.decisionRule.nStopEvents}>
          <i style={{ width: progress.eventsPct + '%' }} />
        </div>
        {progress.reached ? <p className="exp-meta">n_stop достигнут - можно принимать решение</p> : null}
      </div>
      {stopOpen ? (
        <StopForm
          experiment={experiment}
          busy={busy}
          onStop={onStop}
          onCancel={() => setStopOpen(false)}
        />
      ) : (
        <div className="exp-card-actions">
          <button data-tip="Остановить эксперимент с причиной" className="btn btn-secondary btn-sm" type="button" onClick={() => setStopOpen(true)}>Остановить</button>
        </div>
      )}
    </article>
  )
}

function ErrorBudgetCard({ budget }) {
  const share = errorBudgetShare(budget)
  const exceeded = errorBudgetExceeded(budget)
  return (
    <article className="metric-card exp-card">
      <div className="metric-head">
        <h3>Бюджет ошибок</h3>
        <span className="metric-sub">доля красных / окно</span>
      </div>
      <div className="exp-budget">
        <strong>{budget.red}</strong>
        <span>/ {budget.windowCards} · {Math.round(share)}% при пороге {budget.thresholdPct}%</span>
      </div>
      <div
        className="exp-bar"
        role="img"
        aria-label={'Бюджет ошибок: ' + budget.red + ' красных из ' + budget.windowCards + ', порог ' + budget.thresholdPct + '%'}
      >
        <i style={{ width: Math.min(100, share) + '%' }} />
      </div>
      <p className="exp-meta">{exceeded ? 'порог превышен - новые эксперименты не стартуют' : 'в пределах порога'}</p>
    </article>
  )
}

function HistoryList({ entries }) {
  return (
    <article className="metric-card" aria-label="История экспериментов">
      <div className="metric-head">
        <h3>История экспериментов</h3>
        <span className="metric-sub">{entries.length} записей</span>
      </div>
      {entries.length ? (
        <ol className="exp-history">
          {entries.map((entry) => (
            <li key={entry.id}>
              <time dateTime={entry.at}>{formatDay(entry.at)}</time>
              <span className="exp-history-kind">{entry.kind}</span>
              <span>{entry.text}</span>
              <span className="exp-history-actor">{entry.actor}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="feed-hint">История пуста</p>
      )}
    </article>
  )
}

/** Блок S4 «История решений»: журнал решений петли отдельным запросом - его ошибка не гасит обзор. */
function DecisionsHistory({ transport }) {
  const [state, reload] = useQuery(() => loadDecisionReport(transport), [transport], {
    emptyWhen: (data) => data.records.length === 0,
  })
  const [filter, setFilter] = useState('all')
  const summary = dataOf(state)?.summary

  return (
    <article className="metric-card exp-history-card" aria-label="История решений">
      <div className="exp-history-head">
        <h3>История решений</h3>
        <span className="exp-history-kpi">
          средний эффект принятых <strong>{summary ? formatPct(summary.avgEffect) : '…'}</strong>
          {summary ? <span className="exp-meta">принято {summary.adopted} · откачено {summary.reverted} · продлено {summary.extended}</span> : null}
        </span>
      </div>
      <div className="orch-states exp-states">
        <StateView
          state={state}
          onRetry={reload}
          skeleton="list"
          empty={{ title: 'Решений пока нет', text: 'Журнал заполнится, когда петля примет первое решение по эксперименту.' }}
        >
        {(data) => {
          const shown = filter === 'all' ? data.records : data.records.filter((record) => record.decision === filter)
          return (
            <>
              <div className="exp-history-toolbar">
                <label className="field-label" htmlFor="exp-history-filter">Решение</label>
                <div className="select-wrap">
                  <select data-tip="Фильтр истории по решению"
                    className="select"
                    id="exp-history-filter"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                  >
                    <option value="all">Все решения</option>
                    {EXPERIMENT_DECISIONS.map((decision) => (
                      <option key={decision} value={decision}>{DECISION_CHIP_LABELS[decision]}</option>
                    ))}
                  </select>
                  <i className="i i-chev-down" aria-hidden="true" />
                </div>
                <span className="exp-history-count">{shown.length} из {data.records.length}</span>
              </div>
              {shown.length ? (
                <div className="exp-history-table-wrap">
                  <table className="exp-history-table" aria-label="История решений по экспериментам">
                    <thead>
                      <tr>
                        <th scope="col">Правило</th>
                        <th scope="col">Решение</th>
                        <th scope="col">Эффект, CI</th>
                        <th scope="col" className="exp-num">Карточек</th>
                        <th scope="col">Дата</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((record) => (
                        <tr key={record.id}>
                          <td className="exp-rule">{record.ruleId}</td>
                          <td><span className={'exp-history-chip is-' + record.decision}>{DECISION_CHIP_LABELS[record.decision]}</span></td>
                          <td>{formatPct(record.effectPct)} <span className="exp-ci">{formatCi(record.ci)}</span></td>
                          <td className="exp-num">{record.nCards}</td>
                          <td className="exp-date">{record.stoppedAt ? formatDay(record.stoppedAt) : 'идёт'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="exp-history-count">Нет решений с этим фильтром</p>
              )}
            </>
          )
        }}
        </StateView>
      </div>
    </article>
  )
}

/** Бейдж канала связи: realtime-роута в панели нет, поэтому канал честно выключен. */
const CHANNEL_BADGE = Object.freeze({
  label: 'канал выкл',
  title: 'Realtime-канал не подключён',
  style: Object.freeze({
    display: 'inline-flex',
    alignItems: 'center',
    height: 20,
    padding: '0 6px',
    borderRadius: 'var(--r-chip)',
    fontSize: 'var(--fs-micro)',
    lineHeight: 'var(--lh-micro)',
    fontWeight: 600,
    whiteSpace: 'nowrap',
    background: 'var(--surface-2)',
    color: 'var(--text-muted)',
  }),
})

/** Экран S4 «Эксперименты»: обзор петли, запуск/остановка и история решений. */
export function ExperimentsScreen({ transport: provided } = {}) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [state, reload] = useQuery(() => loadOverview(transport), [transport], {
    emptyWhen: (data) => data.experiments.length === 0,
  })
  const [startOpen, setStartOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(null)

  const overview = dataOf(state)
  // Эксперимент уникален по id: повтор в ответе сервера не размножает карточки и решения.
  const experiments = dedupeById(overview?.experiments ?? [])
  const running = experiments.filter((experiment) => experiment.status === 'running')
  const decided = experiments.filter((experiment) => experiment.status !== 'running')
  const runningLabel = state.status === 'ready' ? running.length + ' идут' : state.status === 'empty' ? '0 идут' : '…'

  async function run(action) {
    setBusy(true)
    setActionError(null)
    try {
      await action()
      reload()
      return true
    } catch (error) {
      setActionError(actionErrorText(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function start(ruleId, note) {
    const done = await run(() => callTool(transport, EXPERIMENT_TOOLS.start, note ? { ruleId, note } : { ruleId }))
    if (done) setStartOpen(false)
  }

  async function stop(id, reason) {
    await run(() => callTool(transport, EXPERIMENT_TOOLS.stop, { id, reason }))
  }

  return (
    <section className="exp-section orch-experiments" aria-label="Эксперименты">
      <style>{EXPERIMENTS_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="exp-head">
        <div>
          <h2>Эксперименты</h2>
          <p className="exp-sub">Идущие, последние решения и бюджет ошибок</p>
        </div>
        <div className="exp-head-actions">
          <span role="status" aria-live="polite" title={CHANNEL_BADGE.title} style={CHANNEL_BADGE.style}>{CHANNEL_BADGE.label}</span>
          <span className="exp-count">{runningLabel}</span>
          <button data-tip={startOpen ? 'Скрыть форму запуска' : 'Открыть форму запуска эксперимента'} className="btn btn-primary btn-sm" type="button" aria-expanded={startOpen} onClick={() => setStartOpen((value) => !value)}>
            <i className="i i-play" aria-hidden="true" />Запустить эксперимент
          </button>
          <button data-tip={historyOpen ? 'Скрыть историю решений' : 'Показать историю решений'} className="btn btn-secondary btn-sm" type="button" aria-expanded={historyOpen} onClick={() => setHistoryOpen((value) => !value)}>
            <i className="i i-clock" aria-hidden="true" />Посмотреть историю
          </button>
        </div>
      </div>

      {actionError ? (
        <div className="calib-error" role="alert" style={{ display: 'flex' }}>
          <i className="i i-alert" aria-hidden="true" />
          <div className="calib-error-copy"><strong>Действие не выполнено</strong><p>{actionError}</p></div>
        </div>
      ) : null}

      {startOpen ? (
        <StartForm busy={busy} onStart={start} onCancel={() => setStartOpen(false)} />
      ) : null}

      <div className="orch-states exp-states">
        <StateView
          state={state}
          onRetry={reload}
          skeleton="list"
          empty={{
            title: 'Экспериментов нет',
            text: 'Запустится по боли из журнала - или запусти вручную кнопкой выше.',
          }}
        >
          {(data) => (
            <>
              <div className="exp-grid">
                {running.map((experiment) => (
                  <RunningCard key={experiment.id} experiment={experiment} busy={busy} onStop={stop} />
                ))}
                <ErrorBudgetCard budget={data.errorBudget} />
              </div>
              {decided.length ? (
                <div className="exp-decisions" aria-label="Последние решения по экспериментам">
                  {decided.map((experiment) => (
                    <span className={'exp-decision' + (experiment.status === 'reverted' ? ' is-reverted' : '')} key={experiment.id}>
                      <i className={'i ' + (experiment.status === 'adopted' ? 'i-check' : 'i-x')} aria-hidden="true" />
                      {experiment.ruleId} - {STATUS_LABELS[experiment.status]} {decisionText(experiment)}
                    </span>
                  ))}
                </div>
              ) : null}
              {historyOpen ? <HistoryList entries={data.history} /> : null}
            </>
          )}
        </StateView>
      </div>

      <DecisionsHistory transport={transport} />
    </section>
  )
}

/* ---------- S6: настройки экспериментов ---------- */

function NumberField({ id, label, value, error, unit, min, max, step, onChange }) {
  const input = (
    <input
      className="input"
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      value={Number.isFinite(value) ? value : ''}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? id + '-error' : undefined}
      onChange={(event) => onChange(event.target.value)}
    />
  )
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      {unit ? <div className="unit-input">{input}<span>{unit}</span></div> : input}
      {error ? <p className="exp-field-error" id={id + '-error'}>{error}</p> : null}
    </div>
  )
}

function SettingsForm({ initial, transport }) {
  const [baseline, setBaseline] = useState(initial)
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const model = draft ?? baseline
  const errors = validateExperimentsSettings(model)
  const dirty = !settingsEqual(model, baseline)
  const canSave = dirty && !hasSettingsErrors(errors) && !saving

  function patchNumber(key, raw) {
    const value = raw === '' ? Number.NaN : Number(raw)
    setDraft({ ...model, [key]: value })
    setNotice(null)
  }

  function patchWeight(metric, raw) {
    const value = raw === '' ? Number.NaN : Number(raw)
    setDraft({ ...model, painWeights: { ...model.painWeights, [metric]: value } })
    setNotice(null)
  }

  async function save() {
    if (!canSave) return
    setSaving(true)
    setSaveError(null)
    try {
      const saved = await saveSettings(transport, model, baseline)
      setBaseline(saved)
      setDraft(null)
      setNotice('Сохранено')
    } catch (error) {
      setSaveError(actionErrorText(error))
    } finally {
      setSaving(false)
    }
  }

  function cancel() {
    setDraft(null)
    setNotice(null)
    setSaveError(null)
  }

  return (
    <>
      <div className="exp-block-title">Веса боли</div>
      <div className="exp-weights">
        {PAIN_METRICS.map((metric) => (
          <NumberField
            key={metric}
            id={'exp-w-' + metric}
            label={PAIN_METRIC_LABELS[metric]}
            value={model.painWeights[metric]}
            error={errors['painWeights.' + metric]}
            min={0}
            step={0.1}
            onChange={(raw) => patchWeight(metric, raw)}
          />
        ))}
      </div>

      <div className="exp-block-title">Параметры</div>
      <div className="exp-fields">
        <NumberField id="exp-concurrent" label="maxConcurrent" value={model.maxConcurrent} error={errors.maxConcurrent} min={1} max={10} onChange={(raw) => patchNumber('maxConcurrent', raw)} />
        <NumberField id="exp-stop-cards" label="nStop карточек" value={model.nStopCards} error={errors.nStopCards} min={1} onChange={(raw) => patchNumber('nStopCards', raw)} />
        <NumberField id="exp-stop-events" label="nStop событий" value={model.nStopEvents} error={errors.nStopEvents} min={1} onChange={(raw) => patchNumber('nStopEvents', raw)} />
        <NumberField id="exp-kill" label="kill-критерий" value={model.killCriterionPct} error={errors.killCriterionPct} unit="%" min={0} max={100} onChange={(raw) => patchNumber('killCriterionPct', raw)} />
        <NumberField id="exp-calibration" label="окно калибровки (0 — вся история)" value={model.calibrationWindowCards} error={errors.calibrationWindowCards} unit="карточек" min={0} onChange={(raw) => patchNumber('calibrationWindowCards', raw)} />
        <NumberField id="exp-budget" label="порог бюджета ошибок" value={model.errorBudgetThresholdPct} error={errors.errorBudgetThresholdPct} unit="%" min={0} max={100} onChange={(raw) => patchNumber('errorBudgetThresholdPct', raw)} />
      </div>

      {saveError ? (
        <div className="calib-error exp-save-error" role="alert" style={{ display: 'flex' }}>
          <i className="i i-alert" aria-hidden="true" />
          <div className="calib-error-copy"><strong>Не сохранено</strong><p>{saveError}</p></div>
        </div>
      ) : null}

      <div className="exp-settings-actions">
        <span className="modal-hint" role="status">
          {notice ?? (hasSettingsErrors(errors) ? 'Есть ошибки - Save заблокирован' : dirty ? 'Есть несохранённые изменения' : 'Изменений нет')}
        </span>
        {dirty ? <button data-tip="Отменить правку настроек" className="btn btn-secondary" type="button" onClick={cancel}>Отмена</button> : null}
        <button data-tip="Сохранить настройки эксперимента" className="btn btn-primary" type="button" onClick={save} disabled={!canSave}>Сохранить</button>
      </div>
    </>
  )
}

/** Экран S6 «Эксперименты»: веса боли и параметры петли из реестра настроек. */
export function ExperimentsSettingsScreen({ transport: provided } = {}) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [state, reload] = useQuery(() => loadSettings(transport), [transport])

  return (
    <section className="exp-settings orch-experiments" aria-label="Эксперименты">
      <style>{EXPERIMENTS_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="set-head">
        <h2>Эксперименты</h2>
        <p>Веса боли, параметры запуска и журнал экспериментов.</p>
      </div>
      <div className="orch-states exp-states">
        <StateView
          state={state}
          onRetry={reload}
          skeleton="list"
          empty={{ title: 'Настроек нет', text: 'Сервер вернул пустой ответ - повтори запрос.' }}
        >
          {(initial) => <SettingsForm initial={initial} transport={transport} />}
        </StateView>
      </div>
    </section>
  )
}

/* ---------- дескрипторы маршрутов ---------- */

export const path = '/metrics/experiments'
export const label = 'Эксперименты'
export const Component = ExperimentsScreen
export const settingsPath = '/settings/experiments'
export const settingsLabel = 'Эксперименты'
export const settingsComponent = ExperimentsSettingsScreen

export const routes = Object.freeze([
  Object.freeze({ path, label, Component }),
  Object.freeze({ path: settingsPath, label: settingsLabel, Component: settingsComponent }),
])

export default { path, label, Component, routes }
