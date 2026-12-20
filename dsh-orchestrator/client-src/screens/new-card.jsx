/**
 * S11 · Форма новой карточки 1:1 из макета provisions/orchestrator-panel-app
 * (screens/raw/11-new-card.html + 11-new-card.css). Данные - только реальный
 * транспорт: GET /board (колонки, карточки, эпики) и GET /settings (модели пула).
 * Роутов создания карточки, списка агентов и релизов нет: контролы отключены
 * («Не подключено»), моков нет. loading/empty/error/offline - S10; CSS - в
 * styles/new-card-css.js (esbuild без CSS-загрузчика).
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { StateView, STATES_CSS } from './states.jsx'
import { createTransport } from '../transport.js'
import NEW_CARD_CSS from '../styles/new-card-css.js'
/** Контролы макета: порядок и подписи - из 11-new-card.html. */
const TYPES = Object.freeze(['feat', 'bug', 'process', 'ci', 'docs', 'tech'])
const PRIORITIES = Object.freeze(['P0', 'P1', 'P2', 'P3'])
const SIZES = Object.freeze(['C1', 'C2', 'C3', 'C4', 'C5'])
const NOT_CONNECTED_TITLE = 'Не подключено: у панели нет роута для этого действия'
const NOT_CONNECTED_OPTIONS = Object.freeze([{ value: '', label: 'Не подключено' }])
/** Вставки markdown-тулбара: до, после и текст-заглушка выделения. */
const MARKS = Object.freeze({ bold: ['**', '**', 'текст'], list: ['- ', '', 'пункт'], code: ['`', '`', 'код'] })
const INITIAL_FORM = Object.freeze({ title: '', type: 'feat', priority: 'P2', size: 'C2', column: '', model: '', epic: '', order: '', release: '', tags: '', description: '' })

/** Колонка по умолчанию - Triage, как в макете; если её нет - первая. */
const defaultColumnId = (columns) => (columns.find((column) => String(column.title).trim().toLowerCase() === 'triage') ?? columns[0])?.id ?? ''

/** Эпики доски: карточки, у которых есть дети (parent в кратком ответе find). */
function epicOptions(cards) {
  const parents = new Set(cards.map((card) => card.parent).filter(Boolean))
  return cards.filter((card) => parents.has(card.id)).map((card) => ({ value: card.id, label: card.id + ' · ' + card.title }))
}

/** Модели пула из настроек - options селекта «Модель». */
const modelOptions = (settings) => (Array.isArray(settings?.pool?.models) ? settings.pool.models : []).map((entry) => String(entry.model)).filter(Boolean).map((model) => ({ value: model, label: model }))

/** Ошибка транспорта -> копия состояния S10. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code !== 'NOT_CONNECTED') return { title: 'Не удалось загрузить форму', message }
  return { title: 'Форма не подключена', message, hint: 'У board или settings нет роута панели: проверьте, что плагин оркестратора загружен.' }
}

/** Доска и настройки: loading -> ready | empty, сбой -> error | offline с последним снимком. */
function useNewCardData(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => ({ status: 'loading', lastData: prev.data ?? prev.lastData }))
    Promise.all([transport.board(), transport.settings()])
      .then(([board, settings]) => {
        if (!alive) return
        const list = (value) => (Array.isArray(value) ? value : [])
        const data = { columns: list(board?.columns), cards: list(board?.cards), settings: settings?.settings ?? {} }
        setState(data.columns.length ? { status: 'ready', data } : { status: 'empty', data })
      })
      .catch((cause) => alive && setState((prev) => ({ status: cause?.code === 'OFFLINE' ? 'offline' : 'error', error: describeError(cause), lastData: prev.data ?? prev.lastData })))
    return () => { alive = false }
  }, [transport, attempt])

  return [state, reload]
}

function SelectField({ id, label, value, onChange, options, disabled = false, hint }) {
  const change = onChange && ((event) => onChange(event.target.value))
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="select-wrap">
        <select className="select" id={id} value={value} disabled={disabled} title={hint} onChange={change}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <i className="i i-chev-down" aria-hidden="true" />
      </div>
    </div>
  )
}

function TextField({ id, label, value, onChange, ...rest }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input className="input" id={id} value={value} onChange={(event) => onChange(event.target.value)} {...rest} />
    </div>
  )
}

/** Чипы типа и критичности: одна разметка макета, разные классы и точка приоритета. */
function ChipPicker({ id, label, name, values, value, onChange, kind, dot = false }) {
  return (
    <div className="field">
      <span className="field-label" id={id + '-label'}>{label}</span>
      <div className={kind + '-picker'} role="radiogroup" aria-labelledby={id + '-label'}>
        {values.map((item) => (
          <label className={kind + '-option'} key={item}>
            <input type="radio" name={name} value={item} checked={value === item} onChange={() => onChange(item)} />
            <span className={kind + '-chip'} data-type={kind === 'type' ? item : undefined}>
              {dot ? <i className="crit-dot" data-priority={item} aria-hidden="true" /> : null}{item}
            </span>
          </label>
        ))}
      </div>
    </div>
  )
}

