/**
 * S4 · Метрики: KPI-ряд, живой отчёт, графики, таблица итераций, калибровка и
 * эксперименты.
 *
 * Порт страницы 04-metrics макета provisions/orchestrator-panel-app. Данные -
 * реальный транспорт панели (../transport.js): GET /metrics отдаёт агрегаты
 * metric_show, строки итераций store, калибровку по замерам и start_lag;
 * GET /experiments - эксперименты петли и историю решений. Блок без данных
 * говорит это прямо, «не подключено» остаётся только для инструмента без роута.
 *
 * CSS живёт строкой в ../styles/metrics-css.js: сборка клиента - esbuild без
 * CSS-загрузчика, поэтому отдельный .css не попал бы в бандл (так же устроены
 * BOARD_CSS доски и STATES_CSS состояний).
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { readFeedCache, writeFeedCache } from '../feed-cache.js'
import METRICS_CSS from '../styles/metrics-css.js'
import { createTransport, isNotConnected, ToolError } from '../transport.js'
import { parseOverview, STATUS_LABELS } from './experiments.jsx'
import { StateView, STATES_CSS } from './states.jsx'

/** Периоды сегмента: дни окна, которое запрашивается у metric_show. */
export const PERIOD_DAYS = Object.freeze([7, 30, 90])

const DAY_MS = 86_400_000

/** Подпись блока, данных для которого у /metrics нет. */
const NOT_CONNECTED = 'не подключено'

/** Уровни сложности C1-C5: столбцы калибровки и ошибки по C. */
const COMPLEXITIES = Object.freeze([1, 2, 3, 4, 5])

/**
 * Шесть KPI макета из ответа: строки итераций (t_code/t_review/throughput), пары
 * оценка→факт (ошибка), калибровка (k) и start_lag (flow efficiency). Нет данных -
 * прочерк и честная причина, а не выдуманный ноль.
 */
export function kpiCards(data) {
  const pairs = data.calibration.pairs
  const medCode = median(data.iterations.map((row) => finiteOrNull(row.tCode)))
  const medReview = median(data.iterations.map((row) => finiteOrNull(row.tReview)))
  const errors = pairs.map((pair) => finiteOrNull(pair.errorPct)).filter((value) => value !== null).map(Math.abs)
  const errorMedian = median(errors)
  const k = data.calibration.global
  const lags = data.startLag.map((sample) => finiteOrNull(sample.startLagMin)).filter((value) => value !== null)
  const works = data.startLag.map((sample) => finiteOrNull(sample.workMin)).filter((value) => value !== null)
  const workSum = works.reduce((sum, value) => sum + value, 0)
  const lagSum = lags.reduce((sum, value) => sum + value, 0)
  const days = windowDays(data.window)
  const throughput = days > 0 && data.iterations.length ? data.iterations.length / days : null
  const missing = (what) => NOT_CONNECTED + ': ' + what
  const noIterations = (what) => (data.hasIterations ? 'нет данных: ' : NOT_CONNECTED + ': ') + what
  return [
    { label: 't_code, медиана', unit: 'мин', value: formatNumber(medCode), foot: medCode === null ? noIterations('нет длительностей этапов') : 'n=' + data.iterations.length },
    { label: 't_review, медиана', unit: 'мин', value: formatNumber(medReview), foot: medReview === null ? noIterations('нет длительностей этапов') : 'n=' + data.iterations.length },
    { label: 'Ошибка прогноза', unit: errorMedian === null ? undefined : '%', value: formatNumber(errorMedian), foot: errorMedian === null ? missing('нет оценок и факта') : 'n=' + pairs.length },
    { label: 'k, калибровка', value: formatNumber(k), foot: k === null ? missing('нет калибровки в /metrics') : 'глобальный k' },
    {
      label: 'Flow efficiency', unit: workSum + lagSum > 0 ? '%' : undefined,
      value: formatNumber(workSum + lagSum > 0 ? Math.round((workSum / (workSum + lagSum)) * 100) : null),
      foot: workSum + lagSum > 0 ? 'работа / работа + старт' : missing('нет разбивки работы и ожидания'),
    },
    { label: 'Throughput', unit: '/день', value: formatNumber(throughput), foot: throughput === null ? noIterations('нет завершённых итераций') : 'итераций за окно' },
  ]
}

