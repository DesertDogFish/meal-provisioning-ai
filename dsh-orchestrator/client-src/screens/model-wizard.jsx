/**
 * Мастер добавления модели (/model-wizard): модалка 13-model-wizard макета
 * provisions/orchestrator-panel-app 1:1 (screens/raw/13-model-wizard.html и .css).
 * Данные - только реальный транспорт: состав пула из GET /settings. Каталога
 * моделей и профиля DSH (allowedModels) у панели нет роута, поэтому выбор и
 * проверка честно «Не подключено», без мока. Состояния - S10, CSS - styles/model-wizard-css.js.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import MODEL_WIZARD_CSS from '../styles/model-wizard-css.js'
import { createTransport, isNotConnected } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'

/** Шаги мастера: порядок и подписи - 13-model-wizard.html. */
export const STEPS = Object.freeze([
  Object.freeze({ id: 'model', label: 'Модель' }),
  Object.freeze({ id: 'check', label: 'Проверка' }),
  Object.freeze({ id: 'slots', label: 'Слоты' }),
])

/** Подпись контрола без роута данных: одна и та же фраза во всех полях мастера. */
const NOT_CONNECTED_LABEL = 'Не подключено'
const NOT_CONNECTED_TAG = 'не подключено'
const NOT_CONNECTED_TITLE = 'Не подключено: у панели нет роута для каталога моделей и профиля DSH'
const NOT_CONNECTED_OPTIONS = Object.freeze([Object.freeze({ value: '', label: NOT_CONNECTED_LABEL })])
const POOL_MODEL_PREFIX = 'process.pool.models:'
const POOL_UNIT = /^×(\d+)(?: · maxWorkers (\d+))?(?: · (?:без картинок|картинки))?$/

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null)
const known = (value) => value !== null && value !== undefined
const dash = (value) => (known(value) ? String(value) : '—')

/** Строка реестра пула «×2 · maxWorkers 3 · картинки» -> штуки модели; иная форма - null. */
export function parsePoolUnit(value) {
  const match = POOL_UNIT.exec(typeof value === 'string' ? value : '')
  if (!match) return null
  const count = Number(match[1])
  return { count, maxWorkers: match[2] ? Number(match[2]) : count }
}

/** Ответ GET /settings -> состав пула для шага «Слоты»: строки реестра process.pool.*. */
export function poolSummary(value) {
  const registry = Array.isArray(value?.registry) ? value.registry.filter(isObject) : []
  const rowValue = (key) => registry.find((entry) => entry.key === key)?.value
  const models = registry
    .filter((entry) => typeof entry.key === 'string' && entry.key.startsWith(POOL_MODEL_PREFIX))
    .map((entry) => {
      const unit = parsePoolUnit(entry.value)
      return { model: entry.key.slice(POOL_MODEL_PREFIX.length), count: unit?.count ?? null, maxWorkers: unit?.maxWorkers ?? null }
    })
  const sum = (field) => (models.length && models.every((item) => item[field] !== null)
    ? models.reduce((total, item) => total + item[field], 0)
    : null)
  return { models, size: numberOrNull(rowValue('process.pool.size')), slots: sum('count'), sumWip: sum('maxWorkers') }
}

/** Ошибка транспорта -> копия состояния S10: причина и подсказка для отсутствующего роута. */
export function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (isNotConnected(cause)) return { message, hint: 'У настроек панели нет роута: проверьте, что плагин оркестратора загружен.' }
  return { message }
}

/** Пул из GET /settings: loading -> ready, сбой -> error | offline с последним снимком. */
function usePool(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    transport.settings()
      .then((value) => {
        if (alive) setState({ status: 'ready', data: poolSummary(value) })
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
  }, [transport, attempt])
  return [state, reload]
}

/** Маска иконки: класс i-<имя> рисует CSS модуля. */
const Icon = ({ name }) => <i className={'i i-' + name} aria-hidden="true" />

/** Поле выбора без данных: селект макета, отключённый и с честной подписью. */
function NotConnectedField({ id, label }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="select-wrap">
        <select className="select" id={id} defaultValue="" disabled title={NOT_CONNECTED_TITLE}>
          {NOT_CONNECTED_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <Icon name="chev-down" />
      </div>
    </div>
  )
}

/** Шаги мастера: data-step и data-state - те же, что в макете. */
function StepNav({ step, onStep }) {
  return (
    <nav className="mzw-steps" aria-label="Шаги мастера">
      {STEPS.map((item, index) => (
        <button data-tip={'Шаг мастера: ' + (item.label ?? item.id) + (step === item.id ? ' · текущий' : '')}
          key={item.id}
          className="mzw-step"
          type="button"
          data-step={item.id}
          aria-current={step === item.id ? 'step' : undefined}
          onClick={() => onStep(item.id)}
        >
          <span className="mzw-num" aria-hidden="true">{index + 1}</span>{item.label}
        </button>
      ))}
    </nav>
  )
}