/** Тулбар описания: markdown-вставки вокруг выделения и предпросмотр текста. */
function MarkdownEditor({ value, onChange }) {
  const areaRef = useRef(null)
  const [preview, setPreview] = useState(false)
  const insert = (kind) => {
    const area = areaRef.current
    if (!area) return
    const [before, after, placeholder] = MARKS[kind]
    const start = area.selectionStart
    const end = area.selectionEnd
    area.setRangeText(before + (area.value.slice(start, end) || placeholder) + after, start, end, 'end')
    onChange(area.value)
    area.focus()
  }
  const button = (kind, label, content) => (
    <button className="md-btn" type="button" aria-label={label} onClick={() => insert(kind)}>{content}</button>
  )

  return (
    <div className="md-editor nc-editor">
      <div className="md-toolbar" role="toolbar" aria-label="Форматирование описания">
        {button('bold', 'Жирный', 'B')}
        {button('list', 'Список', <i className="i i-journal" aria-hidden="true" />)}
        {button('code', 'Код', <>&lt;/&gt;</>)}
        <button className="md-btn" type="button" aria-label="Предпросмотр" aria-pressed={preview} onClick={() => setPreview((on) => !on)}><i className="i i-eye" aria-hidden="true" /></button>
      </div>
      {preview
        ? <pre className="md-area" role="document">{value || 'Пусто'}</pre>
        : <textarea ref={areaRef} className="md-area" id="new-card-desc" aria-label="Описание карточки" spellCheck={false} value={value} onChange={(event) => onChange(event.target.value)} />}
    </div>
  )
}

function NewCardDialog({ columns, cards, settings }) {
  const [form, setForm] = useState(INITIAL_FORM)
  const update = (patch) => setForm((current) => ({ ...current, ...patch }))
  const epics = epicOptions(cards)
  const models = modelOptions(settings)
  return (
    <div className="modal nc-modal" role="dialog" aria-modal="true" aria-labelledby="nc-modal-title">
      <div className="modal-head">
        <h1 className="modal-title" id="nc-modal-title">Новая карточка</h1>
        <a className="btn-icon" href="#/board" aria-label="Закрыть форму"><i className="i i-x" aria-hidden="true" /></a>
      </div>
      <div className="nc-body">
        <form className="nc-form" id="new-card-form" onSubmit={(event) => event.preventDefault()}>
          <TextField id="new-card-title" label="Заголовок" type="text" value={form.title} onChange={(title) => update({ title })} required />
          <ChipPicker id="new-card-type" label="Тип" name="new-card-type" values={TYPES} value={form.type} onChange={(type) => update({ type })} kind="type" />
          <div className="nc-grid nc-grid--2">
            <ChipPicker id="new-card-prio" label="Критичность" name="new-card-prio" values={PRIORITIES} value={form.priority} onChange={(priority) => update({ priority })} kind="prio" dot />
            <div className="field">
              <span className="field-label" id="new-card-size-label">Сложность</span>
              <div className="seg" role="group" aria-labelledby="new-card-size-label">
                {SIZES.map((size) => <button data-tip={'Сложность: ' + size} key={size} type="button" className={form.size === size ? 'is-active' : ''} aria-pressed={form.size === size} onClick={() => update({ size })}>{size}</button>)}
              </div>
            </div>
          </div>
          <div className="nc-grid nc-grid--3">
            <SelectField id="new-card-column" label="Колонка" value={form.column || defaultColumnId(columns)} onChange={(value) => update({ column: value })} options={columns.map((item) => ({ value: item.id, label: item.title }))} />
            <SelectField id="new-card-agent" label="Агент" value="" options={NOT_CONNECTED_OPTIONS} disabled hint={NOT_CONNECTED_TITLE} />
            <SelectField id="new-card-model" label="Модель" value={form.model || models[0]?.value || ''} onChange={(value) => update({ model: value })} options={models.length ? models : NOT_CONNECTED_OPTIONS} disabled={!models.length} hint={models.length ? undefined : NOT_CONNECTED_TITLE} />
          </div>
          <div className="nc-grid nc-grid--epic">
            <SelectField id="new-card-epic" label="Эпик" value={form.epic} onChange={(epic) => update({ epic })} options={[{ value: '', label: 'Без эпика' }, ...epics]} />
            <TextField id="new-card-order" label="№ в эпике" type="number" min="1" placeholder="—" value={form.order} onChange={(order) => update({ order })} />
            <TextField id="new-card-release" label="Релиз" type="text" placeholder="Без релиза" value={form.release} onChange={(release) => update({ release })} />
          </div>
          <TextField id="new-card-tags" label="Теги" type="text" placeholder="через запятую" value={form.tags} onChange={(tags) => update({ tags })} />
          <div className="field">
            <label className="field-label" htmlFor="new-card-desc">Описание</label>
            <MarkdownEditor value={form.description} onChange={(description) => update({ description })} />
          </div>
        </form>
      </div>
      <div className="modal-foot">
        <span className="nc-foot-hint">Не подключено: создание карточки появится с роутом панели.</span>
        <div className="modal-actions">
          <a data-tip="Вернуться на доску без создания карточки" className="btn btn-secondary" href="#/board">Отмена</a>
          <button data-tip={NOT_CONNECTED_TITLE} className="btn btn-primary" type="button" disabled title={NOT_CONNECTED_TITLE}>
            <i className="i i-plus" aria-hidden="true" />Создать карточку
          </button>
        </div>
      </div>
    </div>
  )
}

export function NewCardScreen({ transport: provided }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [state, reload] = useNewCardData(transport)
  const renderForm = (data) => <NewCardDialog columns={data.columns} cards={data.cards} settings={data.settings} />

  return (
    <section className="orch-nc" aria-label="Новая карточка">
      <style>{NEW_CARD_CSS}</style>
      {state.status === 'ready' ? renderForm(state.data) : (
        <div className="orch-states nc-state">
          <style>{STATES_CSS}</style>
          <StateView state={state} skeleton="list" onRetry={reload} empty={{ title: 'Нет колонок', text: 'Доска пуста: форме некуда положить карточку.' }}>
            {renderForm}
          </StateView>
        </div>
      )}
    </section>
  )
}

export const path = '/new-card'
export const label = 'Новая карточка'
export const Component = NewCardScreen
export default { path, label, Component }
