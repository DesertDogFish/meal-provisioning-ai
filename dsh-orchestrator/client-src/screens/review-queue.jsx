/**
 * 5A.3 · Очередь Review: карточки колонки Review, их вердикты ревью, спектр
 * сложности C1-C5, очередь ревьюера и панель гейтов с вердиктом approve/block.
 *
 * Порт страницы 5A.3 макета provisions/orchestrator-panel-app (ReviewQueue.tsx,
 * REVIEW_CSS и 04-metrics.css). Данные - реальный транспорт панели
 * (../transport.js): GET /board даёт карточки Review, GET /journal - события
 * review_verdict с payload вердикта, GET /card - гейты и переходы этапа,
 * POST /flow/event - вердикт approve/return. Чего у роутов нет (коммит в
 * origin/dev, строка итерации), экран честно помечает «не подключено», а не
 * выдумывает числа.
 *
 * CSS живёт строкой в ../styles/review-queue-css.js: сборка клиента - esbuild
 * без CSS-загрузчика, поэтому отдельный .css не попал бы в бандл.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import REVIEW_QUEUE_CSS from '../styles/review-queue-css.js'
import { createTransport, isNotConnected } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'

/** Колонка очереди: семантический id store (заголовок доски - «Review»). */
export const REVIEW_COLUMN = 'review'

/** Вид события вердикта ревью: payload.verdict = approve | reject. */
export const VERDICT_KIND = 'review_verdict'

/** Пачка журнала вердиктов: хвост читается до конца, а не «сколько влезло». */
const VERDICT_PAGE = 500

/** Порядок приоритетов очереди ревьюера: P0 первым, без приоритета - в конец. */
const PRIORITIES = Object.freeze(['P0', 'P1', 'P2', 'P3'])

/** Сложность карточки: ровно шкала C1-C5, остальное - «не оценено». */
export const COMPLEXITIES = Object.freeze(['C1', 'C2', 'C3', 'C4', 'C5'])

/** Статусы ревью по последнему вердикту: approve, block или вердикта ещё нет. */
export const REVIEW_STATES = Object.freeze(['approved', 'blocked', 'pending'])
export const REVIEW_STATE_LABELS = Object.freeze({
  approved: 'approve',
  blocked: 'block',
  pending: 'без вердикта',
})

/** Сортировки таблицы: очередь (приоритет), сложность и номер карточки. */
export const REVIEW_SORTS = Object.freeze([
  { id: 'queue', label: 'очередь: приоритет' },
  { id: 'complexity', label: 'сложность C1-C5' },
  { id: 'card', label: 'номер карточки' },
])

/* ---------- чистые правила экрана ---------- */

/** C-оценка карточки: 'C2' или 2 -> 'C2'; вне шкалы - null (не выдумываем класс). */
export function complexityOf(value) {
  const text = typeof value === 'number' ? 'C' + value : String(value ?? '').trim().toUpperCase()
  return COMPLEXITIES.includes(text) ? text : null
}

/** Колонка Review доски: по id store, иначе по заголовку. */
export function reviewColumnOf(board) {
  const columns = Array.isArray(board?.columns) ? board.columns : []
  return columns.find((column) => column?.id === REVIEW_COLUMN)
    ?? columns.find((column) => String(column?.title ?? '').trim().toLowerCase() === REVIEW_COLUMN)
    ?? null
}

/**
 * Последний вердикт по каждой карточке из журнала review_verdict.
 * Журнал идёт по возрастанию id, поэтому последняя запись побеждает; канон
 * события - verdict approve | reject, для экрана reject называется block.
 */
export function verdictsByCard(events) {
  const verdicts = new Map()
  for (const event of Array.isArray(events) ? events : []) {
    if (event?.kind !== VERDICT_KIND || typeof event.cardId !== 'string') continue
    const raw = event.payload?.verdict
    const state = raw === 'approve' ? 'approved' : raw === 'reject' || raw === 'block' ? 'blocked' : null
    if (!state) continue
    verdicts.set(event.cardId, {
      state,
      at: typeof event.ts === 'string' ? event.ts : null,
      notes: typeof event.payload?.notes === 'string' ? event.payload.notes : '',
      commitRef: typeof event.payload?.commitRef === 'string' ? event.payload.commitRef : '',
      reviewer: typeof event.agent === 'string' ? event.agent : null,
    })
  }
  return verdicts
}