/** Окно периода: последние days дней до now (границы - ISO-8601, как у metric_show). */
export function periodWindow(days, now = Date.now()) {
  return {
    from: new Date(now - days * DAY_MS).toISOString(),
    to: new Date(now).toISOString(),
  }
}

/** Пары «ключ - число» распределения: нули и мусор не рисуются, порядок ответа сохраняется. */
export function distributionEntries(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return []
  return Object.entries(value)
    .filter(([key, count]) => key !== '' && typeof count === 'number' && Number.isFinite(count) && count > 0)
}

/** Сумма распределения: сколько записей попало в окно. */
export function distributionTotal(entries) {
  return entries.reduce((sum, [, count]) => sum + count, 0)
}

/** Неотрицательное число ответа или null: отсутствие не превращается в ноль. */
function numberOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

/** Непустая строка ответа или null. */
function textOrNull(value) {
  return typeof value === 'string' && value !== '' ? value : null
}

/** Конечное число любого знака или null: ошибка прогноза бывает отрицательной. */
function finiteOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Длительность итерации: t_code + t_review; ни одного числа - null, а не ноль. */
function durationOf(row) {
  const code = finiteOrNull(row.tCode)
  const review = finiteOrNull(row.tReview)
  return code === null && review === null ? null : (code ?? 0) + (review ?? 0)
}

/** Массив объектов ответа: отсутствие - пустой список, не массив - битый конверт. */
function objectRows(value, name) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new ToolError('MALFORMED', name + ' - не массив')
  return value.filter((row) => row !== null && typeof row === 'object' && !Array.isArray(row))
}

/** Медиана чисел: пустая выборка - null (а не 0). */
export function median(values) {
  const sorted = values.filter((value) => typeof value === 'number' && Number.isFinite(value)).sort((a, b) => a - b)
  if (!sorted.length) return null
  const mid = Math.floor(sorted.length / 2)
  const value = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return Math.round(value * 10) / 10
}

/** Длина окна в днях: границы не ISO - 0 (доля не считается). */
function windowDays({ from, to }) {
  const start = Date.parse(from ?? '')
  const end = Date.parse(to ?? '')
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? (end - start) / DAY_MS : 0
}

/**
 * Ответ /metrics -> данные экрана. Битый конверт - ToolError MALFORMED, а не пустой
 * экран: пустой экран значит «за окно ничего нет», а не «ответ не разобрали».
 */
