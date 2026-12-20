/**
 * 5A.4 · Релизы: список релизов, карточка выбранного релиза (ветки, статус,
 * проверки, блокировка, скоуп карточек), пуш с подтверждением и отмена.
 *
 * Порт страницы 5A.4 макета provisions/orchestrator-panel-app (Releases.tsx,
 * RELEASES_CSS, ReleaseDrawer, ReleaseActions/ReleaseModal) на реальные
 * инструменты релиза хоста (§12, Приложение K): release_show/scope/checks/
 * push/block/cancel. Данные идут только из транспорта панели
 * (../transport.js): клиентские имена release-роутов собраны в RELEASE_TOOLS.
 * У инструмента без роута транспорт отвечает NOT_CONNECTED - экран честно
 * пишет «не подключено» и не выдумывает релизы. Состояния S10 - ./states.jsx.
 * Стили - ../styles/releases-css.js.
 *
 * Контракт release-роутов (аргументы - как у инструментов хоста):
 *   releaseList   {}                  -> { releases: Release[] }
 *   releaseShow   { release }         -> Release & { cards, checks, scopeLocked,
 *                                        scopeReason, active, failedRequired? }
 *   releaseScope  { release, cards }  -> { release, added, skipped }
 *   releaseChecks { release }         -> { ok, release, checks, passed, failed, failedRequired }
 *   releasePush   { release, confirm } -> { ok: true, pushed, prUrl, merged, release, message? }
 *                                      | { ok: false, code, message, ci?, release? }
 *   releaseBlock  { release, reason }  -> Release
 *   releaseUnblock { release }         -> Release
 *   releaseCancel { release, confirm } -> Release
 * Release - строка store releases (id, name, sourceBranch, releaseBranch,
 * targetBranch, status, blocked, blockReason, scopeLockedAt, prUrl, createdAt,
 * pushedAt); cards - краткие карточки tools.find ({id, title, columnId, status});
 * checks - прогоны release_check_runs ({name, ok, numbers, durationSec, ts}).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import RELEASES_CSS from '../styles/releases-css.js'
import { createTransport, isNotConnected, notConnected } from '../transport.js'
import { StateView, STATES_CSS } from './states.jsx'

/* ---------- контракт и словари ---------- */

/** Клиентские имена release-роутов в ROUTES транспорта (camelCase, как flowEvent). */
export const RELEASE_TOOLS = Object.freeze({
  list: 'releaseList',
  show: 'releaseShow',
  scope: 'releaseScope',
  checks: 'releaseChecks',
  push: 'releasePush',
  block: 'releaseBlock',
  unblock: 'releaseUnblock',
  cancel: 'releaseCancel',
})

/** Статусы релиза store (lib/store/releases.mjs). */
export const RELEASE_STATUSES = Object.freeze(['preparing', 'running', 'blocked', 'pushing', 'done', 'cancelled'])

export const RELEASE_STATUS_LABELS = Object.freeze({
  preparing: 'готовится',
  running: 'в работе',
  blocked: 'заблокирован',
  pushing: 'пуш и ПР',
  done: 'завершён',
  cancelled: 'отменён',
})

/** Завершённый релиз: действия пуша и отмены недоступны. */
export const TERMINAL_RELEASE_STATUSES = Object.freeze(['done', 'cancelled'])

/** Активный релиз владеет пушем/ПР (store ACTIVE_RELEASE_STATUSES). */
export const ACTIVE_RELEASE_STATUSES = Object.freeze(['pushing'])

/** Подписи колонок доски для карточек релиза: неизвестная колонка показывается как есть. */
export const COLUMN_LABELS = Object.freeze({
  triage: 'Triage',
  todo: 'Todo',
  in_progress: 'In Progress',
  review: 'Review',
  testing: 'Testing',
  pre_release: 'Pre-release',
  done: 'Done',
  archive: 'Archive',
})

/** Колонки, из которых §12.2 разрешает набирать карточки в релиз. */
export const SCOPE_COLUMNS = Object.freeze(['triage', 'todo'])

/** Ошибка разбора ответа релизов: код MALFORMED, как у остальных экранов панели. */
export class ReleaseDataError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ReleaseDataError'
    this.code = 'MALFORMED'
  }
}

