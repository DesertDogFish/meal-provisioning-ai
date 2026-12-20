/**
 * k5897 · Экран улучшений (/improvements): сигналы с числами, кандидаты и их путь,
 * активный инжект с эффектом, архив. Данные - только реальные роуты панели
 * (transport.js): GET /improvements/signals, /candidates, /inject, /archive.
 * Ничего не выдумываем: пустой store даёт пустое состояние S10, битый конверт -
 * ошибку MALFORMED, сбой связи - offline с последним снимком.
 *
 * CSS живёт строкой в ../styles/improvements-css.js: esbuild собирает клиент без
 * CSS-загрузчика (так же устроены metrics-css.js и states.jsx).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import IMPROVEMENTS_CSS from '../styles/improvements-css.js'
import { createTransport, ToolError } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'

/** Подписи статусов жизненного цикла кандидата (§15.6). */
export const STATUS_LABELS = Object.freeze({
  open: 'открыт',
  active: 'активен',
  confirmed: 'подтверждён',
  reverted: 'откачен',
  archived: 'в архиве',
})

/** Подписи трёх путей улучшения. */
export const PATH_LABELS = Object.freeze({
  inject: 'инжект',
  card: 'карточка',
  practice: 'практика',
})

/** Подписи решения по эффекту. */
export const DECISION_LABELS = Object.freeze({
  confirmed: 'подтверждён',
  reverted: 'откачен',
  expired: 'просрочен',
  extend: 'наблюдение',
})

const DEFAULT_PATHS = Object.freeze(['inject', 'card', 'practice'])
const DEFAULT_STATUSES = Object.freeze(['open', 'active', 'confirmed', 'reverted', 'archived'])

/** Вкладки экрана в порядке чтения петли: сигнал -> кандидат -> инжект -> архив. */
export const IMPROVEMENT_TABS = Object.freeze([
  Object.freeze({ id: 'signals', label: 'Сигналы' }),
  Object.freeze({ id: 'candidates', label: 'Кандидаты' }),
  Object.freeze({ id: 'inject', label: 'Активный инжект' }),
  Object.freeze({ id: 'archive', label: 'Архив' }),
])

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const malformed = (message) => new ToolError('MALFORMED', message)
const textOrNull = (value) => (typeof value === 'string' && value !== '' ? value : null)
const finiteOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const numberOrNull = (value) => {
  const n = finiteOrNull(value)
  return n !== null && n >= 0 ? n : null
}
const idList = (value) => (Array.isArray(value)
  ? value.filter((item) => typeof item === 'number' && Number.isFinite(item) || typeof item === 'string' && item !== '')
  : [])
const stringList = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item !== '') : [])

/** Массив объектов ответа: отсутствие - пустой список, не массив - битый конверт. */
function rowsOf(value, name, map) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw malformed(name + ' - не массив')
  return value.filter(isObject).map(map)
}

/** Словарь «ключ -> число»: мусор и отрицательные значения не попадают в числа экрана. */
function countsOf(value) {
  if (!isObject(value)) return {}
  const out = {}
  for (const [key, raw] of Object.entries(value)) {
    const n = numberOrNull(raw)
    if (n !== null) out[key] = n
  }
  return out
}

/** Одна строка сигнала: числа окна, порог, тренд, evidence. */
export function parseSignal(row) {
  return {
    id: textOrNull(row.id) ?? '',
    title: textOrNull(row.title) ?? textOrNull(row.id) ?? 'сигнал',
    unit: textOrNull(row.unit) ?? '',
    n: numberOrNull(row.n) ?? 0,
    value: finiteOrNull(row.value),
    share: finiteOrNull(row.share),
    trend: textOrNull(row.trend),
    delta: finiteOrNull(row.delta),
    threshold: finiteOrNull(row.threshold),
    minN: numberOrNull(row.minN),
    repeatable: row.repeatable === true,
    evidence: idList(row.evidence),
  }
}

/** Сохранённое наблюдение сигнала (store.signals.latestObservations). */
export function parseObservation(row) {
  return {
    id: finiteOrNull(row.id),
    signal: textOrNull(row.signal) ?? '',
    bucket: textOrNull(row.bucket),
    windowFrom: textOrNull(row.windowFrom),
    windowTo: textOrNull(row.windowTo),
    n: numberOrNull(row.n) ?? 0,
    value: finiteOrNull(row.value),
    share: finiteOrNull(row.share),
    trend: textOrNull(row.trend),
    unit: textOrNull(row.unit) ?? '',
    evidence: idList(row.evidence),
    repeatable: row.repeatable === true,
    createdAt: textOrNull(row.createdAt),
  }
}