export function parseMetrics(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ToolError('MALFORMED', 'Ответ метрик - не объект')
  }
  const metrics = value.metrics
  if (metrics === null || typeof metrics !== 'object' || Array.isArray(metrics)) {
    throw new ToolError('MALFORMED', 'В ответе метрик нет объекта metrics')
  }
  const derived = value.derived && typeof value.derived === 'object' && !Array.isArray(value.derived)
    ? parseDerivedMetrics(value.derived.metrics)
    : []
  const window = value.window
  const measurements = metrics.measurements
  const calibration = value.calibration
  return {
    window: { from: textOrNull(window?.from), to: textOrNull(window?.to) },
    cardsByColumn: distributionEntries(metrics.cards?.byColumn),
    cardsByStatus: distributionEntries(metrics.cards?.byStatus),
    eventsByKind: distributionEntries(metrics.events?.byKind),
    measurements: {
      count: numberOrNull(measurements?.count),
      totalMin: numberOrNull(measurements?.totalMin),
    },
    hasIterations: value.iterations !== undefined && value.iterations !== null,
    iterations: objectRows(value.iterations, 'iterations'),
    calibration: {
      global: numberOrNull(calibration?.global),
      n: numberOrNull(calibration?.n) ?? 0,
      withC: numberOrNull(calibration?.withC),
      excludedUnknownWork: numberOrNull(calibration?.excludedUnknownWork),
      unknownShare: finiteOrNull(calibration?.unknownShare),
      namedWork: numberOrNull(calibration?.namedWork),
      legacyClean: numberOrNull(calibration?.legacyClean),
      period: textOrNull(calibration?.period),
      pairs: objectRows(calibration?.pairs, 'calibration.pairs'),
      groups: objectRows(calibration?.groups, 'calibration.groups'),
      quality: calibration?.quality && typeof calibration.quality === 'object' && !Array.isArray(calibration.quality)
        ? {
          n: numberOrNull(calibration.quality.n) ?? 0,
          totalPairs: numberOrNull(calibration.quality.totalPairs),
          period: textOrNull(calibration.quality.period),
          medApe: numberOrNull(calibration.quality.medApe),
          shareWithin30: numberOrNull(calibration.quality.shareWithin30),
          biasMedian: finiteOrNull(calibration.quality.biasMedian),
          coverage80: numberOrNull(calibration.quality.coverage80),
          coverageP80: numberOrNull(calibration.quality.coverageP80),
        }
        : null,
      active: objectRows(calibration?.active, 'calibration.active'),
    },
    startLag: objectRows(value.startLag, 'startLag'),
    derived,
  }
}

/** Производные метрики §14.2 из /metrics.derived: контракт статуса и честной причины. */
export function parseDerivedMetrics(metrics) {
  if (metrics === null || typeof metrics !== 'object' || Array.isArray(metrics)) return []
  return Object.entries(metrics)
    .filter(([, metric]) => metric !== null && typeof metric === 'object' && !Array.isArray(metric))
    .map(([key, metric]) => ({
      id: textOrNull(metric.id) ?? key,
      title: textOrNull(metric.title) ?? key,
      status: ['ok', 'no-data', 'not-applicable'].includes(metric.status) ? metric.status : 'no-data',
      value: finiteOrNull(metric.value),
      unit: textOrNull(metric.unit) ?? '',
      n: numberOrNull(metric.n) ?? 0,
      reason: textOrNull(metric.reason),
      detail: metric.detail && typeof metric.detail === 'object' && !Array.isArray(metric.detail) ? metric.detail : {},
    }))
}

/** Строка значения производной метрики: составные метрики показывают свои части. */
export function formatDerivedValue(metric) {
  if (metric.status !== 'ok') return '—'
  const detail = metric.detail ?? {}
  const num = (value) => formatNumber(finiteOrNull(value))
  if (metric.id === 'leadTime') {
    return 'p50 ' + num(detail.p50) + ' · p85 ' + num(detail.p85) + ' · p95 ' + num(detail.p95) + ' мин'
  }
  if (metric.id === 'cycleTimeStability') {
    return 'CV ' + num(metric.value) + ' · IQR ' + num(detail.iqrMin) + ' мин'
  }
  if (metric.id === 'queueTimePerStage' && detail.byColumn) {
    return ['review', 'testing', 'pre_release']
      .map((column) => column + ' ' + num(detail.byColumn[column]?.totalMin))
      .join(' · ') + ' мин'
  }
  if (metric.id === 'reviewDepth') {
    const lat = finiteOrNull(detail.timeToFirstVerdictMin)
    return num(metric.value) + ' на 100 строк' + (lat === null ? '' : ' · до вердикта ' + num(lat) + ' мин')
  }
  if (metric.id === 'wipAging') {
    return 'макс ' + num(metric.value) + ' мин · ' + num(metric.n) + ' карт.'
  }
  return num(metric.value) + (metric.unit ? ' ' + metric.unit : '')
}

/** Пустой снимок до ответа транспорта: та же форма разобранного ответа, без выдуманных чисел. */
const EMPTY_DATA = Object.freeze(parseMetrics({ metrics: {} }))

