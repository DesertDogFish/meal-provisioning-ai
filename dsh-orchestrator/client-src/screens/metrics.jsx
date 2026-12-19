/**
 * S4 · Метрики: KPI-ряд, живой отчёт, графики, таблица итераций, калибровка и
 * эксперименты.
 *
 * Порт страницы 04-metrics макета provisions/orchestrator-panel-app. Данные -
 * реальный транспорт панели (../transport.js): GET /metrics (metric_show) отдаёт
 * агрегаты окна - карточки по колонкам и статусам, события по видам, замеры.
 * Блоки, которым нужны строки итераций, калибровка или эксперименты, показывают
 * честное «не подключено»: этих данных у роута нет, и экран их не выдумывает.
 *
 * CSS живёт строкой в ../styles/metrics-css.js: сборка клиента - esbuild без
 * CSS-загрузчика, поэтому отдельный .css не попал бы в бандл (так же устроены
 * BOARD_CSS доски и STATES_CSS состояний).
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import METRICS_CSS from '../styles/metrics-css.js'
import { createTransport, ToolError } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'

/** Периоды сегмента: дни окна, которое запрашивается у metric_show. */
export const PERIOD_DAYS = Object.freeze([7, 30, 90])

const DAY_MS = 86_400_000

/** Подпись блока, данных для которого у /metrics нет. */
const NOT_CONNECTED = 'не подключено'

/**
 * Шесть KPI макета: /metrics не отдаёт строк итераций, поэтому значение -
 * прочерк (пустая ветка макета), а низ карточки честно называет пробел.
 */
const KPI_CARDS = Object.freeze([
  { label: 't_code, медиана', unit: 'мин', missing: 'нет длительностей этапов' },
  { label: 't_review, медиана', unit: 'мин', missing: 'нет длительностей этапов' },
  { label: 'Ошибка прогноза', missing: 'нет оценок и факта' },
  { label: 'k, калибровка', missing: 'нет калибровки в /metrics' },
  { label: 'Flow efficiency', missing: 'нет разбивки работы и ожидания' },
  { label: 'Throughput', unit: '/день', missing: 'нет завершённых итераций' },
])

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
  const window = value.window
  const measurements = metrics.measurements
  return {
    window: { from: textOrNull(window?.from), to: textOrNull(window?.to) },
    cardsByColumn: distributionEntries(metrics.cards?.byColumn),
    cardsByStatus: distributionEntries(metrics.cards?.byStatus),
    eventsByKind: distributionEntries(metrics.events?.byKind),
    measurements: {
      count: numberOrNull(measurements?.count),
      totalMin: numberOrNull(measurements?.totalMin),
    },
  }
}

/** Пустое окно: ни карточек, ни событий, ни замеров - блок говорит это прямо. */
export function isEmptyMetrics(data) {
  const distributions = data.cardsByColumn.length + data.cardsByStatus.length + data.eventsByKind.length
  const measured = (data.measurements.count ?? 0) + (data.measurements.totalMin ?? 0)
  return distributions === 0 && measured === 0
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
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    transport.metrics(periodWindow(days))
      .then((value) => {
        if (!alive) return
        const data = parseMetrics(value)
        setState(isEmptyMetrics(data) ? { status: 'empty', data } : { status: 'ready', data })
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

/** Шапка блока: заголовок и подпись - разметка .metric-head макета. */
function MetricHead({ title, sub }) {
  return (
    <div className="metric-head">
      <h3>{title}</h3>
      {sub ? <span className="metric-sub">{sub}</span> : null}
    </div>
  )
}

/** Блок макета без данных: роут панели не отдаёт то, что он показывает. */
function NotConnected({ what }) {
  return <p className="feed-hint" role="status">{NOT_CONNECTED}: {what}</p>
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
        metrics-report (строки итераций, k, калибровка, эксперименты) не подключён: /metrics отдаёт только агрегаты окна.
      </p>
    </>
  )
}

/** Живой отчёт metrics-report: единственный блок экрана с данными из /metrics. */
function LiveReport({ state, onReload }) {
  return (
    <section className="metric-card live-metrics" aria-label="Живой отчёт metrics-report">
      <div className="metric-head">
        <h3>Живой отчёт metrics-report</h3>
        <span className="metric-sub">GET /metrics · агрегаты metric_show</span>
        <button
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

/** Экран S4 «Метрики»: GET /metrics через транспорт, период окна и состояния S10. */
export function MetricsScreen({ transport }) {
  const api = useMemo(() => transport ?? createTransport(), [transport])
  const [days, setDays] = useState(PERIOD_DAYS[0])
  const [state, reload] = useMetrics(api, days)

  return (
    <section className="surface-panel metrics orch-metrics" aria-label="Метрики проекта">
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
              <button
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
          {KPI_CARDS.map((card) => (
            <Kpi
              key={card.label}
              label={card.label}
              value="—"
              unit={card.unit}
              foot={NOT_CONNECTED + ': ' + card.missing}
            />
          ))}
        </div>

        <LiveReport state={state} onReload={reload} />

        <div className="charts-row">
          <article className="metric-card">
            <MetricHead title="Цикл-тайм по итерациям" sub="мин · цель 30" />
            <NotConnected what="нет строк итераций для графика" />
          </article>
          <article className="metric-card">
            <MetricHead title="Ошибка по C" sub="ошибка, %" />
            <NotConnected what="нет пар оценка→факт по C" />
          </article>
        </div>

        <div className="bottom-row">
          <article className="metric-card table-card">
            <MetricHead title="Последние 20 итераций" sub="metrics-report не подключён" />
            <NotConnected what="нет строк итераций" />
          </article>
          <div className="bottom-side">
            <article className="metric-card">
              <MetricHead title="start_lag vs работа" sub="медиана, мин" />
              <NotConnected what="нет строк итераций" />
            </article>
            <article className="metric-card">
              <MetricHead title="Калибровка" sub="k по модели × C" />
              <NotConnected what="/metrics не отдаёт калибровку" />
            </article>
          </div>
        </div>

        <section className="exp-section" aria-label="Эксперименты">
          <div className="exp-head">
            <div>
              <h2>Эксперименты</h2>
              <p className="exp-sub">Идущие, последние решения и бюджет ошибок</p>
            </div>
            <span className="exp-count">{NOT_CONNECTED}</span>
          </div>
          <NotConnected what="у панели нет роута экспериментов" />
        </section>
      </div>
    </section>
  )
}

export const path = '/metrics'
export const label = 'Метрики'
export const Component = MetricsScreen
export default { path, label, Component }