/** Открытый сигнал-кандидат (store.signals.listCandidates). */
export function parseSignalCandidate(row) {
  return {
    id: finiteOrNull(row.id),
    signal: textOrNull(row.signal) ?? '',
    observationId: finiteOrNull(row.observationId),
    title: textOrNull(row.title) ?? '',
    value: finiteOrNull(row.value),
    n: numberOrNull(row.n) ?? 0,
    threshold: finiteOrNull(row.threshold),
    status: textOrNull(row.status) ?? 'open',
    evidence: idList(row.evidence),
    createdAt: textOrNull(row.createdAt),
    updatedAt: textOrNull(row.updatedAt),
  }
}

/** Записанный эффект кандидата: решение, число, CI, доля, выборки. */
export function parseEffect(value) {
  if (!isObject(value)) return null
  const decision = textOrNull(value.decision)
  if (!decision) return null
  const ci = Array.isArray(value.ci) && value.ci.length === 2
    ? [finiteOrNull(value.ci[0]), finiteOrNull(value.ci[1])]
    : null
  return {
    decision,
    effect: finiteOrNull(value.effect),
    ci,
    relativePct: finiteOrNull(value.relativePct),
    pPositive: finiteOrNull(value.pPositive),
    nA: numberOrNull(value.nA) ?? 0,
    nB: numberOrNull(value.nB) ?? 0,
    reason: textOrNull(value.reason) ?? '',
    at: textOrNull(value.at),
  }
}

/** Кандидат улучшения (improvement_candidates store) со всеми полями пути и эффекта. */
export function parseImprovement(row) {
  const pathValue = textOrNull(row.path)
  return {
    id: finiteOrNull(row.id),
    signal: textOrNull(row.signal) ?? '',
    signalCandidateId: finiteOrNull(row.signalCandidateId),
    title: textOrNull(row.title) ?? 'кандидат',
    metric: textOrNull(row.metric) ?? '',
    direction: textOrNull(row.direction),
    unit: textOrNull(row.unit) ?? '',
    baselineFrom: textOrNull(row.baselineFrom),
    baselineTo: textOrNull(row.baselineTo),
    windowFrom: textOrNull(row.windowFrom),
    windowTo: textOrNull(row.windowTo),
    path: pathValue && DEFAULT_PATHS.includes(pathValue) ? pathValue : null,
    pathRef: textOrNull(row.pathRef),
    status: textOrNull(row.status) ?? 'open',
    activatedAt: textOrNull(row.activatedAt),
    decidedAt: textOrNull(row.decidedAt),
    evidence: idList(row.evidence),
    effect: parseEffect(row.effect),
    epitaph: textOrNull(row.epitaph),
    archivedAt: textOrNull(row.archivedAt),
    createdAt: textOrNull(row.createdAt),
    updatedAt: textOrNull(row.updatedAt),
  }
}

/** Правило инжекта (inject_rules store): текст, условие, статус, score, причина. */
export function parseInjectRule(row) {
  return {
    id: textOrNull(row.id) ?? '',
    text: textOrNull(row.text) ?? '',
    condition: isObject(row.condition) ? row.condition : {},
    status: textOrNull(row.status) ?? 'active',
    evidence: textOrNull(row.evidence) ?? '',
    score: finiteOrNull(row.score),
    reason: textOrNull(row.reason) ?? '',
    core: row.core === true,
    includedAt: textOrNull(row.includedAt),
    effectAt: textOrNull(row.effectAt),
    createdAt: textOrNull(row.createdAt),
    updatedAt: textOrNull(row.updatedAt),
  }
}

/** Бюджет инжекта (injectBudgetStatus) в форме экрана. */
export function parseBudget(value) {
  if (!isObject(value)) return null
  const out = {
    limitKb: finiteOrNull(value.limitKb),
    limitBytes: finiteOrNull(value.limitBytes),
    limitBlocks: finiteOrNull(value.limitBlocks),
    bytes: finiteOrNull(value.bytes),
    usedBytes: finiteOrNull(value.usedBytes),
    blocks: numberOrNull(value.blocks),
    usedBlocks: numberOrNull(value.usedBlocks),
    usedKb: finiteOrNull(value.usedKb),
    renderedBytes: finiteOrNull(value.renderedBytes),
    bytesPct: finiteOrNull(value.bytesPct),
    blocksPct: finiteOrNull(value.blocksPct),
    pct: finiteOrNull(value.pct),
    warn: value.warn === true,
    activeCount: numberOrNull(value.activeCount) ?? 0,
    excludedCount: numberOrNull(value.excludedCount) ?? 0,
    pausedCount: numberOrNull(value.pausedCount) ?? 0,
    archivedCount: numberOrNull(value.archivedCount) ?? 0,
    excluded: rowsOf(value.excluded, 'budget.excluded', (row) => ({
      id: textOrNull(row.id) ?? '',
      score: finiteOrNull(row.score),
      bytes: finiteOrNull(row.bytes),
      reason: textOrNull(row.reason) ?? '',
      replaceCandidate: row.replaceCandidate === true,
    })),
    paused: rowsOf(value.paused, 'budget.paused', (row) => ({
      id: textOrNull(row.id) ?? '',
      reason: textOrNull(row.reason) ?? '',
    })),
    candidates: stringList(value.candidates),
    at: textOrNull(value.at),
  }
  return out
}

