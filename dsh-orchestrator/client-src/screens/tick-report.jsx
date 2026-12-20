/**
 * Отчёт тика (/tick-report): модалка 12-tick-report макета provisions/orchestrator-panel-app 1:1.
 * Данные - только реальный транспорт: tick_report (контракт TickReport) без роута панели,
 * поэтому значения честно пустые («не подключено»); состояния - S10, CSS - styles/tick-report-css.js.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import TICK_REPORT_CSS from '../styles/tick-report-css.js'
import { createTransport, ToolError } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'

/** Неотрицательное конечное число ответа или null: отсутствие не превращается в ноль. */
const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null)
/** Непустая строка ответа или null. */
const textOrNull = (value) => (typeof value === 'string' && value !== '' ? value : null)
/** Миллисекунды -> ЧЧ:ММ в UTC: формат не зависит от машины и часового пояса. */
const clockMs = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(11, 16) : null)

/** Длительность мс -> «1 мин 40 с» как в макете; null - не число. */
export function formatDuration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null
  const total = Math.round(ms / 1000)
  if (!total) return ms > 0 ? '<1 с' : '0 с'
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return minutes ? minutes + ' мин' + (rest ? ' ' + rest + ' с' : '') : rest + ' с'
}

/** Интервал тика ЧЧ:ММ–ЧЧ:ММ: начало из at, конец по длительности. */
export function timeRange(at, durationMs) {
  const start = Date.parse(at)
  const from = clockMs(start)
  if (!from || durationMs === null) return from
  const to = clockMs(start + durationMs)
  return to ? from + '–' + to : from
}

/**
 * Ответ tick_report -> данные экрана. Контракт инструмента - TickReport
 * (api/toolContract.ts макета): поля наверху или в конверте { tick }.
 * Битый ответ - ToolError MALFORMED, а не пустой экран.
 */
export function parseTickReport(value) {
  const tick = value?.tick ?? value
  if (tick === null || typeof tick !== 'object' || Array.isArray(tick)) {
    throw new ToolError('MALFORMED', 'Ответ отчёта тика - не объект')
  }
  return {
    at: textOrNull(tick.at), durationMs: numberOrNull(tick.durationMs),
    pool: { busy: numberOrNull(tick.pool?.busy), total: numberOrNull(tick.pool?.total) },
    spawnDecisions: numberOrNull(tick.spawnDecisions),
    guardOk: typeof tick.guardOk === 'boolean' ? tick.guardOk : null,
    errors: Array.isArray(tick.errors) ? tick.errors.filter((item) => typeof item === 'string') : null,
    checks: (Array.isArray(tick.checks) ? tick.checks : [])
      .filter((item) => item && typeof item.id === 'string')
      .map((item) => ({ id: item.id, ok: item.ok === true, note: textOrNull(item.note) })),
  }
}

/** В отчёте нет ни одного поля: экран говорит «пусто», а не рисует пустые блоки. */
export function isEmptyTickReport(data) {
  return !data.at && data.durationMs === null && data.guardOk === null && data.pool.total === null &&
    data.errors === null && data.checks.length === 0
}

/** Ошибка транспорта -> копия состояния S10: код, причина и подсказка. */
function describeError(cause) {
  const code = cause?.code ?? 'ERROR'
  const message = cause?.message ?? String(cause)
  if (code !== 'MALFORMED') return { code, message }
  return { code, message, hint: 'Ответ tick_report не совпал с контрактом: обновите панель и плагин.' }
}

/** Отчёт из транспорта: loading -> ready | empty, сбой -> error | offline с последним снимком. */
function useTickReport(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    transport.call('tick_report', {})
      .then((value) => {
        if (!alive) return
        const data = parseTickReport(value)
        setState(isEmptyTickReport(data) ? { status: 'empty', data } : { status: 'ready', data })
      })
      .catch((cause) => {
        if (alive) setState((prev) => ({ status: cause?.code === 'OFFLINE' ? 'offline' : 'error', error: describeError(cause), lastData: prev.data ?? prev.lastData }))
      })
    return () => { alive = false }
  }, [transport, attempt])
  return [state, reload]
}

/** Иконка-маска: класс i-<имя> рисует CSS модуля. */
const Icon = ({ name }) => <i className={'i i-' + name} aria-hidden="true" />

/** Факт сводки: подпись сверху, значение снизу - .tr-fact макета. */
const Fact = ({ kicker, children }) => (
  <div className="tr-fact"><span className="tr-kicker">{kicker}</span><strong>{children}</strong></div>
)

/**
 * Тело отчёта: разметка 12-tick-report. data = null - данных нет (роута нет):
 * значения прочерками, разделы макета на месте, без выдуманных строк.
 */