/** Краткая карточка доски + вердикт -> строка очереди. */
export function reviewCandidate(card, verdict = null) {
  return {
    id: String(card.id),
    title: typeof card.title === 'string' ? card.title : '',
    complexity: complexityOf(card.complexity),
    priority: typeof card.priority === 'string' ? card.priority : null,
    agent: typeof card.agent === 'string' ? card.agent : null,
    type: typeof card.type === 'string' ? card.type : null,
    state: verdict?.state ?? 'pending',
    verdictAt: verdict?.at ?? null,
    verdictNotes: verdict?.notes ?? '',
    commitRef: verdict?.commitRef ?? '',
    reviewer: verdict?.reviewer ?? null,
  }
}

/** Кандидаты экрана: только карточки колонки Review, с вердиктом из журнала. */
export function reviewCandidates(board, verdicts = new Map()) {
  const column = reviewColumnOf(board)
  if (!column) return []
  return (Array.isArray(board?.cards) ? board.cards : [])
    .filter((card) => card?.columnId === column.id)
    .map((card) => reviewCandidate(card, verdicts.get(card.id)))
}

/** Верхние цифры: всего в Review и сколько по каждому статусу ревью. */
export function summarizeReviewQueue(cards) {
  const summary = { total: cards.length, approved: 0, blocked: 0, pending: 0 }
  for (const card of cards) {
    if (card.state === 'approved') summary.approved += 1
    else if (card.state === 'blocked') summary.blocked += 1
    else summary.pending += 1
  }
  return summary
}

/** Спектр сложности: счётчик каждой оценки C1-C5 (нули остаются - шкала видна целиком). */
export function complexityCounts(cards) {
  return COMPLEXITIES.map((complexity) => ({
    complexity,
    count: cards.filter((card) => card.complexity === complexity).length,
  }))
}

/** Место приоритета в очереди: P0 - 0, без приоритета - после P3. */
export function priorityRank(priority) {
  const index = PRIORITIES.indexOf(priority)
  return index === -1 ? PRIORITIES.length : index
}

/** Сортировка таблицы; ничьи решаются номером карточки. */
export function sortReviewCards(cards, sort = 'queue') {
  const byCard = (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })
  const list = [...cards]
  if (sort === 'card') return list.sort(byCard)
  if (sort === 'complexity') {
    const rank = (card) => (card.complexity ? COMPLEXITIES.indexOf(card.complexity) : COMPLEXITIES.length)
    return list.sort((a, b) => rank(a) - rank(b) || byCard(a, b))
  }
  return list.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || byCard(a, b))
}

/** Поиск: id или название, без регистра и краевых пробелов. */
export function matchesReviewQuery(card, query) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return card.id.toLowerCase().includes(needle) || card.title.toLowerCase().includes(needle)
}

/** Очередь ревьюера: карточки без approve, приоритетные первыми. */
export function reviewerQueue(cards) {
  return sortReviewCards(cards.filter((card) => card.state !== 'approved'), 'queue')
}

/* ---------- данные транспорта ---------- */

/** Все события review_verdict: журнал читается страницами до конца хвоста. */
async function loadVerdictEvents(transport) {
  const events = []
  let since = 0
  for (;;) {
    const page = await transport.journal({ kind: VERDICT_KIND, since, limit: VERDICT_PAGE })
    const batch = Array.isArray(page?.events) ? page.events : []
    events.push(...batch)
    if (batch.length < VERDICT_PAGE) return events
    if (!Number.isInteger(page?.cursor) || page.cursor <= since) return events
    since = page.cursor
  }
}

/** Данные экрана одним заходом: доска и вердикты независимы - читаются параллельно. */
export async function loadReviewQueue(transport) {
  const [board, events] = await Promise.all([transport.board(), loadVerdictEvents(transport)])
  return reviewCandidates(board, verdictsByCard(events))
}

/* ---------- состояния ---------- */

/** Ошибка транспорта -> копия состояния S10: причина и подсказка по коду. */
function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return { message, hint: 'У инструмента нет роута панели: проверьте, что плагин оркестратора загружен.' }
  }
  if (cause?.code === 'MALFORMED') {
    return { message, hint: 'Ответ панели не совпал с контрактом: обновите панель и плагин.' }
  }
  return { message }
}

/**
 * Очередь из транспорта: loading -> ready | empty, сбой -> error | offline.
 * Последний снимок остаётся в lastData: S10 покажет его под полосой ошибки.
 */