export function parseSignalsResponse(value) {
  if (!isObject(value)) throw malformed('Ответ сигналов - не объект')
  const window = isObject(value.window) ? value.window : {}
  return {
    at: textOrNull(value.at),
    window: {
      since: textOrNull(window.since),
      until: textOrNull(window.until),
      previousSince: textOrNull(window.previousSince),
    },
    signals: rowsOf(value.signals, 'signals', parseSignal),
    suggested: rowsOf(value.suggested, 'suggested', parseSignal),
    candidates: rowsOf(value.candidates, 'signals.candidates', parseSignalCandidate),
    observations: rowsOf(value.observations, 'observations', parseObservation),
  }
}

export function parseCandidatesResponse(value) {
  if (!isObject(value)) throw malformed('Ответ кандидатов - не объект')
  const paths = stringList(value.paths)
  const statuses = stringList(value.statuses)
  return {
    candidates: rowsOf(value.candidates, 'candidates', parseImprovement),
    counts: countsOf(value.counts),
    paths: paths.length ? paths : [...DEFAULT_PATHS],
    statuses: statuses.length ? statuses : [...DEFAULT_STATUSES],
  }
}

export function parseInjectResponse(value) {
  if (!isObject(value)) throw malformed('Ответ инжекта - не объект')
  return {
    at: textOrNull(value.at),
    budget: parseBudget(value.budget),
    rules: rowsOf(value.rules, 'rules', parseInjectRule),
    injections: rowsOf(value.injections, 'injections', parseImprovement),
    counts: countsOf(value.counts),
  }
}

export function parseArchiveResponse(value) {
  if (!isObject(value)) throw malformed('Ответ архива - не объект')
  return {
    improvements: rowsOf(value.improvements, 'improvements', parseImprovement),
    injectRules: rowsOf(value.injectRules, 'injectRules', parseInjectRule),
    counts: countsOf(value.counts),
  }
}

/** Все четыре ответа -> снимок экрана. Любой битый конверт - MALFORMED. */
export function parseImprovementsSnapshot({ signals, candidates, inject, archive }) {
  return {
    signals: parseSignalsResponse(signals),
    candidates: parseCandidatesResponse(candidates),
    inject: parseInjectResponse(inject),
    archive: parseArchiveResponse(archive),
  }
}

/** Дата ISO -> «YYYY-MM-DD HH:MM UTC» без зависимости от локали; null - прочерк. */
export function formatDate(value) {
  const ms = Date.parse(String(value ?? ''))
  if (!Number.isFinite(ms)) return '—'
  return new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
}

/** Число для экрана: null - прочерк, дробное - до двух знаков. */
export function formatNumber(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100)
}

/** Значение сигнала с единицей: отсутствие данных - «нет данных», не ноль. */
export function formatSignalValue(signal) {
  if (!signal || signal.value === null || signal.value === undefined) return 'нет данных'
  return formatNumber(signal.value) + (signal.unit ? ' ' + signal.unit : '')
}

/** Условие правила инжекта: key=value через «·», пустое - «все карточки». */
export function formatCondition(condition) {
  if (!isObject(condition)) return '—'
  const parts = Object.entries(condition)
    .filter(([, value]) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0))
    .map(([key, value]) => key + '=' + (Array.isArray(value) ? value.join('|') : String(value)))
  return parts.length ? parts.join(' · ') : 'все карточки'
}

/** Эффект кандидата одной строкой: решение, число, CI, доля, выборки. */
export function formatEffect(effect) {
  if (!effect) return 'эффект не записан'
  const parts = [DECISION_LABELS[effect.decision] ?? effect.decision]
  if (effect.effect !== null) parts.push('эффект ' + formatNumber(effect.effect))
  if (effect.ci) parts.push('CI [' + formatNumber(effect.ci[0]) + '; ' + formatNumber(effect.ci[1]) + ']')
  if (effect.relativePct !== null) parts.push(formatNumber(effect.relativePct) + '%')
  if (effect.nA || effect.nB) parts.push('n ' + effect.nA + '/' + effect.nB)
  return parts.join(' · ')
}