/** Пустое окно: ни карточек, ни событий, ни замеров, ни строк итераций - блок говорит это прямо. */
export function isEmptyMetrics(data) {
  const distributions = data.cardsByColumn.length + data.cardsByStatus.length + data.eventsByKind.length
  const measured = (data.measurements.count ?? 0) + (data.measurements.totalMin ?? 0)
  return distributions === 0 && measured === 0
    && data.iterations.length === 0 && data.calibration.pairs.length === 0
}

/** Один снимок метрик: общий вход экрана и прогрева кеша при открытии панели. */
export async function loadMetricsFeed(transport, days = PERIOD_DAYS[0]) {
  const data = parseMetrics(await transport.metrics(periodWindow(days)))
  return { days, data, empty: isEmptyMetrics(data) }
}

/** Средний замер: минуты / замеры; без замеров - null, а не 0. */
export function averageMeasurement({ count, totalMin }) {
  if (!count || totalMin === null) return null
  return Math.round((totalMin / count) * 10) / 10
}

/** Число для KPI: null - прочерк, дробное - один знак. */
export function formatNumber(value) {
  if (value === null || value === undefined) return '—'
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)
}

function isoMinute(iso) {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return String(iso)
  return new Date(time).toISOString().slice(0, 16).replace('T', ' ')
}

/** Окно в UTC без локали: формат не зависит от машины и часового пояса. */
export function formatWindow({ from, to }) {
  if (!from || !to) return 'окно не указано'
  return isoMinute(from) + ' – ' + isoMinute(to) + ' UTC'
}

/** Ошибка транспорта -> копия состояния S10: причина и подсказка по коду. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return { message, hint: 'У инструмента metrics нет роута панели: проверьте, что плагин оркестратора загружен.' }
  }
  if (cause?.code === 'MALFORMED') {
    return { message, hint: 'Ответ metric_show не совпал с контрактом: обновите панель и плагин.' }
  }
  return { message }
}

/**
 * Метрики из транспорта: loading -> ready, сбой -> error | offline.
 * Последний снимок остаётся в lastData: S10 покажет его под полосой ошибки.
 */
function useMetrics(transport, days) {
  // Кеш прогрева: вкладка Метрики открывается с данными, а не со скелетоном.
  const cached = readFeedCache(transport, 'metrics')
  const cachedData = cached?.days === days ? cached.data : undefined
  const [state, setState] = useState(() => (cachedData
    ? { status: isEmptyMetrics(cachedData) ? 'empty' : 'ready', data: cachedData }
    : { status: 'loading' }))
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    // SWR: прошлый снимок остаётся на экране, пока идёт повтор.
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    loadMetricsFeed(transport, days)
      .then(({ data, empty }) => {
        if (!alive) return
        writeFeedCache(transport, 'metrics', { days, data })
        setState(empty ? { status: 'empty', data } : { status: 'ready', data })
      })
      .catch((cause) => {
        if (!alive) return
        setState((prev) => ({
          status: cause?.code === 'OFFLINE' ? 'offline' : 'error',
          error: describeError(cause),
          lastData: prev.data ?? prev.lastData,
        }))
      })
    return () => { alive = false }
  }, [transport, days, attempt])

  return [state, reload]
}

/**
 * Эксперименты из GET /experiments: у транспорта без метода инструмент не подключён,
 * отказ NOT_CONNECTED - то же состояние, прочий сбой - ошибка с причиной.
 */
function useExperiments(transport) {
  const [state, setState] = useState({ status: 'loading' })

  useEffect(() => {
    if (typeof transport.experimentList !== 'function') {
      setState({ status: 'not-connected' })
      return undefined
    }
    let alive = true
    transport.experimentList()
      .then((value) => { if (alive) setState({ status: 'ready', data: parseOverview(value) }) })
      .catch((cause) => {
        if (!alive) return
        setState(isNotConnected(cause) ? { status: 'not-connected' } : { status: 'error', error: describeError(cause) })
      })
    return () => { alive = false }
  }, [transport])

  return state
}