function TickReportBody({ data }) {
  const at = data?.at ?? null
  const guard = data?.guardOk ?? null
  const errors = data?.errors ?? null
  const meta = 'тик' + (at ? ' · ' + (clockMs(Date.parse(at)) ?? '') : '')
  const events = []
  if (data?.spawnDecisions !== null && data?.spawnDecisions !== undefined) events.push({ icon: 'arrow-right', main: 'решений о спавне: ' + data.spawnDecisions })
  for (const error of errors ?? []) events.push({ icon: 'flag', main: error })

  return (
    <>
      <div className="tr-summary">
        <Fact kicker="Тик">{at ? at.slice(0, 10) : '—'}</Fact>
        <Fact kicker="Время">{at ? timeRange(at, data.durationMs) ?? '—' : '—'}</Fact>
        <Fact kicker="Длительность">{formatDuration(data?.durationMs) ?? '—'}</Fact>
      </div>
      <div className="tr-chips">
        <span className={'tr-chip' + (guard === true ? ' is-ok' : '')}><Icon name="shield" />guard {guard === null ? '—' : guard ? 'ok' : 'ошибка'}</span>
        <span className="tr-chip"><Icon name="layers" />пул {data?.pool.busy ?? '—'}/{data?.pool.total ?? '—'}</span>
        <span className="tr-chip"><Icon name="check" />ошибок {errors ? errors.length : '—'}</span>
      </div>
      <section className="tr-section" aria-label="Что сделано за тик">
        <h2 className="tr-section-title">Что сделано</h2>
        <div className="tr-events">
          {events.length ? events.map((event, index) => (
            <div className="tr-event" key={index}>
              <span className="tr-event-icon" aria-hidden="true"><Icon name={event.icon} /></span>
              <span className="tr-event-text">
                <span className="tr-event-main">{event.main}</span>
                <span className="tr-event-meta">{meta}</span>
              </span>
            </div>
          )) : <p className="tr-event-meta">не подключено: списка событий нет в отчёте тика</p>}
        </div>
      </section>
      <div className="tr-cols">
        <section className="tr-section" aria-label="Проверки тика">
          <h2 className="tr-section-title">Проверки</h2>
          <div className="tr-list">
            {data?.checks.length ? data.checks.map((check) => (
              <span className={'tr-check' + (check.ok ? '' : ' is-bad')} key={check.id}>
                <Icon name={check.ok ? 'check' : 'x'} />{check.id}{check.note ? ' · ' + check.note : ''}
              </span>
            )) : <span className="tr-check">{data ? 'проверок нет' : 'не подключено'}</span>}
          </div>
        </section>
        <section className="tr-section" aria-label="Следующие шаги">
          <h2 className="tr-section-title">Дальше</h2>
          <p className="tr-next">не подключено: следующего шага нет в отчёте тика</p>
        </section>
      </div>
    </>
  )
}

/** Экран /tick-report: модалка макета, тело - состояние отчёта из транспорта. */
export function TickReportScreen({ transport: provided }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [state, reload] = useTickReport(transport)
  const disconnected = state.error?.code === 'NOT_CONNECTED'
  return (
    <section className="orch-tick-report" aria-label="Отчёт тика">
      <style>{TICK_REPORT_CSS}</style>
      <div className="modal-backdrop" aria-hidden="true" />
      <div className="modal tr-modal" role="dialog" aria-modal="true" aria-labelledby="tr-title">
        <div className="modal-head">
          <h1 className="modal-title" id="tr-title">Отчёт тика</h1>
          <a className="btn-icon" href="#/board" aria-label="Закрыть отчёт тика"><i className="i i-x" aria-hidden="true" /></a>
        </div>
        <div className="tr-body">
          {disconnected ? <TickReportBody data={null} /> : (
            <div className="orch-states tr-state">
              <style>{STATES_CSS}</style>
              <StateView state={state} skeleton="list" onRetry={reload} empty={{ title: 'Отчёт пуст', text: 'У тика нет данных для отчёта.' }}>
                {(data) => <TickReportBody data={data} />}
              </StateView>
            </div>
          )}
        </div>
        <div className="modal-foot">
          <span className="tr-foot-hint">{disconnected ? state.error.message : 'Отчёт собран по событиям журнала за тик.'}</span>
          <div className="modal-actions">
            <a data-tip="Закрыть отчёт и вернуться на доску" className="btn btn-secondary" href="#/board">Закрыть</a>
            <a data-tip="Открыть журнал событий" className="btn btn-primary" href="#/journal">Открыть журнал</a>
          </div>
        </div>
      </div>
    </section>
  )
}

export const path = '/tick-report'
export const label = 'Отчёт тика'
export const Component = TickReportScreen
export default { path, label, Component }