/** Сводка шапки: живые/подтверждённые/архив и занятость бюджета инжекта. */
export function summarize(data) {
  if (!data) return null
  const counts = data.candidates.counts ?? {}
  const budget = data.inject.budget
  return {
    live: (counts.open ?? 0) + (counts.active ?? 0),
    confirmed: counts.confirmed ?? 0,
    archived: counts.archived ?? (data.archive.improvements.length || 0),
    injectBlocks: budget?.blocks ?? null,
    injectLimitBlocks: budget?.limitBlocks ?? null,
    injectWarn: budget?.warn === true,
    repeatableSignals: data.signals.signals.filter((signal) => signal.repeatable).length,
  }
}

/** Пусто: в store нет ни событий сигналов, ни кандидатов, ни правил инжекта, ни архива. */
export function isEmptyImprovements(data) {
  if (!data) return true
  const hasSignalData = data.signals.signals.some((signal) => signal.n > 0 || signal.value !== null)
  return !hasSignalData
    && data.signals.suggested.length === 0
    && data.signals.candidates.length === 0
    && data.signals.observations.length === 0
    && data.candidates.candidates.length === 0
    && data.inject.rules.length === 0
    && data.inject.injections.length === 0
    && data.archive.improvements.length === 0
    && data.archive.injectRules.length === 0
}

/** Количество элементов вкладки для подписи таба. */
export function tabCount(data, tabId) {
  if (!data) return 0
  switch (tabId) {
    case 'signals': return data.signals.signals.filter((signal) => signal.n > 0).length
    case 'candidates': return data.candidates.candidates.length
    case 'inject': return data.inject.rules.filter((rule) => rule.status === 'active').length
    case 'archive': return data.archive.improvements.length + data.archive.injectRules.length
    default: return 0
  }
}

/** Ошибка транспорта -> копия состояния S10: код, причина и подсказка. */
function describeError(cause) {
  const code = cause?.code ?? 'ERROR'
  const message = cause?.message ?? String(cause)
  if (code !== 'MALFORMED') return { code, message }
  return { code, message, hint: 'Ответ роута улучшений не совпал с контрактом: обновите панель и плагин.' }
}

const EMPTY_FILTER = Object.freeze({ status: '', path: '' })

/** Значения фильтров: пустая строка - «все», в запрос не уходит. */
function filterQuery(filter) {
  const query = {}
  if (filter.status) query.status = filter.status
  if (filter.path) query.path = filter.path
  return query
}

/**
 * Загрузка экрана: первый заход читает все четыре роута, смена фильтра
 * кандидатов перезапрашивает только /improvements/candidates, не сбрасывая
 * остальные разделы. Последний запрос выигрывает (seq защищает от гонок).
 */
function useImprovements(transport) {
  const api = useMemo(() => transport ?? createTransport(), [transport])
  const [state, setState] = useState({ status: 'loading' })
  const [filter, setFilterState] = useState(EMPTY_FILTER)
  const [attempt, setAttempt] = useState(0)
  const [filtering, setFiltering] = useState(false)
  const filterRef = useRef(EMPTY_FILTER)
  const seqRef = useRef(0)
  const lastFilterKey = useRef('|')

  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  const setFilter = useCallback((next) => {
    const safe = { status: next?.status ?? '', path: next?.path ?? '' }
    filterRef.current = safe
    setFilterState(safe)
  }, [])

  useEffect(() => {
    let alive = true
    const seq = ++seqRef.current
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    Promise.all([
      api.improvementSignals(),
      api.improvementCandidates(filterQuery(filterRef.current)),
      api.improvementInject(),
      api.improvementArchive(),
    ]).then(([signals, candidates, inject, archive]) => {
      if (!alive || seq !== seqRef.current) return
      const data = parseImprovementsSnapshot({ signals, candidates, inject, archive })
      setState(isEmptyImprovements(data) ? { status: 'empty', data } : { status: 'ready', data })
    }).catch((cause) => {
      if (!alive || seq !== seqRef.current) return
      setState((prev) => ({
        status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
        error: describeError(cause),
        lastData: prev.data ?? prev.lastData,
      }))
    })
    return () => { alive = false }
  }, [api, attempt])

  const filterKey = filter.status + '|' + filter.path
  useEffect(() => {
    if (lastFilterKey.current === filterKey) return
    lastFilterKey.current = filterKey
    const seq = ++seqRef.current
    setFiltering(true)
    api.improvementCandidates(filterQuery(filter))
      .then((value) => {
        if (seq !== seqRef.current) return
        const parsed = parseCandidatesResponse(value)
        setState((prev) => {
          const base = prev.data ?? prev.lastData
          if (!base) return prev
          return { status: isEmptyImprovements({ ...base, candidates: parsed }) ? 'empty' : 'ready', data: { ...base, candidates: parsed } }
        })
      })
      .catch((cause) => {
        if (seq !== seqRef.current) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeError(cause),
          lastData: prev.data ?? prev.lastData,
        }))
      })
      .finally(() => {
        if (seq === seqRef.current) setFiltering(false)
      })
  }, [api, filter, filterKey])

  return { state, filter, setFilter, reload, filtering }
}