/** Шаг 1: выбор провайдера и модели - каталога у панели нет, контролы отключены. */
function ModelStep() {
  return (
    <section className="mzw-content" data-step="model" aria-label="Шаг 1. Модель">
      <p className="mzw-lead">Выбери провайдера из профиля DSH и модель из его каталога. Если каталог не отдан runtime, можно ввести <span className="mono">provider/model-id</span> вручную.</p>
      <div className="mzw-grid">
        <NotConnectedField id="mzw-provider" label="Провайдер" />
        <NotConnectedField id="mzw-model" label="id модели" />
      </div>
      <label className="mzw-check">
        <input data-tip="Модель понимает картинки (не подключено: нет каталога профиля)" type="checkbox" disabled aria-label="Модель понимает картинки" title={NOT_CONNECTED_TITLE} />
        <span className="mzw-check-box" aria-hidden="true" />
        <span>понимает картинки</span>
      </label>
      <p className="field-hint">Если модель уже в <span className="mono">allowedModels</span> профиля, мастер после проверки сразу перейдёт к шагу «Слоты».</p>
    </section>
  )
}

/** Шаг 2: проверка профиля DSH - сниппет и статус требуют каталога и allowedModels. */
function CheckStep() {
  return (
    <section className="mzw-content" data-step="check" aria-label="Шаг 2. Проверка профиля DSH">
      <div className="mzw-summary">
        <div className="mzw-summary-main">
          <span className="mzw-summary-label">Выбранная модель</span>
          <span className="mzw-summary-model">Не выбрана</span>
        </div>
        <span className="tag">{NOT_CONNECTED_TAG}</span>
      </div>
      <div className="mzw-banner">
        <Icon name="alert" />
        <div><strong>Каталог моделей и профиль DSH не подключены к панели.</strong>Выбор модели и проверка allowedModels появятся с роутом панели. Плагин сам файл профиля не правит.</div>
      </div>
      <div className="mzw-code-card">
        <div className="mzw-code-head"><span>cordis.patch.yml</span><span>сниппет</span></div>
        <pre className="mzw-code">не подключено: сниппет собирается по выбранной модели</pre>
      </div>
      <div className="mzw-code-actions">
        <button data-tip="Скопировать сниппет пула (не подключено: нет чтения профиля)" className="btn btn-secondary" type="button" disabled title={NOT_CONNECTED_TITLE}><Icon name="copy" />Скопировать сниппет</button>
        <button data-tip="Открыть файл профиля (не подключено: нет роута панели)" className="btn btn-ghost" type="button" disabled title={NOT_CONNECTED_TITLE}><Icon name="expand" />Открыть файл профиля</button>
      </div>
      <div className="mzw-status">
        <span className="field-label">Статус в пуле</span>
        <span className="tag">{NOT_CONNECTED_TAG}</span>
      </div>
      <p className="field-hint">Можно добавить в пул сразу — статус unregistered. Тик раз в минуту перепроверит каталог после правки конфига и перезапуска DSH; когда модель появится, она станет active без повторных действий.</p>
    </section>
  )
}

/** Уведомление шага «Слоты»: реальное сравнение суммы WIP с порогом или честное «не подключено». */
function noticeText(pool, over) {
  if (!known(pool?.sumWip) || !known(pool?.size)) return 'Не подключено: состав пула и порог WIP не пришли от панели.'
  if (over) return 'Сумма WIP ' + pool.sumWip + ' выше порога ' + pool.size + ' — оркестратор будет предупреждать, но не блокировать работу.'
  return 'Сумма WIP ' + pool.sumWip + ' в пределах порога ' + pool.size + '.'
}