/** Шапка блока: заголовок и подпись - разметка .metric-head макета. */
function MetricHead({ title, sub }) {
  return (
    <div className="metric-head">
      <h3>{title}</h3>
      {sub ? <span className="metric-sub">{sub}</span> : null}
    </div>
  )
}

/** Блок без данных: пустой журнал и отсутствие роута называются по-разному. */
function NotConnected({ what, empty = false }) {
  return <p className="feed-hint" role="status">{(empty ? 'нет данных' : NOT_CONNECTED) + ': ' + what}</p>
}

/** KPI-карточка: значение и низ - как .kpi макета. */
function Kpi({ label, value, unit, foot }) {
  return (
    <article className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value} {unit ? <span className="unit">{unit}</span> : null}</span>
      <span className="kpi-foot">{foot}</span>
    </article>
  )
}

/** Таблица распределения из ответа metric_show: ключ -> число. */
function DistributionTable({ title, entries }) {
  return (
    <div className="table-scroll live-table-scroll">
      <table className="iter-table live-table" aria-label={title}>
        <thead>
          <tr>
            <th scope="col">{title}</th>
            <th scope="col" className="ta-r">шт</th>
          </tr>
        </thead>
        <tbody>
          {entries.length
            ? entries.map(([key, count]) => (
              <tr key={key}>
                <td className="model">{key}</td>
                <td className="ta-r">{count}</td>
              </tr>
            ))
            : <tr className="is-empty"><td colSpan={2}>нет данных</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

/** Тело живого отчёта: ровно те агрегаты, которые вернул metric_show. */
function LiveBody({ data }) {
  return (
    <>
      <div className="kpi-grid live-kpi" role="group" aria-label="Агрегаты окна">
        <Kpi label="замеров" value={formatNumber(data.measurements.count)} foot="measurements.count" />
        <Kpi label="минут замеров" value={formatNumber(data.measurements.totalMin)} unit="мин" foot="measurements.totalMin" />
        <Kpi label="средний замер" value={formatNumber(averageMeasurement(data.measurements))} unit="мин" foot="totalMin / count" />
        <Kpi label="карточек" value={distributionTotal(data.cardsByColumn)} foot="cards.byColumn" />
        <Kpi label="событий" value={distributionTotal(data.eventsByKind)} foot="events.byKind" />
      </div>
      <p className="live-note">Окно: {formatWindow(data.window)}</p>
      <div className="live-tables">
        <DistributionTable title="Карточки по колонкам" entries={data.cardsByColumn} />
        <DistributionTable title="Карточки по статусам" entries={data.cardsByStatus} />
        <DistributionTable title="События по видам" entries={data.eventsByKind} />
      </div>
      <p className="live-note">
        Строки итераций, калибровка и start_lag приходят тем же ответом /metrics; эксперименты - GET /experiments.
      </p>
    </>
  )
}

/** Производные метрики §14.2: таблица значение/n/статус или причина нет данных. */
function DerivedMetrics({ metrics }) {
  if (!metrics.length) return <NotConnected empty what="§14.2 метрики не пришли в ответе /metrics" />
  return (
    <div className="table-scroll live-table-scroll">
      <table className="iter-table live-table derived-table" aria-label="Производные метрики §14.2">
        <thead>
          <tr>
            <th scope="col">метрика</th>
            <th scope="col">значение</th>
            <th scope="col" className="ta-r">n</th>
            <th scope="col">статус</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => (
            <tr key={metric.id}>
              <td className="model">{metric.title}</td>
              <td>{formatDerivedValue(metric)}</td>
              <td className="ta-r">{formatNumber(metric.n)}</td>
              <td>{metric.status === 'ok' ? 'ok' : (metric.reason ?? metric.status)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Живой отчёт metric_show: агрегаты окна с состояниями S10. */
function LiveReport({ state, onReload }) {
  return (
    <section className="metric-card live-metrics" aria-label="Живой отчёт metrics-report">
      <div className="metric-head">
        <h3>Живой отчёт metrics-report</h3>
        <span className="metric-sub">GET /metrics · агрегаты metric_show</span>
        <button data-tip="Обновить живой отчёт"
          className="btn btn-secondary btn-sm"
          type="button"
          onClick={onReload}
          disabled={state.status === 'loading'}
        >
          <i className="i i-refresh" aria-hidden="true" />Обновить
        </button>
      </div>
      <div className="orch-states metrics-state">
        <StateView
          state={state}
          skeleton="table"
          onRetry={onReload}
          empty={{
            title: 'Данных за окно нет',
            text: 'metric_show вернул пустые агрегаты: карточек, событий и замеров за период нет.',
          }}
        >
          {(data) => <LiveBody data={data} />}
        </StateView>
      </div>
    </section>
  )
}

/** Мини-график значений: SVG-линия, ось Y нормируется на максимум выборки. */
function Spark({ values, label }) {
  const max = Math.max(...values, 1)
  const series = values.length === 1 ? [values[0], values[0]] : values
  const points = series.map((value, index) => {
    const x = (index / (series.length - 1)) * 100
    const y = 40 - (value / max) * 38
    return Math.round(x * 10) / 10 + ',' + Math.round(y * 10) / 10
  }).join(' ')
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={label} style={{ width: '100%', height: 72 }}>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** Цикл-тайм итераций (t_code + t_review): линия по строкам журнала store. */
function CycleTimeBody({ rows }) {
  const values = rows.map(durationOf).filter((value) => value !== null)
  if (!values.length) return <NotConnected empty what="нет строк итераций для графика" />
  return (
    <>
      <Spark values={values} label={'Цикл-тайм итераций, мин: ' + values.join(', ')} />
      <p className="live-note">медиана {formatNumber(median(values))} мин · последняя {formatNumber(values.at(-1))} мин</p>
    </>
  )
}

/** Ошибка прогноза по C: медиана |ошибки| пар оценка→факт каждой сложности. */
function ErrorBody({ pairs }) {
  const items = COMPLEXITIES.map((complexity) => {
    const errors = pairs.filter((pair) => finiteOrNull(pair.complexity) === complexity)
      .map((pair) => Math.abs(finiteOrNull(pair.errorPct) ?? NaN)).filter((value) => Number.isFinite(value))
    return { complexity, n: errors.length, value: median(errors) }
  }).filter((item) => item.n > 0)
  if (!items.length) return <NotConnected empty what="нет пар оценка→факт по C" />
  return <p className="live-note">{items.map((item) => 'C' + item.complexity + ' ' + formatNumber(item.value) + '% (n=' + item.n + ')').join(' · ')}</p>
}

/** Последние 20 итераций: строка журнала store и пара оценка→факт той же карточки, если есть. */
function IterationTable({ rows, pairs }) {
  const pairByCard = new Map(pairs.map((pair) => [pair.card, pair]))
  const last = rows.slice(-20).reverse()
  if (!last.length) return <NotConnected empty what="журнал итераций store пуст: строк нет" />
  return (
    <div className="table-scroll live-table-scroll">
      <table className="iter-table live-table" aria-label="Последние 20 итераций">
        <thead>
          <tr>
            <th scope="col">id</th><th scope="col">C</th><th scope="col" className="ta-r">оценка</th>
            <th scope="col" className="ta-r">факт</th><th scope="col" className="ta-r">Δ%</th><th scope="col" className="ta-r">объём</th><th scope="col">модель</th>
          </tr>
        </thead>
        <tbody>
          {last.map((row) => {
            const pair = pairByCard.get(row.card)
            const errorPct = finiteOrNull(pair?.errorPct)
            return (
              <tr key={row.card + ':' + (row.iteration ?? row.date)}>
                <td className="model">{row.card}</td>
                <td>{finiteOrNull(pair?.complexity) === null ? '—' : 'C' + pair.complexity}</td>
                <td className="ta-r">{formatNumber(finiteOrNull(pair?.estimate))}</td>
                <td className="ta-r">{formatNumber(finiteOrNull(pair?.fact))}</td>
                <td className="ta-r">{errorPct === null ? '—' : (errorPct > 0 ? '+' : '') + formatNumber(errorPct) + '%'}</td>
                <td className="ta-r">{formatNumber(finiteOrNull(row.files))}/{formatNumber(finiteOrNull(row.lines))}</td>
                <td className="model">{row.model ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** start_lag и работа: медианы рядов по карточкам. */
function StartLagBody({ samples }) {
  const lags = samples.map((sample) => finiteOrNull(sample.startLagMin)).filter((value) => value !== null)
  const works = samples.map((sample) => finiteOrNull(sample.workMin)).filter((value) => value !== null)
  if (!samples.length) return <NotConnected empty what="нет карточек с входом в работу и замером" />
  return <p className="live-note">start_lag {formatNumber(median(lags))} · работа {formatNumber(median(works))} · n={samples.length}</p>
}

/** k по модели × C: группа, n, k, P80; качество бэктеста и активные прогнозы. */
function CalibrationBody({ calibration }) {
  const groups = calibration.groups.slice(0, 6)
  const quality = calibration.quality
  const active = calibration.active ?? []
  return (
    <>
      {groups.length ? groups.map((group) => (
        <p className="live-note" key={group.key ?? group.model + group.complexity}>
          {group.model ?? 'модель не указана'} · {finiteOrNull(group.complexity) === null ? 'C?' : 'C' + group.complexity} · n={formatNumber(finiteOrNull(group.n))} · k={formatNumber(finiteOrNull(group.k))} · P80={formatNumber(finiteOrNull(group.q80))} · доверие: {textOrNull(group.trust) ?? '—'}
        </p>
      )) : <NotConnected empty what={calibration.n > 0 ? 'нет групп с C' : 'нет пар оценка→факт'} />}
      <p className="live-note">глобальный k {formatNumber(calibration.global)} · пар {calibration.n}{calibration.period ? ' · ' + calibration.period : ''}</p>
      {calibration.excludedUnknownWork != null || calibration.unknownShare != null ? (
        <p className="live-note">
          работа не разделена (other): {formatNumber(calibration.unknownShare)}% ({formatNumber(calibration.excludedUnknownWork)} из {formatNumber(calibration.withC)} пар с C) · именованных работ {formatNumber(calibration.namedWork)} · legacy clean {formatNumber(calibration.legacyClean)}
        </p>
      ) : null}
      {quality && quality.n > 0 ? (
        <p className="live-note">
          бэктест n={quality.n}: MedAPE {formatNumber(quality.medApe)}% · ±30% {formatNumber(quality.shareWithin30)}% · bias {formatNumber(quality.biasMedian)}% · [P10;P90] {formatNumber(quality.coverage80)}% · P80 {formatNumber(quality.coverageP80)}%
        </p>
      ) : <p className="live-note">бэктест: нет данных (нужно ≥11 пар)</p>}
      {active.map((card) => (
        <p className="live-note" key={'active-' + card.card}>
          {card.card} C{formatNumber(card.complexity)}: P50 {formatNumber(finiteOrNull(card.p50))} · P80 {formatNumber(finiteOrNull(card.p80))} · [{formatNumber(finiteOrNull(card.p10))};{formatNumber(finiteOrNull(card.p90))}] · {textOrNull(card.trust) ?? 'нет данных'} (n={formatNumber(finiteOrNull(card.n))})
        </p>
      ))}
    </>
  )
}

/** Эксперименты петли: идущие, последние решения и счётчик в шапке. */
function ExperimentsSection({ transport }) {
  const state = useExperiments(transport)
  const running = state.data?.experiments.filter((experiment) => experiment.status === 'running') ?? []
  const decisions = (state.data?.history ?? [])
    .filter((entry) => entry.kind === 'stop' || entry.kind === 'decision').slice(-4).reverse()
  const count = state.status === 'ready' ? running.length + ' идут' : state.status === 'not-connected' ? NOT_CONNECTED : 'загрузка'
  return (
    <section className="exp-section" aria-label="Эксперименты">
      <div className="exp-head">
        <div>
          <h2>Эксперименты</h2>
          <p className="exp-sub">Идущие, последние решения и бюджет ошибок</p>
        </div>
        <a data-tip="Открыть экран улучшений: кандидаты, их эффект и архив" className="btn btn-secondary btn-sm" href="#/improvements">Улучшения</a>
        <span className="exp-count">{count}</span>
      </div>
      {state.status === 'not-connected' ? <NotConnected what="у панели нет роута экспериментов" /> : null}
      {state.status === 'error' ? <p className="feed-hint" role="alert">{state.error.message}</p> : null}
      {state.status === 'ready' && !running.length && !decisions.length
        ? <p className="feed-hint" role="status">Экспериментов нет: журнал петли пуст.</p>
        : null}
      {running.map((experiment) => (
        <p className="live-note" key={experiment.id}>
          {experiment.ruleId} · {STATUS_LABELS[experiment.status]} · с {isoMinute(experiment.startedAt)}
        </p>
      ))}
      {decisions.map((entry) => <p className="live-note" key={entry.id}>{entry.text}</p>)}
    </section>
  )
}

/** Экран S4 «Метрики»: GET /metrics и /experiments через транспорт, период окна и состояния S10. */
export function MetricsScreen({ transport }) {
  const api = useMemo(() => transport ?? createTransport(), [transport])
  const [days, setDays] = useState(PERIOD_DAYS[0])
  const [state, reload] = useMetrics(api, days)
  const data = state.data ?? state.lastData ?? EMPTY_DATA

  return (
    <section className="surface-panel orch-metrics" aria-label="Метрики проекта">
      <style>{METRICS_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="dash">
        <div className="dash-head">
          <div>
            <h1>Метрики</h1>
            <p className="dash-sub">meal-provisioning · окно {days} дней · агрегаты metric_show</p>
          </div>
          <div className="seg" role="group" aria-label="Период метрик">
            {PERIOD_DAYS.map((value) => (
              <button data-tip={'Период метрик: ' + value + ' дней'}
                key={value}
                type="button"
                className={days === value ? 'is-active' : undefined}
                aria-pressed={days === value}
                onClick={() => setDays(value)}
              >
                {value} дней
              </button>
            ))}
          </div>
        </div>

        <div className="kpi-grid" aria-label="Ключевые метрики">
          {kpiCards(data).map((card) => (
            <Kpi key={card.label} label={card.label} value={card.value} unit={card.unit} foot={card.foot} />
          ))}
        </div>

        <LiveReport state={state} onReload={reload} />

        <section className="metric-card derived-metrics" aria-label="Производные метрики §14.2">
          <MetricHead title="Производные метрики §14.2" sub="GET /metrics · derived" />
          <DerivedMetrics metrics={data.derived} />
        </section>

        <div className="charts-row">
          <article className="metric-card">
            <MetricHead title="Цикл-тайм по итерациям" sub="мин · цель 30" />
            <CycleTimeBody rows={data.iterations} />
          </article>
          <article className="metric-card">
            <MetricHead title="Ошибка по C" sub="ошибка, %" />
            <ErrorBody pairs={data.calibration.pairs} />
          </article>
        </div>

        <div className="bottom-row">
          <article className="metric-card table-card">
            <MetricHead title="Последние 20 итераций" sub={'store · ' + data.iterations.length + ' строк в окне'} />
            <IterationTable rows={data.iterations} pairs={data.calibration.pairs} />
          </article>
          <div className="bottom-side">
            <article className="metric-card">
              <MetricHead title="start_lag vs работа" sub="медиана, мин" />
              <StartLagBody samples={data.startLag} />
            </article>
            <article className="metric-card">
              <MetricHead title="Калибровка" sub="k по модели × C" />
              <CalibrationBody calibration={data.calibration} />
            </article>
          </div>
        </div>

        <ExperimentsSection transport={api} />
      </div>
    </section>
  )
}

export const path = '/metrics'
export const label = 'Метрики'
export const Component = MetricsScreen
export default { path, label, Component }