/** Карточка кандидата: путь, окна, эффект, эпитафия - общая для трёх разделов. */
function CandidateCard({ candidate, onOpenInject }) {
  let refNode
  if (!candidate.pathRef) {
    refNode = <span className="imp-ref">путь не выбран</span>
  } else if (candidate.path === 'card') {
    refNode = <a className="imp-link" href={'#/card/' + candidate.pathRef}>{'карточка ' + candidate.pathRef}</a>
  } else if (candidate.path === 'inject') {
    refNode = (
      <button data-tip={'Открыть инжект ' + candidate.pathRef}
        type="button" className="imp-btn imp-btn-sm imp-btn-ghost" data-action="candidate-inject"
        onClick={() => onOpenInject?.(candidate.pathRef)}
      >
        {'инжект: ' + candidate.pathRef}
      </button>
    )
  } else {
    refNode = <span className="imp-ref">{'практика ' + candidate.pathRef}</span>
  }
  return (
    <article className="imp-card" data-candidate={candidate.id} aria-label={'Кандидат #' + candidate.id + ': ' + candidate.title}>
      <header className="imp-card-head">
        <span className="imp-card-id">#{candidate.id}</span>
        <h2 className="imp-card-title">{candidate.title}</h2>
        <span className="imp-badge" data-status={candidate.status}>{STATUS_LABELS[candidate.status] ?? candidate.status}</span>
      </header>
      <dl className="imp-meta">
        <div><dt>Сигнал</dt><dd>{candidate.signal}{candidate.metric && candidate.metric !== candidate.signal ? ' · метрика ' + candidate.metric : ''}</dd></div>
        <div><dt>Путь</dt><dd>{candidate.path ? (PATH_LABELS[candidate.path] ?? candidate.path) : 'без пути'} · {refNode}</dd></div>
        <div><dt>База</dt><dd>{formatDate(candidate.baselineFrom)} — {formatDate(candidate.baselineTo)}</dd></div>
        <div><dt>Окно эффекта</dt><dd>{candidate.windowFrom || candidate.windowTo ? formatDate(candidate.windowFrom) + ' — ' + formatDate(candidate.windowTo) : '—'}</dd></div>
        <div><dt>Включено</dt><dd>{formatDate(candidate.activatedAt)}</dd></div>
        <div><dt>Эффект</dt><dd>{formatEffect(candidate.effect)}</dd></div>
      </dl>
      {candidate.effect?.reason ? <p className="imp-note">Причина: {candidate.effect.reason}</p> : null}
      {candidate.epitaph ? <p className="imp-epitaph">Эпитафия: {candidate.epitaph}</p> : null}
    </article>
  )
}

/** Правило инжекта: id, статус, score, текст, условие, доказательство, причина. */
function InjectRuleCard({ rule, highlighted = false }) {
  return (
    <article
      className={'imp-card imp-rule' + (highlighted ? ' is-highlight' : '')}
      data-rule={rule.id} data-highlighted={highlighted ? 'true' : undefined}
      aria-label={'Правило инжекта ' + rule.id}
    >
      <header className="imp-card-head">
        <span className="imp-card-id">{rule.id}</span>
        <span className="imp-badge" data-status={rule.status}>{rule.status}</span>
        <span className="imp-score">score {formatNumber(rule.score)}</span>
      </header>
      <p className="imp-rule-text">{rule.text}</p>
      <dl className="imp-meta">
        <div><dt>Условие</dt><dd>{formatCondition(rule.condition)}</dd></div>
        <div><dt>Доказательство</dt><dd>{rule.evidence || '—'}</dd></div>
        <div><dt>Включено</dt><dd>{formatDate(rule.includedAt)}</dd></div>
        <div><dt>Замер эффекта</dt><dd>{formatDate(rule.effectAt)}</dd></div>
      </dl>
      {rule.reason ? <p className="imp-note">Причина: {rule.reason}</p> : null}
    </article>
  )
}