function useReviewQueue(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    loadReviewQueue(transport)
      .then((cards) => {
        if (!alive) return
        setState(cards.length ? { status: 'ready', data: cards } : { status: 'empty', data: cards })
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

/** Карточка для правой панели: гейты (комментарии) и переходы этапа из GET /card. */
function useCardDetail(cardId, transport) {
  const [state, setState] = useState({ status: 'loading', card: null, error: null })
  const request = useRef(0)

  const reload = useCallback(async () => {
    const token = ++request.current
    setState((prev) => ({ status: prev.card ? 'ready' : 'loading', card: prev.card, error: null }))
    try {
      const card = await transport.card(cardId)
      if (token === request.current) setState({ status: 'ready', card, error: null })
    } catch (error) {
      if (token === request.current) setState((prev) => ({ status: prev.card ? 'ready' : 'error', card: prev.card, error }))
    }
  }, [cardId, transport])

  useEffect(() => {
    void reload()
    return () => { request.current += 1 }
  }, [reload])

  return { ...state, reload }
}

/**
 * Вердикт: approve -> переход approve, block -> переход return (decision false).
 * Роут flow/event отдаёт отказ инструмента как {error}, поэтому он тоже
 * становится ошибкой панели, а не тихим «ничего не произошло».
 */
function useVerdict(cardId, transport, onChanged) {
  const [state, setState] = useState({ pending: false, notice: null, error: null })

  const send = useCallback(async (event, decision) => {
    setState({ pending: true, notice: null, error: null })
    try {
      const result = await transport.flowEvent({ card: cardId, event, decision })
      if (result?.error) {
        throw Object.assign(new Error(result.error.message ?? 'Переход отклонён'), { code: result.error.code })
      }
      const label = event === 'approve' ? 'approve' : 'block'
      setState({
        pending: false,
        notice: label + ' записан: ' + (result?.from ?? 'review') + ' → ' + (result?.to ?? '?'),
        error: null,
      })
      onChanged?.()
    } catch (error) {
      setState({ pending: false, notice: null, error })
    }
  }, [cardId, transport, onChanged])

  return { ...state, send }
}

/* ---------- части экрана ---------- */

function ReviewChip({ state }) {
  return <span className={'review-klass is-' + state}>{REVIEW_STATE_LABELS[state]}</span>
}

/** Верхние цифры: очередь Review и вердикты по ней. */
function ReviewKpi({ summary }) {
  const items = [
    { label: 'в Review', value: summary.total, foot: 'карточек в колонке' },
    { label: 'approve', value: summary.approved, foot: 'вердикт в журнале' },
    { label: 'block', value: summary.blocked, foot: 'последний вердикт - block' },
    { label: 'без вердикта', value: summary.pending, foot: 'ждут ревьюера' },
  ]
  return (
    <div className="kpi-grid" role="group" aria-label="Сводка очереди Review">
      {items.map((item) => (
        <article className="kpi" key={item.label}>
          <span className="kpi-label">{item.label}</span>
          <span className="kpi-value">{item.value}</span>
          <span className="kpi-foot">{item.foot}</span>
        </article>
      ))}
    </div>
  )
}

/** Спектр сложности C1-C5: счётчики карточек Review, клик - фильтр по оценке. */
function ComplexitySpectrum({ cards, active, onPick }) {
  const counts = complexityCounts(cards)
  const max = Math.max(1, ...counts.map((item) => item.count))
  const unrated = cards.filter((card) => card.complexity === null).length
  return (
    <div className="review-spectrum" role="group" aria-label="Спектр сложности C1-C5">
      {counts.map(({ complexity, count }) => (
        <button data-tip={'Сложность ' + complexity + ': карточек ' + count}
          key={complexity}
          className={'review-spectrum-item' + (active === complexity ? ' is-active' : '')}
          type="button"
          aria-pressed={active === complexity}
          aria-label={complexity + ': ' + count}
          onClick={() => onPick(active === complexity ? 'all' : complexity)}
        >
          <span className="review-spectrum-head">
            <span className="review-spectrum-name">{complexity}</span>
            <span className="review-count">{count}</span>
          </span>
          <span className="review-spectrum-bar" aria-hidden="true">
            <i style={{ '--w': Math.round((count / max) * 100) + '%' }} />
          </span>
        </button>
      ))}
      {unrated ? <span className="review-spectrum-foot">без оценки: {unrated}</span> : null}
    </div>
  )
}

/** Таблица кандидатов: сложность, карточка и статус ревью. */
function CandidateTable({ cards, onOpen }) {
  return (
    <div className="table-scroll review-scroll">
      <table className="review-table" aria-label="Очередь Review">
        <thead>
          <tr>
            <th scope="col">сложность</th>
            <th scope="col">карточка</th>
            <th scope="col">ревью</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((card) => (
            <tr key={card.id}>
              <td><span className="review-c">{card.complexity ?? '—'}</span></td>
              <td>
                <button data-tip={'Открыть карточку ' + card.id + ' на ревью'} className="review-card-link" type="button" onClick={() => onOpen(card)}>
                  <span className="review-card-id mono">{card.id}</span>
                  <span className="review-card-title">{card.title || 'Без названия'}</span>
                </button>
              </td>
              <td><ReviewChip state={card.state} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Очередь ревьюера: что ждёт вердикта, приоритетные первыми. */
function ReviewerQueue({ cards, onOpen }) {
  const queue = reviewerQueue(cards)
  return (
    <section className="metric-card review-rail" aria-label="Очередь ревьюера">
      <div className="metric-head">
        <h3>Очередь ревьюера</h3>
        <span className="metric-sub">{queue.length} ждут</span>
      </div>
      {queue.length ? (
        <ol className="review-rail-list">
          {queue.map((card) => (
            <li key={card.id}>
              <button data-tip={'Открыть ' + card.id + ' из очереди ревьюера'} className="review-rail-item" type="button" onClick={() => onOpen(card)}>
                <span className="review-c">{card.complexity ?? '—'}</span>
                <span className="review-rail-title">{card.title || 'Без названия'}</span>
                <span className="review-rail-meta">{card.priority ?? 'без P'} · {card.id}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : <p className="feed-hint">Очередь пуста: у всех карточек Review есть approve.</p>}
    </section>
  )
}

const GATE_ICON = Object.freeze({ ok: 'i-check', missing: 'i-x', unknown: 'i-lock' })

/**
 * Гейты карточки: что панель реально видит, а что нет.
 * ok - доказательство есть, missing - гейт не пройден, unknown - роут не отдаёт данных.
 */
function gateRows(candidate, card, status) {
  const comments = Array.isArray(card?.comments) ? card.comments.length : null
  return [
    {
      key: 'code',
      label: 'код',
      tone: candidate.commitRef ? 'ok' : 'unknown',
      text: candidate.commitRef
        ? 'вердикт ссылается на коммит ' + candidate.commitRef
        : 'не подключено: роут карточки не отдаёт коммит',
    },
    {
      key: 'review',
      label: 'ревью',
      tone: candidate.state === 'approved' ? 'ok' : 'missing',
      text: candidate.state === 'approved'
        ? 'approve в журнале' + (candidate.reviewer ? ' · ' + candidate.reviewer : '')
        : candidate.state === 'blocked' ? 'block в журнале' : 'нет вердикта',
    },
    {
      key: 'iteration',
      label: 'итерация',
      tone: 'unknown',
      text: 'не подключено: у панели нет роута итераций',
    },
    {
      key: 'comment',
      label: 'комментарий',
      tone: comments === null ? 'unknown' : comments ? 'ok' : 'missing',
      text: comments === null
        ? (status === 'error' ? 'карточка не загрузилась' : 'читаю карточку…')
        : comments ? 'комментариев: ' + comments : 'нет комментария',
    },
  ]
}

/** Панель вердикта: approve/block идут переходами этапа, пока они доступны. */
function VerdictPanel({ candidate, transitions, ready, pending, notice, error, onVerdict }) {
  const canApprove = transitions.includes('approve')
  const canBlock = transitions.includes('return')
  const reason = (allowed, event) => {
    if (!ready) return 'Карточка ещё не загружена'
    return allowed ? 'Записать ' + event : 'На этапе карточки нет перехода ' + event
  }
  return (
    <section className="review-verdict" aria-label="Вердикт ревью">
      <div className="review-verdict-head">
        <h3>Вердикт</h3>
        <ReviewChip state={candidate.state} />
      </div>
      <div className="review-verdict-actions">
        <button data-tip={canApprove ? 'Принять срез на этом этапе' : 'Принять нельзя: гейты не пройдены'}
          className="btn btn-primary btn-sm"
          type="button"
          disabled={pending || !canApprove}
          title={reason(canApprove, 'approve')}
          onClick={() => onVerdict('approve', true)}
        >
          <i className="i i-check" aria-hidden="true" />approve
        </button>
        <button data-tip={canBlock ? 'Вернуть срез автору' : 'Вернуть нельзя: гейты не пройдены'}
          className="btn btn-ghost-danger btn-sm"
          type="button"
          disabled={pending || !canBlock}
          title={reason(canBlock, 'return')}
          onClick={() => onVerdict('return', false)}
        >
          <i className="i i-x" aria-hidden="true" />block
        </button>
      </div>
      <p className="field-hint">Панель пишет переход этапа approve/return; запись review_verdict делает оркестратор.</p>
      {notice ? <p className="field-hint" role="status">{notice}</p> : null}
      {error ? <p className="field-hint is-danger" role="alert">{error.message ?? String(error)}</p> : null}
    </section>
  )
}

/** Правая панель карточки: гейты, этап и вердикт. */
function ReviewDrawer({ candidate, transport, onClose, onChanged }) {
  const { status, card, error, reload } = useCardDetail(candidate.id, transport)
  const verdict = useVerdict(candidate.id, transport, onChanged)
  const transitions = Array.isArray(card?.flow?.transitions) ? card.flow.transitions : []
  const gates = gateRows(candidate, card, status)

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className="backdrop" aria-hidden="true" onClick={onClose} />
      <aside className="drawer review-drawer" role="dialog" aria-modal="true" aria-label={'Карточка ' + candidate.id}>
        <div className="drawer-head">
          <button data-tip="Закрыть карточку" className="btn-icon drawer-close" type="button" aria-label="Закрыть" onClick={onClose} autoFocus>
            <i className="i i-x" aria-hidden="true" />
          </button>
          <div className="drawer-top">
            <span className="drawer-id">{candidate.id}</span>
            <ReviewChip state={candidate.state} />
            {candidate.complexity ? <span className="review-c">{candidate.complexity}</span> : null}
            {candidate.priority ? <span className="review-p">{candidate.priority}</span> : null}
          </div>
          <h2 className="drawer-title">{candidate.title || 'Без названия'}</h2>
        </div>

        <div className="drawer-body">
          {status === 'loading' ? (
            <p className="drawer-loading" role="status">
              <i className="i i-refresh" aria-hidden="true" />Загрузка карточки…
            </p>
          ) : null}

          {error ? (
            <div className={'review-notice' + (isNotConnected(error) ? '' : ' is-danger')} role="alert">
              <i className={'i ' + (isNotConnected(error) ? 'i-lock' : 'i-alert')} aria-hidden="true" />
              <span>{error.message}</span>
              {isNotConnected(error) ? null : (
                <button data-tip="Повторить загрузку карточки" className="btn btn-secondary btn-sm" type="button" onClick={reload}>Повторить</button>
              )}
            </div>
          ) : null}

          <ul className="review-gates" aria-label="Гейты карточки">
            {gates.map((gate) => (
              <li className={'review-gate is-' + gate.tone} key={gate.key}>
                <i className={'i ' + GATE_ICON[gate.tone]} aria-hidden="true" />
                <span className="review-gate-label">{gate.label}</span>
                <span>{gate.text}</span>
              </li>
            ))}
          </ul>

          {card ? (
            <p className="review-drawer-row">
              <strong>Этап:</strong> {card.flow?.stage ?? 'не отдаётся'}
              {transitions.length ? ' · переходы: ' + transitions.join(', ') : ''}
            </p>
          ) : null}

          <VerdictPanel
            candidate={candidate}
            transitions={transitions}
            ready={status === 'ready'}
            pending={verdict.pending}
            notice={verdict.notice}
            error={verdict.error}
            onVerdict={verdict.send}
          />
        </div>
      </aside>
    </>
  )
}

/* ---------- экран ---------- */

/**
 * Экран 5A.3 «Очередь Review».
 *
 * @param {{transport?: object}} props transport - клиент панели из shell.jsx
 *   (в тестах - фейк; по умолчанию createTransport настоящих роутов).
 */
export function ReviewQueueScreen({ transport }) {
  const api = useMemo(() => transport ?? createTransport(), [transport])
  const [state, reload] = useReviewQueue(api)
  const [stateFilter, setStateFilter] = useState('all')
  const [complexity, setComplexity] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('queue')
  const [selected, setSelected] = useState(null)

  const resetFilters = () => {
    setStateFilter('all')
    setComplexity('all')
    setQuery('')
  }

  return (
    <section className="surface-panel orch-review" aria-label="Очередь Review">
      <style>{REVIEW_QUEUE_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="dash">
        <div className="dash-head">
          <div>
            <h1>Очередь Review</h1>
            <p className="dash-sub">разгрузка Review · кандидаты, вердикты и гейты</p>
          </div>
          <button data-tip="Перезапросить очередь Review" className="btn btn-secondary btn-sm" type="button" onClick={reload}>
            <i className="i i-refresh" aria-hidden="true" />Обновить
          </button>
        </div>

        <div className="orch-states review-state">
          <StateView
            state={state}
            onRetry={reload}
            skeleton="table"
            empty={{ title: 'Очередь Review пуста', text: 'В Review нет карточек - закрывать нечего.' }}
          >
            {(cards) => {
              const summary = summarizeReviewQueue(cards)
              const visible = sortReviewCards(
                cards
                  .filter((card) => stateFilter === 'all' || card.state === stateFilter)
                  .filter((card) => complexity === 'all' || card.complexity === complexity)
                  .filter((card) => matchesReviewQuery(card, query)),
                sort,
              )
              const filterParts = []
              if (stateFilter !== 'all') filterParts.push('вердикт «' + REVIEW_STATE_LABELS[stateFilter] + '»')
              if (complexity !== 'all') filterParts.push('сложность ' + complexity)
              if (query.trim()) filterParts.push('запрос «' + query.trim() + '»')

              return (
                <>
                  <ReviewKpi summary={summary} />
                  <ComplexitySpectrum cards={cards} active={complexity} onPick={setComplexity} />

                  <div className="review-toolbar">
                    <div className="seg" role="group" aria-label="Фильтр по вердикту">
                      <button data-tip="Показать все карточки Review"
                        type="button"
                        className={stateFilter === 'all' ? 'is-active' : undefined}
                        aria-pressed={stateFilter === 'all'}
                        onClick={() => setStateFilter('all')}
                      >
                        все <span className="review-count">{cards.length}</span>
                      </button>
                      {REVIEW_STATES.map((value) => (
                        <button data-tip={'Только: ' + REVIEW_STATE_LABELS[value]}
                          key={value}
                          type="button"
                          className={stateFilter === value ? 'is-active' : undefined}
                          aria-pressed={stateFilter === value}
                          onClick={() => setStateFilter(value)}
                        >
                          {REVIEW_STATE_LABELS[value]} <span className="review-count">{summary[value]}</span>
                        </button>
                      ))}
                    </div>

                    <div className="search review-search">
                      <i className="i i-search" aria-hidden="true" />
                      <input
                        className="input"
                        type="search"
                        placeholder="Поиск: k-номер или название"
                        aria-label="Поиск по карточкам"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                      {query ? (
                        <button data-tip="Очистить поиск" className="search-clear" type="button" aria-label="Очистить поиск" onClick={() => setQuery('')}>
                          <i className="i i-x" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>

                    <label className="review-sort">
                      Сортировка
                      <select value={sort} aria-label="Сортировка" onChange={(event) => setSort(event.target.value)}>
                        {REVIEW_SORTS.map((option) => (
                          <option key={option.id} value={option.id}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="review-layout">
                    <div className="review-main">
                      {visible.length ? (
                        <CandidateTable cards={visible} onOpen={setSelected} />
                      ) : (
                        <div className="review-filter-empty" role="status">
                          <p className="feed-hint">
                            Ничего не найдено{filterParts.length ? ': ' + filterParts.join(', ') : ''}.
                          </p>
                          <button data-tip="Сбросить все фильтры" className="btn btn-secondary btn-sm" type="button" onClick={resetFilters}>
                            Сбросить фильтр
                          </button>
                        </div>
                      )}
                    </div>
                    <ReviewerQueue cards={cards} onOpen={setSelected} />
                  </div>
                </>
              )
            }}
          </StateView>
        </div>
      </div>

      {selected ? (
        <ReviewDrawer
          key={selected.id}
          candidate={selected}
          transport={api}
          onClose={() => setSelected(null)}
          onChanged={reload}
        />
      ) : null}
    </section>
  )
}

export const path = '/review-queue'
export const label = 'Очередь Review'
export const Component = ReviewQueueScreen
export default { path, label, Component }