const malformed = (message) => {
  throw new ReleaseDataError(message)
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const textOf = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** Необязательная строка: отсутствие - null, другой тип - контракт нарушен. */
function optionalText(value, what) {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') malformed(what + ': строка или null')
  return value
}

/** Необязательный массив: отсутствие - null («роут не отдаёт»), не массив - контракт нарушен. */
function optionalArray(value, what) {
  if (value === null || value === undefined) return null
  if (!Array.isArray(value)) malformed(what + ': массив обязателен')
  return value
}

export function isReleaseStatus(value) {
  return typeof value === 'string' && RELEASE_STATUSES.includes(value)
}

export const statusLabel = (status) => RELEASE_STATUS_LABELS[status] ?? status

export const isTerminal = (release) => Boolean(release) && TERMINAL_RELEASE_STATUSES.includes(release.status)

export const isActiveRelease = (release) => Boolean(release) && ACTIVE_RELEASE_STATUSES.includes(release.status) && !release.blocked

export const columnLabel = (column) => COLUMN_LABELS[column] ?? column

/** Русские формы числа: 1 релиз, 2 релиза, 5 релизов. */
export function plural(count, forms) {
  const abs = Math.abs(count) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return forms[2]
  if (last === 1) return forms[0]
  if (last >= 2 && last <= 4) return forms[1]
  return forms[2]
}

/** Дата ISO -> «дд.мм.гггг» по местному времени; null или мусор - прочерк. */
export function formatReleaseDate(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  return day + '.' + month + '.' + date.getFullYear()
}

/* ---------- разбор ответов ---------- */

export function parseRelease(value) {
  if (!isObject(value)) malformed('Релиз - не объект')
  const id = textOf(value.id)
  if (!id) malformed('У релиза нет id')
  const what = 'У релиза ' + id
  if (!isReleaseStatus(value.status)) malformed(what + ' неизвестный статус: ' + String(value.status))
  if (value.blocked !== undefined && typeof value.blocked !== 'boolean') malformed(what + ': blocked - не boolean')
  return {
    id,
    name: textOf(value.name) ?? id,
    sourceBranch: optionalText(value.sourceBranch, what + ': sourceBranch'),
    releaseBranch: optionalText(value.releaseBranch, what + ': releaseBranch'),
    targetBranch: optionalText(value.targetBranch, what + ': targetBranch'),
    status: value.status,
    blocked: value.blocked === true,
    blockReason: optionalText(value.blockReason, what + ': blockReason'),
    scopeLockedAt: optionalText(value.scopeLockedAt, what + ': scopeLockedAt'),
    prUrl: optionalText(value.prUrl, what + ': prUrl'),
    createdAt: optionalText(value.createdAt, what + ': createdAt'),
    pushedAt: optionalText(value.pushedAt, what + ': pushedAt'),
  }
}

export function parseReleaseList(payload) {
  const list = Array.isArray(payload) ? payload : payload?.releases
  if (!Array.isArray(list)) malformed('Ответ releaseList без списка релизов')
  const releases = list.map(parseRelease)
  const seen = new Set()
  for (const release of releases) {
    if (seen.has(release.id)) malformed('Релиз ' + release.id + ' повторяется в ответе')
    seen.add(release.id)
  }
  return releases
}

export function parseReleaseCard(value) {
  if (!isObject(value)) malformed('Карточка релиза - не объект')
  const id = textOf(value.id) ?? textOf(value.cardId)
  if (!id) malformed('У карточки релиза нет id')
  return {
    id,
    title: typeof value.title === 'string' ? value.title : '',
    column: textOf(value.columnId) ?? textOf(value.column) ?? '',
    status: textOf(value.status),
  }
}

export function parseCheckRun(value) {
  if (!isObject(value)) malformed('Прогон проверки - не объект')
  const name = textOf(value.name)
  if (!name) malformed('У прогона проверки нет имени')
  if (typeof value.ok !== 'boolean') malformed('Проверка ' + name + ': ok - не boolean')
  return {
    id: value.id ?? null,
    name,
    ok: value.ok,
    numbers: isObject(value.numbers) ? value.numbers : {},
    durationSec: Number.isInteger(value.durationSec) ? value.durationSec : null,
    ts: optionalText(value.ts, 'Проверка ' + name + ': ts'),
  }
}

/** Список карточек без повторов: один и тот же id дважды - контракт нарушен. */
function cardListOf(value) {
  const list = optionalArray(value, 'releaseShow.cards')
  if (list === null) return null
  const cards = list.map(parseReleaseCard)
  const seen = new Set()
  for (const card of cards) {
    if (seen.has(card.id)) malformed('Карточка ' + card.id + ' повторяется в релизе')
    seen.add(card.id)
  }
  return cards
}

export function parseReleaseDetail(payload) {
  if (!isObject(payload)) malformed('Ответ releaseShow - не объект')
  const source = isObject(payload.release) ? { ...payload, ...payload.release } : payload
  const release = parseRelease(source)
  const checks = optionalArray(source.checks, 'releaseShow.checks')
  return {
    release,
    cards: cardListOf(source.cards),
    checks: checks === null ? null : checks.map(parseCheckRun),
    scopeLocked: typeof source.scopeLocked === 'boolean' ? source.scopeLocked : null,
    scopeReason: optionalText(source.scopeReason, 'releaseShow.scopeReason'),
    active: typeof source.active === 'boolean' ? source.active : null,
    failedRequired: Array.isArray(source.failedRequired)
      ? source.failedRequired.filter((item) => typeof item === 'string')
      : null,
  }
}

const idsOf = (list) => list
  .map((item) => (typeof item === 'string' ? item : textOf(item?.id)))
  .filter(Boolean)

export function parseScopeResult(payload) {
  if (!isObject(payload)) malformed('Ответ releaseScope - не объект')
  const added = optionalArray(payload.added, 'releaseScope.added')
  if (added === null) malformed('releaseScope.added: массив обязателен')
  const skipped = optionalArray(payload.skipped, 'releaseScope.skipped') ?? []
  return {
    added: idsOf(added),
    skipped: idsOf(skipped),
    release: isObject(payload.release) ? parseRelease(payload.release) : null,
  }
}

export function parseChecksResult(payload) {
  if (!isObject(payload)) malformed('Ответ releaseChecks - не объект')
  const checks = optionalArray(payload.checks, 'releaseChecks.checks') ?? []
  return {
    ok: payload.ok === true,
    release: isObject(payload.release) ? parseRelease(payload.release) : null,
    checks: checks.map(parseCheckRun),
    passed: Number.isInteger(payload.passed) ? payload.passed : null,
    failed: Number.isInteger(payload.failed) ? payload.failed : null,
    failedRequired: Array.isArray(payload.failedRequired)
      ? payload.failedRequired.filter((item) => typeof item === 'string')
      : null,
  }
}

export function parsePushResult(payload) {
  if (!isObject(payload)) malformed('Ответ releasePush - не объект')
  const release = isObject(payload.release) ? parseRelease(payload.release) : null
  if (payload.ok === false) {
    return {
      ok: false,
      code: textOf(payload.code) ?? 'ERROR',
      message: textOf(payload.message) ?? 'Пуш отклонён',
      ci: isObject(payload.ci) ? payload.ci : null,
      release,
    }
  }
  return {
    ok: true,
    pushed: payload.pushed === true,
    prUrl: optionalText(payload.prUrl, 'releasePush.prUrl'),
    merged: payload.merged === true,
    message: optionalText(payload.message, 'releasePush.message'),
    release,
  }
}

/** Ответ releaseBlock/releaseCancel: сам релиз или конверт { release }. */
export function parseReleaseResult(payload) {
  const source = isObject(payload) && isObject(payload.release) ? payload.release : payload
  return parseRelease(source)
}

/* ---------- правила экрана ---------- */

/** Активный релиз: самый свежий из pushing и не заблокированный. */
export function activeRelease(releases = []) {
  const rows = releases.filter(isActiveRelease)
  return rows.length ? rows[rows.length - 1] : null
}

/** Текущий релиз: выбранный, иначе активный, иначе первый; пустой список - null. */
export function selectedRelease(releases = [], selectedId = null) {
  if (!releases.length) return null
  return releases.find((release) => release.id === selectedId) ?? activeRelease(releases) ?? releases[0]
}

/** KPI экрана: всего релизов, есть ли активный и сколько карточек в текущем. */
export function releaseKpi(releases = [], detail = null) {
  const active = activeRelease(releases)
  const cards = Array.isArray(detail?.cards) ? detail.cards.length : null
  return {
    total: releases.length,
    active: active ? 1 : 0,
    activeId: active?.id ?? null,
    cards,
    cardsFoot: cards === null
      ? (detail ? 'не подключено: роут не отдаёт карточки' : 'релиз не выбран')
      : detail.release.name + ' · ' + detail.release.id,
  }
}

export function checksSummary(checks) {
  const list = Array.isArray(checks) ? checks : []
  return {
    total: list.length,
    passed: list.filter((check) => check.ok).length,
    failed: list.filter((check) => !check.ok).length,
  }
}

/**
 * Предупреждения карточки релиза: что мешает пушу и что владельцу стоит знать.
 * evidence - scopeLocked/scopeReason/checks/failedRequired активного релиза.
 */
export function releaseWarnings(release, evidence = {}) {
  if (!release) return []
  const warnings = []
  const { checks = [], scopeLocked = null, scopeReason = null, activeOther = null, failedRequired = [] } = evidence
  if (release.blocked) {
    warnings.push({ tone: 'danger', text: 'Мержи заблокированы' + (release.blockReason ? ': ' + release.blockReason : '') })
  }
  if (isTerminal(release)) {
    warnings.push({ tone: 'info', text: 'Релиз ' + statusLabel(release.status) + ': пуш и отмена недоступны' })
  }
  if (!isTerminal(release) && scopeLocked === false) {
    warnings.push({ tone: 'warning', text: 'Скоуп не закреплён' + (scopeReason ? ': ' + scopeReason : '') })
  }
  if (failedRequired.length) {
    warnings.push({ tone: 'danger', text: 'Не пройдены обязательные проверки: ' + failedRequired.join(', ') })
  } else {
    const failed = checks.filter((check) => !check.ok).map((check) => check.name)
    if (failed.length) warnings.push({ tone: 'warning', text: 'Упали проверки: ' + failed.join(', ') })
  }
  if (activeOther) {
    warnings.push({ tone: 'warning', text: 'Активен другой релиз ' + activeOther.id + ': пуш этого будет заблокирован' })
  }
  if (release.prUrl) warnings.push({ tone: 'info', text: 'ПР релиза уже создан: ' + release.prUrl })
  return warnings
}

/** Кандидаты в скоуп: карточки Triage/Todo без релиза (правило §12.2). */
export function scopeCandidates(board) {
  const cards = Array.isArray(board?.cards) ? board.cards : []
  const columns = new Map((Array.isArray(board?.columns) ? board.columns : []).map((column) => [column.id, column.title]))
  const releaseOfCard = (card) => (typeof card.release === 'string' ? card.release : card.releaseId ?? null)
  return cards
    .filter((card) => card && SCOPE_COLUMNS.includes(card.columnId) && !releaseOfCard(card))
    .map((card) => ({
      id: String(card.id),
      title: typeof card.title === 'string' ? card.title : '',
      column: card.columnId,
      columnLabel: columns.get(card.columnId) ?? columnLabel(card.columnId),
    }))
}

/* ---------- итоги действий: текст в notices ---------- */

export function scopeNotice(result) {
  return {
    tone: 'success',
    title: 'Скоуп пополнен',
    text: 'добавлено ' + result.added.length + ', пропущено ' + result.skipped.length
      + (result.skipped.length ? ': ' + result.skipped.join(', ') : ''),
  }
}

export function checksNotice(result) {
  const failed = result.failedRequired ?? []
  if (failed.length) {
    return { tone: 'danger', title: 'Проверки не зелёные', text: 'не пройдены обязательные: ' + failed.join(', ') }
  }
  if (result.failed) return { tone: 'warning', title: 'Проверки с замечаниями', text: 'упало: ' + result.failed }
  return { tone: 'success', title: 'Проверки пройдены', text: result.passed === null ? 'все проверки ok' : 'успешных: ' + result.passed }
}

export function pushNotice(result) {
  if (!result.ok) {
    const ci = result.ci?.status ? ' · CI: ' + result.ci.status : ''
    const tone = result.code === 'CI_RED' || result.code === 'PR_CI_RED' ? 'danger' : 'warning'
    return { tone, title: 'Пуш не выполнен: ' + result.code, text: result.message + ci }
  }
  const parts = [
    result.prUrl ? 'ПР: ' + result.prUrl : null,
    result.merged ? 'ПР смержен' : result.prUrl ? 'ПР создан, мерж - владелец или release.autoMergePr' : null,
  ]
  return { tone: 'success', title: 'Релиз залит', text: [result.message, ...parts].filter(Boolean).join(' · ') }
}

export function blockNotice(release) {
  return { tone: 'warning', title: 'Мержи заблокированы', text: release.blockReason ?? 'причина не указана' }
}

export function unblockNotice(release) {
  return { tone: 'success', title: 'Мержи разблокированы', text: release.name + ' · ' + release.id }
}

export function cancelNotice(release) {
  return { tone: 'info', title: 'Релиз отменён', text: release.name + ' · ' + release.id }
}

/* ---------- данные транспорта ---------- */

async function callTool(transport, tool, args) {
  if (typeof transport?.call !== 'function') throw notConnected(tool)
  return transport.call(tool, args)
}

export async function loadReleaseList(transport) {
  return parseReleaseList(await callTool(transport, RELEASE_TOOLS.list, {}))
}

export async function loadReleaseDetail(transport, releaseId) {
  return parseReleaseDetail(await callTool(transport, RELEASE_TOOLS.show, { release: releaseId }))
}

/* ---------- состояния S10 ---------- */

/** Ошибка транспорта -> копия состояния S10: заголовок, причина, подсказка. */
export function describeError(cause) {
  const message = cause?.message ?? String(cause)
  if (cause?.code === 'NOT_CONNECTED') {
    return {
      title: 'Релизы не подключены',
      message,
      hint: 'У release-инструмента нет роута панели: экран заполнится, когда оркестратор подключит release-роуты.',
      notConnected: true,
    }
  }
  if (cause?.code === 'MALFORMED') {
    return { title: 'Ответ релизов не по контракту', message, hint: 'Обновите панель и плагин оркестратора.' }
  }
  return { message }
}

/** Список релизов: loading -> ready | empty, сбой -> error | offline; последний снимок остаётся. */
function useReleaseList(transport) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => {
    let alive = true
    setState((prev) => (prev.data || prev.lastData ? prev : { status: 'loading' }))
    loadReleaseList(transport)
      .then((releases) => {
        if (!alive) return
        setState(releases.length ? { status: 'ready', data: releases } : { status: 'empty', data: releases })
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

/** Карточка релиза: releaseShow по выбранному id; старый снимок живёт до нового ответа. */
function useReleaseDetail(transport, releaseId) {
  const [state, setState] = useState({ status: 'idle', detail: null, error: null })
  const request = useRef(0)

  const reload = useCallback(async () => {
    if (!releaseId) {
      setState({ status: 'idle', detail: null, error: null })
      return
    }
    const token = ++request.current
    setState((prev) => ({ status: prev.detail ? 'ready' : 'loading', detail: prev.detail, error: null }))
    try {
      const detail = await loadReleaseDetail(transport, releaseId)
      if (token === request.current) setState({ status: 'ready', detail, error: null })
    } catch (cause) {
      if (token !== request.current) return
      setState((prev) => ({
        status: isNotConnected(cause) ? 'not-connected' : 'error',
        detail: prev.detail,
        error: isNotConnected(cause) ? { message: cause.message } : describeError(cause),
      }))
    }
  }, [transport, releaseId])

  useEffect(() => {
    void reload()
    return () => { request.current += 1 }
  }, [reload])

  return { ...state, reload }
}

/** Действие релиза: pending, notice результата и ошибка связи в одном месте. */
function useReleaseAction(transport) {
  const [state, setState] = useState({ pending: false, notice: null })

  const run = useCallback(async (tool, args, interpret) => {
    setState({ pending: true, notice: null })
    try {
      const payload = await callTool(transport, tool, args)
      const notice = interpret(payload)
      setState({ pending: false, notice })
      return { ok: true, payload }
    } catch (cause) {
      const notice = isNotConnected(cause)
        ? { tone: 'lock', title: 'Не подключено', text: cause.message }
        : { tone: 'danger', title: 'Действие не выполнено', text: cause?.message ?? String(cause) }
      setState({ pending: false, notice })
      return { ok: false, error: cause }
    }
  }, [transport])

  const reset = useCallback(() => setState({ pending: false, notice: null }), [])

  return { ...state, run, reset }
}

/* ---------- части экрана ---------- */

function ReleaseStatusChip({ status }) {
  return <span className={'release-status is-' + status}>{statusLabel(status)}</span>
}

/** Верхние цифры: всего релизов, активный и карточки текущего. */
function ReleaseKpi({ kpi }) {
  const items = [
    { label: 'всего релизов', value: kpi.total, foot: 'в списке' },
    { label: 'активный релиз', value: kpi.active, foot: kpi.activeId ?? 'нет активного' },
    { label: 'карточек в текущем', value: kpi.cards ?? '—', foot: kpi.cardsFoot },
  ]
  return (
    <div className="kpi-grid release-kpi" role="group" aria-label="Сводка релизов">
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

/** Список релизов: строка выбирает релиз (кнопка внутри строки держит фокус). */
function ReleaseTable({ releases, selectedId, activeId, onSelect }) {
  return (
    <div className="table-scroll release-scroll">
      <table className="release-table" aria-label="Релизы">
        <thead>
          <tr>
            <th scope="col">релиз</th>
            <th scope="col">статус</th>
            <th scope="col">ветка</th>
            <th scope="col">создан</th>
            <th scope="col">запушен</th>
          </tr>
        </thead>
        <tbody>
          {releases.map((release) => (
            <tr
              key={release.id}
              className={release.id === selectedId ? 'is-selected' : undefined}
              onClick={() => onSelect(release.id)}
            >
              <td>
                <button data-tip={'Открыть релиз ' + release.name + ': ветки, проверки и карточки'}
                  className="release-row"
                  type="button"
                  aria-pressed={release.id === selectedId}
                  onClick={(event) => {
                    event.stopPropagation()
                    onSelect(release.id)
                  }}
                >
                  <span className="release-version mono">{release.name}</span>
                  <span className="release-id">{release.id}</span>
                  {release.id === activeId ? <span className="release-active">активный</span> : null}
                </button>
              </td>
              <td><ReleaseStatusChip status={release.status} /></td>
              <td className="mono release-branch-cell">{release.releaseBranch ?? '—'}</td>
              <td><time dateTime={release.createdAt ?? undefined}>{formatReleaseDate(release.createdAt)}</time></td>
              <td><time dateTime={release.pushedAt ?? undefined}>{formatReleaseDate(release.pushedAt)}</time></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Ветки релиза: из какой в какую идёт пуш и ПР. */
function ReleaseBranches({ release }) {
  const rows = [
    { key: 'source', label: 'база', value: release.sourceBranch },
    { key: 'release', label: 'релизная', value: release.releaseBranch },
    { key: 'target', label: 'цель', value: release.targetBranch },
  ]
  return (
    <dl className="release-branches" aria-label="Ветки релиза">
      {rows.map((row) => (
        <div key={row.key}>
          <dt>{row.label}</dt>
          <dd className="mono">{row.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

function ReleaseWarnings({ warnings }) {
  if (!warnings.length) return null
  return (
    <ul className="release-warnings" aria-label="Предупреждения релиза">
      {warnings.map((warning, index) => (
        <li className={'release-warning is-' + warning.tone} key={warning.tone + '-' + index}>
          <i className={'i ' + (warning.tone === 'danger' ? 'i-alert' : warning.tone === 'warning' ? 'i-lock' : 'i-flag')} aria-hidden="true" />
          <span>{warning.text}</span>
        </li>
      ))}
    </ul>
  )
}

/** Карточки скоупа: id, название и колонка; отсутствие списка - честное «не подключено». */
function ScopeCards({ cards, loading }) {
  if (loading) return <p className="release-loading" role="status"><i className="i i-refresh" aria-hidden="true" />Загружаю карточки релиза…</p>
  if (cards === null) return <p className="field-hint hint-lock"><i className="i i-lock" aria-hidden="true" />не подключено: роут не отдаёт карточки релиза</p>
  if (!cards.length) return <p className="feed-hint">В релизе нет карточек.</p>
  return (
    <div className="table-scroll release-cards-scroll">
      <table className="release-cards-table" aria-label="Карточки релиза">
        <thead>
          <tr>
            <th scope="col">карточка</th>
            <th scope="col">название</th>
            <th scope="col">колонка</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((card) => (
            <tr key={card.id}>
              <td className="mono release-card-id">{card.id}</td>
              <td className="release-card-title">{card.title || 'Без названия'}</td>
              <td><span className="release-column">{columnLabel(card.column)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Выбор карточек для скоупа: только Triage/Todo без релиза, из живой доски. */
function ScopePicker({ transport, pending, onAdd }) {
  const [state, setState] = useState({ status: 'loading' })
  const [picked, setPicked] = useState([])

  useEffect(() => {
    let alive = true
    setState({ status: 'loading' })
    transport.board()
      .then((board) => { if (alive) setState({ status: 'ready', candidates: scopeCandidates(board) }) })
      .catch((cause) => {
        if (!alive) return
        setState(isNotConnected(cause)
          ? { status: 'not-connected', message: cause.message }
          : { status: 'error', message: cause?.message ?? String(cause) })
      })
    return () => { alive = false }
  }, [transport])

  const toggle = (id) => setPicked((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]))

  if (state.status === 'loading') return <p className="release-loading" role="status">Загружаю карточки доски…</p>
  if (state.status === 'not-connected') return <p className="field-hint hint-lock"><i className="i i-lock" aria-hidden="true" />не подключено: {state.message}</p>
  if (state.status === 'error') return <p className="field-hint is-danger" role="alert">{state.message}</p>
  if (!state.candidates.length) {
    return <p className="feed-hint">Нет карточек для добавления: в Triage и Todo нет карточек без релиза.</p>
  }
  return (
    <div className="release-picker">
      <ul className="release-candidates" aria-label="Кандидаты в релиз">
        {state.candidates.map((card) => (
          <li key={card.id}>
            <label className="release-candidate" data-tip={'Взять карточку ' + card.id + ' в релиз'}>
              <input type="checkbox" checked={picked.includes(card.id)} onChange={() => toggle(card.id)} />
              <span className="mono release-card-id">{card.id}</span>
              <span className="release-candidate-title">{card.title || 'Без названия'}</span>
              <span className="release-column">{card.columnLabel}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="release-picker-foot">
        <span className="field-hint">выбрано: {picked.length}</span>
        <button data-tip="Добавить выбранные карточки в скоуп релиза"
          className="btn btn-secondary btn-sm"
          type="button"
          disabled={pending || !picked.length}
          onClick={() => onAdd(picked)}
        >
          <i className="i i-plus" aria-hidden="true" />Добавить в релиз
        </button>
      </div>
    </div>
  )
}

/** Скоуп: замок, причина, карточки релиза и набор новых. */
function ReleaseScope({ release, detailState, transport, pending, onAdd }) {
  const [open, setOpen] = useState(false)
  const detail = detailState.detail
  const locked = detail?.scopeLocked ?? null
  const loading = detailState.status === 'loading'
  const terminal = isTerminal(release)
  const add = async (cards) => {
    const ok = await onAdd(cards)
    if (ok) setOpen(false)
  }
  return (
    <section className="release-section" aria-label="Скоуп релиза">
      <div className="release-section-head">
        <h3>Скоуп карточек</h3>
        {locked === null
          ? <span className="metric-sub">{loading ? '…' : 'не подключено'}</span>
          : <span className={'release-flag' + (locked ? ' is-locked' : '')}><i className={'i ' + (locked ? 'i-lock' : 'i-alert')} aria-hidden="true" />{locked ? 'закреплён' : 'не закреплён'}</span>}
        <button data-tip={open ? 'Скрыть карточки, доступные для релиза' : 'Показать карточки, доступные для релиза'}
          className="btn btn-secondary btn-sm"
          type="button"
          disabled={terminal || pending}
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          <i className="i i-plus" aria-hidden="true" />Добавить карточки
        </button>
      </div>
      {locked === false && detail?.scopeReason ? <p className="field-hint">{detail.scopeReason}</p> : null}
      <ScopeCards cards={detail?.cards ?? null} loading={loading} />
      {open ? <ScopePicker transport={transport} pending={pending} onAdd={add} /> : null}
    </section>
  )
}

/** Проверки релиза: последние прогоны и кнопка прогона хостом. */
function ReleaseChecks({ detailState, pending, onRun }) {
  const checks = detailState.detail?.checks ?? null
  const loading = detailState.status === 'loading'
  const summary = checksSummary(checks)
  return (
    <section className="release-section" aria-label="Проверки релиза">
      <div className="release-section-head">
        <h3>Проверки</h3>
        <span className="metric-sub">
          {checks === null ? (loading ? '…' : 'не подключено') : summary.total ? summary.passed + ' ok · ' + summary.failed + ' упало' : 'не запускались'}
        </span>
        <button data-tip="Запустить проверки релиза на хосте" className="btn btn-secondary btn-sm" type="button" onClick={onRun} disabled={pending}>
          <i className="i i-check" aria-hidden="true" />Прогнать
        </button>
      </div>
      {checks === null ? (
        loading
          ? <p className="release-loading" role="status"><i className="i i-refresh" aria-hidden="true" />Загружаю проверки…</p>
          : <p className="field-hint hint-lock"><i className="i i-lock" aria-hidden="true" />не подключено: роут не отдаёт проверки</p>
      ) : checks.length ? (
        <ul className="release-checks">
          {checks.map((check) => (
            <li className={'release-check ' + (check.ok ? 'is-ok' : 'is-fail')} key={check.id ?? check.name}>
              <i className={'i ' + (check.ok ? 'i-check' : 'i-x')} aria-hidden="true" />
              <span className="release-check-name">{check.name}</span>
              <span className="release-check-num">
                {Object.entries(check.numbers).map(([key, value]) => key + ': ' + value).join(' · ')}
              </span>
              <span className="release-check-meta">
                {check.durationSec === null ? null : check.durationSec + ' с'}
                {check.ts ? ' · ' + formatReleaseDate(check.ts) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="feed-hint">Проверки не запускались.</p>}
    </section>
  )
}

/** Блокировка мержей: флаг, причина и обе стороны - блокировка и снятие. */
function ReleaseBlock({ release, reason, onReason, onBlock, onUnblock, pending }) {
  return (
    <section className="release-section" aria-label="Блокировка мержей">
      <div className="release-section-head">
        <h3>Блокировка мержей</h3>
        <span className={'release-flag' + (release.blocked ? ' is-blocked' : '')}>
          <i className={'i ' + (release.blocked ? 'i-lock' : 'i-check')} aria-hidden="true" />
          {release.blocked ? 'заблокированы' : 'открыты'}
        </span>
      </div>
      {release.blocked ? (
        <>
          <div className="notice notice--warning">
            <i className="i i-lock" aria-hidden="true" />
            <span>Мержи заблокированы{release.blockReason ? ': ' + release.blockReason : ''}.</span>
          </div>
          <div className="release-block-form">
            <button data-tip="Снять блокировку мержей в релиз" className="btn btn-secondary btn-sm" type="button" onClick={onUnblock} disabled={pending}>
              <i className="i i-check" aria-hidden="true" />Разблокировать мержи
            </button>
          </div>
        </>
      ) : (
        <div className="release-block-form">
          <input
            className="input"
            type="text"
            value={reason}
            placeholder="Причина блокировки (необязательно)"
            aria-label="Причина блокировки"
            onChange={(event) => onReason(event.target.value)}
          />
          <button data-tip="Заблокировать мержи в релиз с причиной" className="btn btn-secondary btn-sm" type="button" onClick={onBlock} disabled={pending}>
            <i className="i i-lock" aria-hidden="true" />Заблокировать мержи
          </button>
        </div>
      )}
    </section>
  )
}

/** Действия: пуш и отмена идут через подтверждение; завершённый релиз - только чтение. */
function ReleaseActions({ release, pending, onPush, onCancel }) {
  const disabled = isTerminal(release)
  return (
    <div className="release-actions">
      <button data-tip="Отправить ветку релиза, открыть и смержить PR (с подтверждением)" className="btn btn-primary" type="button" onClick={onPush} disabled={pending || disabled}
        title={disabled ? 'Релиз уже ' + statusLabel(release.status) : undefined}>
        <i className="i i-arrow-up" aria-hidden="true" />Залить релиз
      </button>
      <button data-tip="Отменить релиз (с подтверждением)" className="btn btn-ghost-danger" type="button" onClick={onCancel} disabled={pending || disabled}
        title={disabled ? 'Релиз уже ' + statusLabel(release.status) : undefined}>
        <i className="i i-x" aria-hidden="true" />Отменить релиз
      </button>
    </div>
  )
}

function ActionNotice({ notice }) {
  if (!notice) return null
  const tone = notice.tone === 'success' ? 'notice--success'
    : notice.tone === 'warning' ? 'notice--warning'
      : notice.tone === 'danger' ? 'notice--danger'
        : notice.tone === 'info' ? 'notice--info' : ''
  return (
    <div className={'notice ' + tone} role="status">
      <i className={'i ' + (notice.tone === 'success' ? 'i-check' : notice.tone === 'lock' ? 'i-lock' : 'i-alert')} aria-hidden="true" />
      <span><strong>{notice.title}.</strong> {notice.text}</span>
    </div>
  )
}

/** Полоса состояния карточки: загрузка, ошибка с повтором, честное «не подключено». */
function DetailStatus({ detailState, onRetry }) {
  if (detailState.status === 'loading') {
    return <p className="release-loading" role="status"><i className="i i-refresh" aria-hidden="true" />Загружаю карточку релиза…</p>
  }
  if (detailState.status === 'not-connected') {
    return <p className="field-hint hint-lock"><i className="i i-lock" aria-hidden="true" />не подключено: {detailState.error?.message}</p>
  }
  if (detailState.status === 'error') {
    return (
      <div className="notice notice--danger" role="alert">
        <i className="i i-alert" aria-hidden="true" />
        <span>{detailState.error?.message}</span>
        <button data-tip="Повторить загрузку релиза" className="btn btn-secondary btn-sm" type="button" onClick={onRetry}>Повторить</button>
      </div>
    )
  }
  return null
}

/** Карточка релиза: ветки, статус, проверки, блокировка, скоуп, пуш и отмена. */
function ReleasePanel({ release, detailState, transport, handlers }) {
  const detail = detailState.detail
  const shown = detail?.release ?? release
  const active = detail?.active === true || isActiveRelease(shown)
  return (
    <aside className="release-panel" aria-label="Карточка релиза">
      <div className="release-panel-head">
        <h2>Релиз {shown.name}</h2>
        <span className="release-panel-chips">
          {active ? <span className="release-active">активный</span> : null}
          <ReleaseStatusChip status={shown.status} />
        </span>
      </div>
      <p className="release-panel-sub">
        <span className="mono">{shown.id}</span>
        {' · создан ' + formatReleaseDate(shown.createdAt)}
        {' · запушен ' + formatReleaseDate(shown.pushedAt)}
        {shown.prUrl ? <> · <a href={shown.prUrl} target="_blank" rel="noreferrer">ПР</a></> : null}
      </p>
      <DetailStatus detailState={detailState} onRetry={handlers.retry} />
      <ReleaseBranches release={shown} />
      <ReleaseWarnings warnings={handlers.warnings} />
      <ReleaseScope
        release={shown}
        detailState={detailState}
        transport={transport}
        pending={handlers.pending}
        onAdd={handlers.addScope}
      />
      <ReleaseChecks detailState={detailState} pending={handlers.pending} onRun={handlers.runChecks} />
      <ReleaseBlock
        release={shown}
        reason={handlers.blockReason}
        onReason={handlers.setBlockReason}
        onBlock={handlers.block}
        onUnblock={handlers.unblock}
        pending={handlers.pending}
      />
      <ReleaseActions release={shown} pending={handlers.pending} onPush={handlers.push} onCancel={handlers.cancel} />
      <ActionNotice notice={handlers.notice} />
    </aside>
  )
}

/** Подтверждение пуша/отмены: последствия, предупреждения и результат действия. */
function ReleaseConfirm({ request, warnings, action, onConfirm, onClose }) {
  const cancel = request.kind === 'cancel'
  const titleId = 'release-confirm-title'

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && !action.pending) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [action.pending, onClose])

  return (
    <>
      <div className="modal-backdrop" aria-hidden="true" onClick={action.pending ? undefined : onClose} />
      <div className="modal release-confirm" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-head">
          <h2 className="modal-title" id={titleId}>{cancel ? 'Отменить релиз ' : 'Залить релиз '}{request.release.name}?</h2>
        </div>
        <div className="modal-body release-confirm-body">
          <p className="release-confirm-text">
            {cancel
              ? 'Релиз перейдёт в статус cancelled: карточки останутся на доске, ветку и worktree удаляет только владелец.'
              : 'Релизная ветка будет отправлена в origin, затем создастся ПР в целевую ветку. Мерж - по release.autoMergePr или владельцем.'}
          </p>
          {!cancel ? <ReleaseWarnings warnings={warnings} /> : null}
          <ActionNotice notice={action.notice} />
        </div>
        <div className="modal-foot">
          <span className="field-hint">{cancel ? 'Действие меняет статус релиза.' : 'Пуш и ПР меняют внешнее состояние.'}</span>
          <div className="modal-actions">
            <button data-tip="Закрыть без действия" className="btn btn-secondary" type="button" onClick={onClose} disabled={action.pending} autoFocus={cancel}>Закрыть</button>
            <button data-tip="Подтвердить действие релиза"
              className={'btn ' + (cancel ? 'btn-ghost-danger' : 'btn-primary')}
              type="button"
              onClick={onConfirm}
              disabled={action.pending}
              autoFocus={!cancel}
            >
              {action.pending ? 'Выполняю…' : cancel ? 'Отменить релиз' : 'Залить'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

/* ---------- действия экрана ---------- */

/** Скоуп: набор карточек -> releaseScope; true, когда действие прошло. */
async function submitScope(run, current, cards) {
  if (!current || !cards.length) return false
  const result = await run(
    RELEASE_TOOLS.scope,
    { release: current.id, cards },
    (payload) => scopeNotice(parseScopeResult(payload)),
  )
  return !result.error
}

/** Прогон проверок релиза хостом. */
function submitChecks(run, current) {
  if (!current) return
  void run(
    RELEASE_TOOLS.checks,
    { release: current.id },
    (payload) => checksNotice(parseChecksResult(payload)),
  )
}

/** Блокировка мержей с причиной; причина очищается только после успеха. */
async function submitBlock(run, current, reason, onDone) {
  if (!current) return
  const result = await run(
    RELEASE_TOOLS.block,
    { release: current.id, reason: reason.trim() || null },
    (payload) => blockNotice(parseReleaseResult(payload)),
  )
  if (!result.error) onDone()
}

/** Снятие блокировки мержей: причина блока остаётся в событии release_unblock. */
function submitUnblock(run, current) {
  if (!current) return
  void run(
    RELEASE_TOOLS.unblock,
    { release: current.id },
    (payload) => unblockNotice(parseReleaseResult(payload)),
  )
}

/** Подтверждённый пуш или отмена: true, когда транспорт не отказал. */
async function submitConfirm(run, current, confirm) {
  if (!current || !confirm) return false
  const result = confirm.kind === 'push'
    ? await run(RELEASE_TOOLS.push, { release: current.id, confirm: true }, (payload) => pushNotice(parsePushResult(payload)))
    : await run(RELEASE_TOOLS.cancel, { release: current.id, confirm: true }, (payload) => cancelNotice(parseReleaseResult(payload)))
  return !result.error
}

/** Действия экрана: один pending/notice, подтверждение и обновление после ответа. */
function useReleaseCommands({ transport, current, refresh }) {
  const action = useReleaseAction(transport)
  const [confirm, setConfirm] = useState(null)
  const [blockReason, setBlockReason] = useState('')
  const run = useCallback(async (tool, args, interpret) => {
    const result = await action.run(tool, args, interpret)
    if (!result.error) refresh()
    return result
  }, [action.run, refresh])

  const open = (kind) => {
    if (!current) return
    action.reset()
    setConfirm({ kind, release: current })
  }

  return {
    action,
    confirm,
    blockReason,
    setBlockReason,
    addScope: (cards) => submitScope(run, current, cards),
    runChecks: () => submitChecks(run, current),
    block: () => submitBlock(run, current, blockReason, () => setBlockReason('')),
    unblock: () => submitUnblock(run, current),
    confirmAction: async () => {
      const ok = await submitConfirm(run, current, confirm)
      if (ok) setConfirm(null)
      return ok
    },
    openPush: () => open('push'),
    openCancel: () => open('cancel'),
    closeConfirm: () => setConfirm(null),
  }
}

/* ---------- экран ---------- */

/**
 * Экран 5A.4 «Релизы».
 *
 * @param {{transport?: object}} props transport - клиент панели из shell.jsx
 *   (в тестах - фейк; по умолчанию createTransport настоящих роутов).
 */
export function ReleasesScreen({ transport }) {
  const api = useMemo(() => transport ?? createTransport(), [transport])
  const [listState, reloadList] = useReleaseList(api)
  const releases = listState.data ?? listState.lastData ?? []
  const [selectedId, setSelectedId] = useState(null)
  const current = selectedRelease(releases, selectedId)
  const detailState = useReleaseDetail(api, current?.id ?? null)

  const active = activeRelease(releases)
  const detail = detailState.detail?.release.id === current?.id ? detailState.detail : null
  const shown = detail?.release ?? current
  const warnings = releaseWarnings(shown, {
    checks: detail?.checks ?? [],
    scopeLocked: detail?.scopeLocked ?? null,
    scopeReason: detail?.scopeReason ?? null,
    activeOther: active && active.id !== shown?.id ? active : null,
    failedRequired: detail?.failedRequired ?? [],
  })

  const refresh = useCallback(() => {
    reloadList()
    void detailState.reload()
  }, [reloadList, detailState.reload])
  const commands = useReleaseCommands({ transport: api, current: shown, refresh })

  const countLabel = releases.length
    ? releases.length + ' ' + plural(releases.length, ['релиз', 'релиза', 'релизов'])
    : listState.status === 'empty'
      ? '0 релизов'
      : listState.error?.notConnected ? 'не подключено' : '…'
  const kpi = releaseKpi(releases, detail)
  const handlers = {
    warnings,
    pending: commands.action.pending,
    notice: commands.action.notice,
    blockReason: commands.blockReason,
    setBlockReason: commands.setBlockReason,
    retry: detailState.reload,
    addScope: commands.addScope,
    runChecks: commands.runChecks,
    block: commands.block,
    unblock: commands.unblock,
    push: commands.openPush,
    cancel: commands.openCancel,
  }

  return (
    <section className="surface-panel orch-releases" aria-label="Релизы">
      <style>{RELEASES_CSS}</style>
      <style>{STATES_CSS}</style>
      <div className="dash">
        <div className="dash-head">
          <div>
            <h1>Релизы</h1>
            <p className="dash-sub">список релизов и карточка релиза · {countLabel}</p>
          </div>
          <button data-tip="Перезапросить список релизов" className="btn btn-secondary btn-sm" type="button" onClick={reloadList}>
            <i className="i i-refresh" aria-hidden="true" />Обновить
          </button>
        </div>

        <div className="orch-states releases-state">
          <StateView
            state={listState}
            onRetry={reloadList}
            skeleton="table"
            empty={{ title: 'Релизов нет', text: 'Релиз появится, когда оркестратор его создаст.' }}
          >
            {(list) => (
              <>
                <ReleaseKpi kpi={kpi} />
                <div className="release-layout">
                  <ReleaseTable
                    releases={list}
                    selectedId={shown?.id ?? null}
                    activeId={active?.id ?? null}
                    onSelect={setSelectedId}
                  />
                  {shown ? (
                    <ReleasePanel release={shown} detailState={{ ...detailState, detail }} transport={api} handlers={handlers} />
                  ) : null}
                </div>
              </>
            )}
          </StateView>
        </div>
      </div>

      {commands.confirm && shown ? (
        <ReleaseConfirm
          request={commands.confirm}
          warnings={warnings}
          action={commands.action}
          onConfirm={commands.confirmAction}
          onClose={commands.closeConfirm}
        />
      ) : null}
    </section>
  )
}

export const path = '/releases'
export const label = 'Релизы'
export const Component = ReleasesScreen

export default { path, label, Component }