/** Вкладка «Сигналы»: числа окна, порог, тренд и переходы к кандидатам/инжекту. */
function SignalsSection({ data, onOpenCandidates, onOpenInject }) {
  const { signals, candidates, observations, suggested, window } = data.signals
  const openCandidate = new Map(candidates.map((candidate) => [candidate.signal, candidate]))
  const latestObservation = new Map(observations.map((observation) => [observation.signal, observation]))
  const injectionsBySignal = new Map()
  for (const injection of data.inject.injections) {
    if (!injectionsBySignal.has(injection.signal)) injectionsBySignal.set(injection.signal, [])
    injectionsBySignal.get(injection.signal).push(injection)
  }
  return (
    <>
      <p className="imp-window">
        Окно: {formatDate(window.since)} — {formatDate(window.until)}
        {window.previousSince ? ' · предыдущее с ' + formatDate(window.previousSince) : ''}
        {' · '}предложено кандидатов: {suggested.length}
        {' · '}открытых сигнал-кандидатов: {candidates.length}
      </p>
      {signals.length ? (
        <div className="imp-table-wrap">
          <table className="imp-table" aria-label="Сигналы улучшения">
            <thead>
              <tr>
                <th>Сигнал</th><th>Значение</th><th>n</th><th>Порог</th><th>Тренд</th><th>Наблюдение</th><th>Переход</th>
              </tr>
            </thead>
            <tbody>
              {signals.map((signal) => {
                const candidate = openCandidate.get(signal.id)
                const observation = latestObservation.get(signal.id)
                const injections = injectionsBySignal.get(signal.id) ?? []
                return (
                  <tr key={signal.id} data-signal={signal.id} className={signal.repeatable ? 'imp-row is-repeatable' : 'imp-row'}>
                    <td>
                      <span className="imp-title">{signal.title}</span>
                      <span className="imp-id">{signal.id}</span>
                      {signal.repeatable ? <span className="imp-badge" data-tone="accent">порог</span> : null}
                    </td>
                    <td className="imp-num">{formatSignalValue(signal)}</td>
                    <td className="imp-num">{signal.n}</td>
                    <td className="imp-num">{formatNumber(signal.threshold)}</td>
                    <td>{signal.trend ?? '—'}{signal.delta === null ? '' : ' (' + (signal.delta > 0 ? '+' : '') + formatNumber(signal.delta) + ')'}</td>
                    <td>{observation ? formatDate(observation.createdAt) + ' · ' + formatSignalValue(observation) : '—'}</td>
                    <td className="imp-actions">
                      <button data-tip={'Показать кандидатов сигнала ' + signal.id}
                        type="button" className="imp-btn imp-btn-sm" data-action="signal-candidates"
                        onClick={() => onOpenCandidates(signal.id)}
                      >
                        Кандидаты{candidate ? ' · #' + candidate.id : ''}
                      </button>
                      {injections.map((injection) => (
                        <button data-tip={'Открыть инжект ' + (injection.pathRef ?? '#' + injection.id)}
                          key={injection.id} type="button" className="imp-btn imp-btn-sm imp-btn-ghost" data-action="signal-inject"
                          onClick={() => onOpenInject(injection.pathRef)}
                        >
                          Инжект: {injection.pathRef ?? '—'} · #{injection.id}
                        </button>
                      ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="imp-empty" role="status">Сервис не вернул ни одного сигнала.</p>}
    </>
  )
}

/** Вкладка «Кандидаты»: фильтр по статусу/пути и переход из сигнала. */
function CandidatesSection({ data, filter, signalFilter, onFilter, onClearSignal, onOpenInject, onReload }) {
  const counts = data.candidates.counts ?? {}
  const visible = signalFilter
    ? data.candidates.candidates.filter((candidate) => candidate.signal === signalFilter)
    : data.candidates.candidates
  return (
    <>
      <div className="imp-filters" role="group" aria-label="Фильтры кандидатов">
        <label className="imp-field">
          Статус
          <select data-tip="Фильтр кандидатов по статусу" aria-label="Фильтр по статусу" value={filter.status} onChange={(event) => onFilter({ ...filter, status: event.target.value })}>
            <option value="">все</option>
            {data.candidates.statuses.map((status) => (
              <option key={status} value={status}>{STATUS_LABELS[status] ?? status} ({counts[status] ?? 0})</option>
            ))}
          </select>
        </label>
        <label className="imp-field">
          Путь
          <select data-tip="Фильтр кандидатов по пути" aria-label="Фильтр по пути" value={filter.path} onChange={(event) => onFilter({ ...filter, path: event.target.value })}>
            <option value="">все</option>
            {data.candidates.paths.map((pathValue) => (
              <option key={pathValue} value={pathValue}>{PATH_LABELS[pathValue] ?? pathValue}</option>
            ))}
          </select>
        </label>
        {signalFilter ? (
          <span className="imp-chip" data-filter-signal={signalFilter}>
            {'сигнал: ' + signalFilter}
            <button data-tip={'Снять фильтр сигнала ' + signalFilter} type="button" className="imp-chip-x" aria-label={'Снять фильтр сигнала ' + signalFilter} onClick={onClearSignal}>×</button>
          </span>
        ) : null}
        <button data-tip="Перезапросить список кандидатов" type="button" className="imp-btn imp-btn-sm imp-btn-ghost" onClick={onReload}>Обновить</button>
      </div>
      {visible.length
        ? <div className="imp-list">{visible.map((candidate) => <CandidateCard key={candidate.id} candidate={candidate} onOpenInject={onOpenInject} />)}</div>
        : <p className="imp-empty" role="status">Кандидатов нет под выбранным фильтром.</p>}
    </>
  )
}

/** Вкладка «Активный инжект»: бюджет, правила и эффект кандидатов пути inject. */
function InjectSection({ data, highlightRule }) {
  const { budget, rules, injections } = data.inject
  const activeRules = rules.filter((rule) => rule.status === 'active')
  const pausedRules = rules.filter((rule) => rule.status === 'paused')
  return (
    <>
      <section className="imp-section" aria-label="Бюджет инжекта">
        <h2 className="imp-section-title">Бюджет инжекта</h2>
        {budget ? (
          <>
            <p className="imp-budget-line">
              {formatNumber(budget.usedKb)} / {formatNumber(budget.limitKb)} КБ
              {' · '}{budget.blocks ?? 0} / {budget.limitBlocks ?? 0} блоков
              {' · '}{formatNumber(budget.pct)}%
              {' · '}активно {budget.activeCount}
              {' · '}исключено {budget.excludedCount}
              {' · '}paused {budget.pausedCount}
              {' · '}архив {budget.archivedCount}
            </p>
            {budget.warn ? <p className="imp-warn" role="status">Внимание: использование бюджета инжекта выше 80%.</p> : null}
            {budget.excluded.length ? (
              <p className="imp-note">
                Исключены бюджетом: {budget.excluded.map((item) => item.id + ' (score ' + formatNumber(item.score) + (item.reason ? ', ' + item.reason : '') + ')').join('; ')}
              </p>
            ) : null}
          </>
        ) : <p className="imp-empty" role="status">Бюджет инжекта недоступен.</p>}
      </section>
      <section className="imp-section" aria-label="Активные правила инжекта">
        <h2 className="imp-section-title">Активные правила ({activeRules.length})</h2>
        {activeRules.length
          ? <div className="imp-list">{activeRules.map((rule) => <InjectRuleCard key={rule.id} rule={rule} highlighted={highlightRule === rule.id} />)}</div>
          : null}
        {pausedRules.length ? (
          <>
            <h3 className="imp-sub-title">Вытесненные ({pausedRules.length})</h3>
            <div className="imp-list">{pausedRules.map((rule) => <InjectRuleCard key={rule.id} rule={rule} highlighted={highlightRule === rule.id} />)}</div>
          </>
        ) : null}
        {!activeRules.length && !pausedRules.length ? <p className="imp-empty" role="status">Правил инжекта нет.</p> : null}
      </section>
      <section className="imp-section" aria-label="Эффект инжекта">
        <h2 className="imp-section-title">Улучшения на пути «инжект» ({injections.length})</h2>
        {injections.length
          ? <div className="imp-list">{injections.map((candidate) => <CandidateCard key={candidate.id} candidate={candidate} />)}</div>
          : <p className="imp-empty" role="status">Улучшений на пути «инжект» нет.</p>}
      </section>
    </>
  )
}

/** Вкладка «Архив»: архивные кандидаты с эпитафией и архивные правила инжекта. */
function ArchiveSection({ data }) {
  const { improvements, injectRules } = data.archive
  return (
    <>
      <section className="imp-section" aria-label="Архив улучшений">
        <h2 className="imp-section-title">Архивные улучшения ({improvements.length})</h2>
        {improvements.length
          ? <div className="imp-list">{improvements.map((candidate) => <CandidateCard key={candidate.id} candidate={candidate} />)}</div>
          : <p className="imp-empty" role="status">Архив улучшений пуст: мёртвое не архивировалось.</p>}
      </section>
      <section className="imp-section" aria-label="Архив правил инжекта">
        <h2 className="imp-section-title">Архивные правила инжекта ({injectRules.length})</h2>
        {injectRules.length
          ? <div className="imp-list">{injectRules.map((rule) => <InjectRuleCard key={rule.id} rule={rule} />)}</div>
          : <p className="imp-empty" role="status">Архивных правил инжекта нет.</p>}
      </section>
    </>
  )
}

/** Экран «Улучшения»: четыре вкладки над реальными данными store. */
export function ImprovementsScreen({ transport: provided }) {
  const { state, filter, setFilter, reload, filtering } = useImprovements(provided)
  const [tab, setTab] = useState('signals')
  const [signalFilter, setSignalFilter] = useState(null)
  const [highlightRule, setHighlightRule] = useState(null)
  const data = state.data ?? state.lastData ?? null
  const summary = summarize(data)
  const openCandidates = useCallback((signalId) => {
    setSignalFilter(signalId)
    setTab('candidates')
  }, [])
  const openInject = useCallback((ruleId) => {
    if (ruleId) setHighlightRule(ruleId)
    setTab('inject')
  }, [])
  return (
    <section className="surface-panel orch-improvements" aria-label="Улучшения">
      <style>{STATES_CSS}</style>
      <style>{IMPROVEMENTS_CSS}</style>
      <div className="imp-page">
        <header className="imp-head">
          <div>
            <span className="eyebrow">Петля улучшения · §15.6</span>
            <h1>Улучшения</h1>
            <p className="imp-sub">Сигналы с числами, кандидаты и их путь, активный инжект с эффектом, архив.</p>
          </div>
          {summary ? (
            <div className="imp-summary" aria-label="Сводка улучшений">
              <span className="imp-chip" data-summary="live">в работе {summary.live}</span>
              <span className="imp-chip" data-summary="confirmed">подтверждено {summary.confirmed}</span>
              <span className="imp-chip" data-summary="signals">сигналов у порога {summary.repeatableSignals}</span>
              <span className="imp-chip" data-summary="inject">
                инжект {summary.injectBlocks ?? '—'} / {summary.injectLimitBlocks ?? '—'} блоков
              </span>
              <span className="imp-chip" data-summary="archive">в архиве {summary.archived}</span>
            </div>
          ) : null}
        </header>
        <nav className="imp-tabs" role="tablist" aria-label="Разделы улучшений">
          {IMPROVEMENT_TABS.map((item) => (
            <button data-tip={'Раздел: ' + item.label}
              key={item.id} type="button" role="tab" data-tab={item.id}
              id={'imp-tab-' + item.id} aria-selected={tab === item.id} aria-controls={'imp-panel-' + item.id}
              className={tab === item.id ? 'imp-tab is-active' : 'imp-tab'}
              onClick={() => setTab(item.id)}
            >
              {item.label}
              {data ? <span className="imp-tab-count">{tabCount(data, item.id)}</span> : null}
            </button>
          ))}
        </nav>
        <div
          className="orch-states imp-state" id={'imp-panel-' + tab} role="tabpanel"
          aria-labelledby={'imp-tab-' + tab}
        >
          <StateView
            state={state} skeleton="list" onRetry={reload}
            empty={{
              title: 'Данных петли улучшения пока нет',
              text: 'Сигналы появятся, когда в журнале store накопятся события окна; кандидаты и инжект - после первого сработавшего сигнала.',
            }}
          >
            {(loaded) => (
              <div className="imp-body">
                {filtering ? <p className="imp-note" role="status">Обновляем список кандидатов…</p> : null}
                {tab === 'signals' ? <SignalsSection data={loaded} onOpenCandidates={openCandidates} onOpenInject={openInject} /> : null}
                {tab === 'candidates' ? (
                  <CandidatesSection
                    data={loaded} filter={filter} signalFilter={signalFilter}
                    onFilter={setFilter} onClearSignal={() => setSignalFilter(null)}
                    onOpenInject={openInject} onReload={reload}
                  />
                ) : null}
                {tab === 'inject' ? <InjectSection data={loaded} highlightRule={highlightRule} /> : null}
                {tab === 'archive' ? <ArchiveSection data={loaded} /> : null}
              </div>
            )}
          </StateView>
        </div>
      </div>
    </section>
  )
}

export const path = '/improvements'
export const label = 'Улучшения'
export const Component = ImprovementsScreen
export default { path, label, Component }