/** Шаг 3: слоты новой модели и текущий пул из настроек - добавление без роута. */
function SlotsStep({ pool }) {
  const models = pool?.models ?? []
  const over = known(pool?.sumWip) && known(pool?.size) && pool.sumWip > pool.size
  return (
    <section className="mzw-content" data-step="slots" aria-label="Шаг 3. Слоты">
      <div className="mzw-summary">
        <div className="mzw-summary-main">
          <span className="mzw-summary-label">Модель</span>
          <span className="mzw-summary-model">Не выбрана</span>
        </div>
        <span className="tag">{NOT_CONNECTED_TAG}</span>
      </div>
      <div className="mzw-grid">
        <div className="field">
          <label className="field-label" htmlFor="mzw-count">count</label>
          <input className="input" id="mzw-count" type="number" min="1" max="8" placeholder="—" disabled title={NOT_CONNECTED_TITLE} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="mzw-maxworkers">maxWorkers</label>
          <input className="input" id="mzw-maxworkers" type="number" min="1" max="8" placeholder="—" disabled title={NOT_CONNECTED_TITLE} />
        </div>
      </div>
      <div className="mzw-preview">
        <div className="mzw-preview-head"><span>Итоговый пул</span><span>WIP</span></div>
        {models.length ? models.map((item) => (
          <div className="mzw-preview-row" key={item.model}>
            <span className="mono">{item.model}</span>
            <span className="count">{'× ' + dash(item.count) + ' · ' + dash(item.maxWorkers)}</span>
          </div>
        )) : (
          <div className="mzw-preview-row"><span className="mono">{NOT_CONNECTED_TAG}</span><span className="count">—</span></div>
        )}
        <div className="mzw-preview-total">
          <span>Слотов {dash(pool?.slots)} · сумма WIP {dash(pool?.sumWip)}</span>
          <span>порог {dash(pool?.size)}</span>
        </div>
      </div>
      <div className={over ? 'notice notice--warning' : 'notice'}>
        <Icon name="alert" />
        <div>{noticeText(pool, over)}</div>
      </div>
      <p className="field-hint">Модель добавится как unregistered; удаление из пула модель из профиля DSH не удаляет.</p>
    </section>
  )
}

/** Футеры шагов: подпись, шаг назад и шаг вперёд; у последнего добавление без роута. */
const FOOTERS = Object.freeze([
  Object.freeze({ id: 'model', hint: 'Шаг 1 из 3 · профиль DSH', back: null, next: 'check', nextLabel: 'Проверить' }),
  Object.freeze({ id: 'check', hint: 'Шаг 2 из 3 · проверка каталога', back: 'model', next: 'slots', nextLabel: 'Далее' }),
  Object.freeze({ id: 'slots', hint: 'Шаг 3 из 3 · слоты', back: 'check', next: null, nextLabel: 'Добавить в пул' }),
])

/** Низ модалки: по одному футеру на шаг, видимость решает data-state (как в макете). */
function Footer({ onStep }) {
  return FOOTERS.map((foot) => (
    <div className="modal-foot mzw-foot" data-foot={foot.id} key={foot.id}>
      <span className="mzw-foot-hint">{foot.hint}</span>
      <div className="modal-actions">
        {foot.back
          ? <button data-tip="Вернуться к предыдущему шагу" className="btn btn-secondary" type="button" onClick={() => onStep(foot.back)}>Назад</button>
          : <a data-tip="Выйти из мастера без сохранения" className="btn btn-secondary" href="#/settings">Отмена</a>}
        <button data-tip={foot.next ? 'Перейти к следующему шагу' : NOT_CONNECTED_TITLE} className="btn btn-primary" type="button" disabled={!foot.next} title={foot.next ? undefined : NOT_CONNECTED_TITLE} onClick={foot.next ? () => onStep(foot.next) : undefined}>{foot.nextLabel}</button>
      </div>
    </div>
  ))
}

/** Тело мастера: шаги и три секции макета; pool = null - данных пула нет. */
function WizardBody({ step, onStep, pool }) {
  return (
    <>
      <StepNav step={step} onStep={onStep} />
      <ModelStep />
      <CheckStep />
      <SlotsStep pool={pool} />
    </>
  )
}

/** Экран /model-wizard: модалка макета, шаг ведёт data-state, пул приходит из транспорта. */
export function ModelWizardScreen({ transport: provided }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [step, setStep] = useState('model')
  const [state, reload] = usePool(transport)
  const pool = state.status === 'ready' ? state.data : (state.lastData ?? null)

  return (
    <section className="orch-mzw" data-state={step} aria-label="Мастер добавления модели">
      <style>{MODEL_WIZARD_CSS}</style>
      <div className="modal mzw-modal" role="dialog" aria-modal="true" aria-labelledby="mzw-title">
        <div className="modal-head">
          <h1 className="modal-title" id="mzw-title">Добавить модель в пул</h1>
          <a className="btn-icon" href="#/settings" aria-label="Закрыть мастер"><Icon name="x" /></a>
        </div>
        <div className="modal-body mzw-body">
          <div className="orch-states mzw-state">
            <style>{STATES_CSS}</style>
            <StateView state={state} skeleton="list" onRetry={reload}>
              {() => <WizardBody step={step} onStep={setStep} pool={pool} />}
            </StateView>
          </div>
        </div>
        <Footer onStep={setStep} />
      </div>
    </section>
  )
}

export const path = '/model-wizard'
export const label = 'Мастер модели'
export const Component = ModelWizardScreen
export default { path, label, Component }
