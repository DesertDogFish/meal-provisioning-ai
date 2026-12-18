// k5770: клиентская половина панели оркестратора (D1) - доска из store, карточка, перенос.
//
// DSH грузит клиентские плагины как lazy-CJS бандл: этот файл регистрирует фабрику в
// window.__ModuleLoader__, а фабрика возвращает cordis-плагин со слотами. Сборки нет:
// React берётся из таблицы модулей (require('react')), JSX не используется.
// Данные - только через хост-роуты /api/orchestrator/* (connection.fetch), без SQL.
window.__ModuleLoader__.load({
  id: '@local/dsh-orchestrator',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const API_BASE = 'api/orchestrator/'
    const POLL_MS = 5000
    const COMMENT_MAX = 2000
    const SOUL_ROLES = ['coder', 'reviewer', 'tester', 'orchestrator']

    /* ---------- чистые функции: этот же namespace отдаётся тестам без DOM ---------- */

    /**
     * Карточки по колонкам в порядке доски.
     * Карточка неизвестной колонки не теряется: она уходит в хвост отдельной колонкой.
     */
    function groupBoard(board) {
      const columns = Array.isArray(board?.columns) ? board.columns : []
      const cards = Array.isArray(board?.cards) ? board.cards : []
      const grouped = columns.map((column) => ({
        id: String(column.id ?? ''),
        title: String(column.title ?? column.id ?? ''),
        wipLimit: column.wipLimit ?? null,
        cards: [],
      }))
      const byId = new Map(grouped.map((column) => [column.id, column]))
      const orphans = new Map()
      for (const card of cards) {
        const column = byId.get(String(card.columnId ?? ''))
        if (column) {
          column.cards.push(card)
          continue
        }
        const id = String(card.columnId ?? '')
        if (!orphans.has(id)) orphans.set(id, { id, title: String(card.column ?? '') || id || 'Без колонки', wipLimit: null, cards: [], orphan: true })
        orphans.get(id).cards.push(card)
      }
      return { columns: [...grouped, ...orphans.values()], total: cards.length }
    }

    /** Одно состояние ресурса экрана S10: offline > error > loading > empty > ready. */
    function resourceState({ loading = false, error = null, offline = false, data = null, empty = false } = {}) {
      if (offline) return 'offline'
      if (error) return 'error'
      if (loading || data === null) return 'loading'
      return empty ? 'empty' : 'ready'
    }

    /** Состояние экрана доски: пустая доска - empty, а не ready. */
    function panelState({ loading = false, error = null, offline = false, board = null } = {}) {
      const empty = Array.isArray(board?.cards) && board.cards.length === 0
      return resourceState({ loading, error, offline, data: board, empty })
    }

    /** Краткая сводка карточки для деталей: null, если карточки нет. */
    function cardSummary(card) {
      if (!card || typeof card !== 'object') return null
      return {
        id: String(card.id ?? ''),
        title: String(card.title ?? card.id ?? ''),
        column: card.column ?? card.columnId ?? '',
        status: card.status ?? '',
        priority: card.priority ?? '',
        agent: card.agent ?? null,
        comments: Array.isArray(card.comments) ? card.comments.length : 0,
        events: Array.isArray(card.events) ? card.events.length : 0,
        updatedAt: card.updatedAt ?? null,
      }
    }

    /** Строка журнала карточки: время (UTC), вид события и причина, если есть. */
    function eventLine(event) {
      const ts = typeof event?.ts === 'string' ? event.ts.slice(0, 16).replace('T', ' ') : '?'
      const reason = event?.reason ? ' · ' + event.reason : ''
      return ts + '  ' + String(event?.kind ?? '?') + reason
    }

    /** Тело переноса: та же валидация, что у роута, чтобы не отправлять заведомый 400. */
    function movePayload(input = {}) {
      const id = typeof input.id === 'string' ? input.id.trim() : ''
      const columnId = typeof input.columnId === 'string' ? input.columnId.trim() : ''
      if (!id) return { ok: false, message: 'id карточки обязателен' }
      if (!columnId) return { ok: false, message: 'колонка обязательна' }
      const body = { id, columnId }
      if (input.confirm === true) body.confirm = true
      return { ok: true, body }
    }

    /** Тело комментария: непустой текст не длиннее лимита App J #15. */
    function commentPayload(input = {}) {
      const id = typeof input.id === 'string' ? input.id.trim() : ''
      const content = typeof input.content === 'string' ? input.content.trim() : ''
      if (!id) return { ok: false, message: 'id карточки обязателен' }
      if (!content) return { ok: false, message: 'комментарий пуст' }
      if (content.length > COMMENT_MAX) return { ok: false, message: 'комментарий длиннее ' + COMMENT_MAX + ' символов' }
      return { ok: true, body: { id, content } }
    }

    /** Тело сохранения описания: id обязателен, note - строка (пустая очищает описание). */
    function notePayload(input = {}) {
      const id = typeof input.id === 'string' ? input.id.trim() : ''
      const note = typeof input.note === 'string' ? input.note : null
      if (!id) return { ok: false, message: 'id карточки обязателен' }
      if (note === null) return { ok: false, message: 'описание должно быть строкой' }
      return { ok: true, body: { id, patch: { note } } }
    }

    /** Тело подтверждения прочтения: карточка и комментарий обязательны. */
    function ackPayload(input = {}) {
      const id = typeof input.id === 'string' ? input.id.trim() : ''
      const commentId = typeof input.commentId === 'string' ? input.commentId.trim() : ''
      if (!id) return { ok: false, message: 'id карточки обязателен' }
      if (!commentId) return { ok: false, message: 'id комментария обязателен' }
      return { ok: true, body: { id, commentId } }
    }

    /** Тело события флоу: decision уходит только булевым (на owner-этапе решает оркестратор). */
    function flowPayload(input = {}) {
      const card = typeof input.card === 'string' ? input.card.trim() : ''
      const event = typeof input.event === 'string' ? input.event.trim() : ''
      if (!card) return { ok: false, message: 'id карточки обязателен' }
      if (!event) return { ok: false, message: 'событие этапа обязательно' }
      const body = { card, event }
      if (input.decision === true || input.decision === false) body.decision = input.decision
      return { ok: true, body }
    }

    /** Решение на owner-этапе: вперёд - true, возврат - false; на auto-этапе решения нет. */
    function flowDecision(owner, event) {
      if (!owner) return undefined
      return event === 'return' ? false : true
    }

    /** Отказ флоу из ответа роута или из ошибки запроса: reason, этап и проверки этапа. */
    function flowRefusal(value) {
      const source = value?.details ?? value
      if (!source || source.ok !== false) return null
      return {
        reason: String(source.reason ?? 'отказ флоу'),
        state: source.state ?? null,
        checks: Array.isArray(source.checks) ? source.checks : [],
      }
    }

    /** Прочтение комментария: обязателен ли ack, сколько уже прочитало и подтвердил ли текущий агент. */
    function commentAck(comment, agent = 'user') {
      const acks = Array.isArray(comment?.acks) ? comment.acks : []
      return {
        required: comment?.requiresAck === true,
        acked: acks.some((item) => item?.agent === agent),
        count: acks.length,
      }
    }

    /** Маркер секрета в дереве настроек: { set } вместо значения (§6.8). */
    const isSecretMarker = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).length === 1 && typeof value.set === 'boolean'

    /** Разделы настроек: ключи дерева по первому сегменту, ключи без точки - «прочее». */
    function settingSections(tree) {
      const sections = []
      const byId = new Map()
      const push = (key, value) => {
        const id = key.includes('.') ? key.split('.')[0] : 'прочее'
        if (!byId.has(id)) {
          byId.set(id, { id, entries: [] })
          sections.push(byId.get(id))
        }
        byId.get(id).entries.push({ key, value })
      }
      const walk = (node, prefix) => {
        for (const [name, value] of Object.entries(node ?? {})) {
          const key = prefix ? prefix + '.' + name : name
          if (!isSecretMarker(value) && value !== null && typeof value === 'object' && !Array.isArray(value)) walk(value, key)
          else push(key, value)
        }
      }
      walk(tree, '')
      return sections
    }

    /** Значение настройки в поле ввода: секрет - пустое поле, остальное - строка или JSON. */
    function settingInput(value) {
      if (isSecretMarker(value)) return ''
      return typeof value === 'string' ? value : JSON.stringify(value)
    }

    /**
     * Тело смены настройки с inline-валидацией: тип берётся из текущего значения,
     * так мусор в поле не уходит на сервер. Секрет - непустая строка.
     */
    function settingPayload(key, text, current) {
      const name = typeof key === 'string' ? key.trim() : ''
      if (!name) return { ok: false, message: 'ключ настройки обязателен' }
      const raw = typeof text === 'string' ? text : ''
      const fail = (message) => ({ ok: false, message })
      if (isSecretMarker(current)) {
        return raw.trim() ? { ok: true, body: { key: name, value: raw } } : fail('секрет: значение обязательно')
      }
      if (typeof current === 'boolean') {
        if (raw === 'true' || raw === 'false') return { ok: true, body: { key: name, value: raw === 'true' } }
        return fail('ожидается true или false')
      }
      if (typeof current === 'number') {
        const value = Number(raw)
        return raw.trim() && Number.isFinite(value) ? { ok: true, body: { key: name, value } } : fail('ожидается число')
      }
      if (Array.isArray(current) || (current !== null && typeof current === 'object')) {
        let value
        try { value = JSON.parse(raw) } catch { return fail('ожидается JSON') }
        const sameShape = Array.isArray(current)
          ? Array.isArray(value)
          : value !== null && typeof value === 'object' && !Array.isArray(value)
        return sameShape
          ? { ok: true, body: { key: name, value } }
          : fail(Array.isArray(current) ? 'ожидается JSON-массив' : 'ожидается JSON-объект')
      }
      return { ok: true, body: { key: name, value: raw } }
    }

    /** Тело сохранения текста Соула: роль и строка (пустая очищает) обязательны. */
    function soulSetPayload({ role, text } = {}) {
      const roleValue = typeof role === 'string' ? role.trim() : ''
      if (!roleValue) return { ok: false, message: 'роль обязательна' }
      if (typeof text !== 'string') return { ok: false, message: 'текст должен быть строкой' }
      return { ok: true, body: { role: roleValue, text } }
    }

    /** Тело вставки оркестратора: роль и непустой текст; пустая инструкция не отправляется. */
    function soulInsertPayload({ role, text, ownerInstruction } = {}) {
      const roleValue = typeof role === 'string' ? role.trim() : ''
      const textValue = typeof text === 'string' ? text.trim() : ''
      if (!roleValue) return { ok: false, message: 'роль обязательна' }
      if (!textValue) return { ok: false, message: 'текст вставки пуст' }
      const body = { role: roleValue, text: textValue }
      const instruction = typeof ownerInstruction === 'string' ? ownerInstruction.trim() : ''
      if (instruction) body.ownerInstruction = instruction
      return { ok: true, body }
    }

    /** Тело отката версии: роль и целое от 1. */
    function soulRestorePayload({ role, version } = {}) {
      const roleValue = typeof role === 'string' ? role.trim() : ''
      const versionValue = Number(version)
      if (!roleValue) return { ok: false, message: 'роль обязательна' }
      if (!Number.isInteger(versionValue) || versionValue < 1) return { ok: false, message: 'версия - целое от 1' }
      return { ok: true, body: { role: roleValue, version: versionValue } }
    }

    /** Строка версии Соула: номер, автор и время (UTC, до минут). */
    function soulVersionLine(version) {
      const ts = typeof version?.changedAt === 'string' ? version.changedAt.slice(0, 16).replace('T', ' ') : ''
      return 'v' + String(version?.version ?? '?') + ' · ' + String(version?.changedBy ?? '?') + ' · ' + ts
    }

    /* ---------- транспорт: только хост-роуты плагина ---------- */

    /** Рабочий каталог проекта из снимка воркспейсов: комната панели не привязана к сессии. */
    function pickWorkspaceId(snapshot, sessionId) {
      const items = Array.isArray(snapshot?.items) ? snapshot.items : []
      if (sessionId) {
        const bySession = items.find((item) => Array.isArray(item?.sessionIds) && item.sessionIds.includes(sessionId))
        if (bySession) return String(bySession.workspaceId ?? '')
      }
      return items.length === 1 ? String(items[0]?.workspaceId ?? '') : ''
    }

    /** GET/POST к роутам панели; отказ сервера - Error с code из конверта. */
    async function request(path, { method = 'GET', body, workspaceId } = {}) {
      const suffix = workspaceId ? (path.includes('?') ? '&' : '?') + 'workspaceId=' + encodeURIComponent(workspaceId) : ''
      const url = new URL(API_BASE + path + suffix, document.baseURI)
      const init = { method, credentials: 'same-origin', headers: { accept: 'application/json' } }
      if (body !== undefined) {
        init.headers['content-type'] = 'application/json'
        init.body = JSON.stringify(body)
      }
      const response = await fetch(url.href, init)
      const value = await response.json().catch(() => null)
      if (!response.ok || value?.ok === false) {
        const error = new Error(value?.message ?? value?.reason ?? 'HTTP ' + response.status)
        error.code = value?.code ?? (typeof value?.reason === 'string' ? value.reason.split(':')[0] : 'HTTP_' + response.status)
        error.details = value
        throw error
      }
      return value
    }

    /** Браузер точно offline или сеть не дала ответа: это offline, а не ошибка сервера. */
    function isOfflineError(error) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
      return error instanceof TypeError
    }

    const browserOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

    /** Текст отказа для пользователя: нет связи - это про связь, а не про сервер. */
    function errorMessage(error) {
      return isOfflineError(error) ? 'Нет связи с плагином' : (error?.message ?? String(error))
    }

    /* ---------- стили: только свои классы, цвета - токены темы DSH ---------- */

    const STYLE = [
      '.orch-panel{display:flex;flex-direction:column;gap:10px;height:100%;min-height:0;padding:12px;box-sizing:border-box;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;overflow:auto}',
      '.orch-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.orch-head h1{margin:0;font-size:16px;font-weight:600;flex:1}',
      '.orch-meta{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-variant-numeric:tabular-nums}',
      '.orch-button{font:inherit;font-size:12px;line-height:18px;padding:4px 10px;border-radius:var(--dsw-radius-md,8px);border:.5px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}',
      '@media (hover:hover){.orch-button:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}}',
      '.orch-button:disabled{opacity:.5;cursor:default}',
      '.orch-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.orch-banner{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2)}',
      '.orch-banner-error{border-color:var(--dsw-alias-state-error-primary)}',
      '.orch-toast{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:var(--dsw-radius-md,8px);border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}',
      '.orch-toast span{flex:1;overflow-wrap:anywhere}',
      '.orch-board{display:flex;gap:10px;align-items:flex-start;overflow-x:auto;padding-bottom:6px;min-height:120px}',
      '.orch-column{flex:none;width:250px;max-height:55vh;display:flex;flex-direction:column;gap:6px;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1);padding:8px}',
      '.orch-column[data-orphan=true]{border-style:dashed}',
      '.orch-column-head{display:flex;align-items:center;gap:6px}',
      '.orch-column-head h2{margin:0;font-size:13px;font-weight:600;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.orch-count{min-width:18px;padding:0 6px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);text-align:center;font-variant-numeric:tabular-nums}',
      '.orch-cards{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;overflow:auto}',
      '.orch-card{width:100%;text-align:left;font:inherit;display:flex;flex-direction:column;gap:2px;padding:7px 9px;border-radius:var(--dsw-radius-md,8px);border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:inherit;cursor:pointer}',
      '.orch-card[data-selected=true]{border-color:var(--dsw-alias-brand-primary)}',
      '.orch-card:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.orch-card-title{font-weight:500;overflow-wrap:anywhere}',
      '.orch-card-meta,.orch-muted{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:12px}',
      '.orch-detail{display:flex;flex-direction:column;gap:8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1);padding:10px}',
      '.orch-detail-head{display:flex;align-items:center;gap:8px}',
      '.orch-detail-head h2{margin:0;font-size:14px;font-weight:600;flex:1;overflow-wrap:anywhere}',
      '.orch-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:6px;margin:0}',
      '.orch-field dt{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));font-size:11px;text-transform:uppercase;letter-spacing:.04em}',
      '.orch-field dd{margin:0;overflow-wrap:anywhere}',
      '.orch-note-editor{display:flex;flex-direction:column;gap:6px}',
      '.orch-note-area{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);padding:6px 8px;resize:vertical;min-height:80px}',
      '.orch-note-actions{display:flex;align-items:center;gap:8px}',
      '.orch-note-actions .orch-muted{margin-right:auto}',
      '.orch-dirty{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-label-secondary))}',
      '.orch-flow{display:flex;flex-direction:column;gap:6px}',
      '.orch-flow-actions{display:flex;flex-wrap:wrap;gap:6px}',
      '.orch-checks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px;font-size:12px}',
      '.orch-check-ok{color:var(--dsw-alias-state-success-primary,var(--dsw-alias-label-secondary))}',
      '.orch-check-fail{color:var(--dsw-alias-state-error-primary)}',
      '.orch-badge{display:inline-block;padding:0 6px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);font-size:11px;line-height:18px}',
      '.orch-comment-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
      '.orch-move,.orch-comment{display:flex;gap:6px;align-items:flex-start;flex-wrap:wrap}',
      '.orch-move select,.orch-comment textarea{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);padding:5px 7px}',
      '.orch-comment textarea{flex:1;min-width:160px;resize:vertical}',
      '.orch-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:180px;overflow:auto}',
      '.orch-list li{overflow-wrap:anywhere}',
      '.orch-events li{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}',
      '.orch-detail h3{margin:4px 0 0;font-size:12px;font-weight:600}',
      '.orch-tabs{display:flex;gap:4px}',
      '.orch-tabs [aria-selected=true]{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}',
      '.orch-settings{display:flex;flex-direction:column;gap:8px}',
      '.orch-setting{display:flex;flex-direction:column;gap:4px;padding:6px 0;border-top:.5px solid var(--dsw-alias-border-l1)}',
      '.orch-setting-head{display:flex;align-items:center;gap:6px}',
      '.orch-setting-key{flex:1;font-size:11px;overflow-wrap:anywhere}',
      '.orch-setting-edit{display:flex;gap:6px;align-items:flex-start}',
      '.orch-input{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);padding:5px 7px;flex:1;min-width:120px;resize:vertical}',
      '.orch-invalid{color:var(--dsw-alias-state-error-primary);font-size:12px}',
      '.orch-skeleton,.orch-empty{padding:20px;text-align:center;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));border:.5px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px)}',
    ].join('\n')

    /* ---------- данные: доска с поллингом и действия карточки ---------- */

    /**
     * Доска: загрузка, поллинг 5 с цепочкой setTimeout, offline и ошибка.
     * В полёте всегда один запрос: повторный вызов не наслаивается, а просит ещё один после ответа.
     */
    function useBoardFeed(workspaceId) {
      const [board, setBoard] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [error, setError] = React.useState(null)
      const [offline, setOffline] = React.useState(browserOffline())
      const busyRef = React.useRef(false)
      const stoppedRef = React.useRef(false)
      const timerRef = React.useRef(undefined)
      const inflightRef = React.useRef(null)
      const queuedRef = React.useRef(false)
      const workspaceRef = React.useRef(workspaceId)
      const loadRef = React.useRef(null)
      workspaceRef.current = workspaceId

      const load = React.useCallback(() => {
        if (inflightRef.current) {
          queuedRef.current = true
          return inflightRef.current
        }
        if (busyRef.current) return Promise.resolve(null)
        const run = (async () => {
          try {
            const value = await request('board', { workspaceId })
            if (stoppedRef.current || workspaceRef.current !== workspaceId) return null
            setBoard(value)
            setError(null)
            setOffline(false)
            return value
          } catch (reason) {
            if (stoppedRef.current || workspaceRef.current !== workspaceId) return null
            if (isOfflineError(reason)) setOffline(true)
            else setError(reason.message)
            return null
          } finally {
            if (!stoppedRef.current) setLoading(false)
          }
        })()
        inflightRef.current = run
        void run.finally(() => {
          inflightRef.current = null
          const again = queuedRef.current
          queuedRef.current = false
          if (again && !stoppedRef.current) void loadRef.current?.()
        })
        return run
      }, [workspaceId])
      loadRef.current = load

      React.useEffect(() => {
        stoppedRef.current = false
        let cancelled = false
        const loop = async () => {
          await load()
          if (!cancelled) timerRef.current = setTimeout(loop, POLL_MS)
        }
        loop()
        const online = () => { void load() }
        const offlineHandler = () => setOffline(true)
        window.addEventListener('online', online)
        window.addEventListener('offline', offlineHandler)
        return () => {
          cancelled = true
          stoppedRef.current = true
          queuedRef.current = false
          clearTimeout(timerRef.current)
          window.removeEventListener('online', online)
          window.removeEventListener('offline', offlineHandler)
        }
      }, [load])

      return { board, loading, error, offline, load, busyRef }
    }

    /** Карточка и её действия: открытие, перенос, комментарий, подтверждение Done. */
    function useCardActions(loadBoard, busyRef, workspaceId) {
      const [selected, setSelected] = React.useState(null)
      const [card, setCard] = React.useState(null)
      const [cardError, setCardError] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [toast, setToast] = React.useState(null)
      const [columnId, setColumnId] = React.useState('')
      const [comment, setComment] = React.useState('')
      const [confirm, setConfirm] = React.useState(false)
      const [note, setNote] = React.useState('')
      const [savedNote, setSavedNote] = React.useState('')
      const [flowError, setFlowError] = React.useState(null)

      /** Чтение карточки: при сбое детали не висят в загрузке - ошибка (нет данных) или тост поверх открытой. */
      const fetchCard = React.useCallback(async (id) => {
        try {
          const value = await request('card?id=' + encodeURIComponent(id), { workspaceId })
          setCard(value)
          setColumnId(value.columnId ?? '')
          setNote(value.note ?? '')
          setSavedNote(value.note ?? '')
          setFlowError(null)
          setCardError(null)
          return value
        } catch (reason) {
          const message = errorMessage(reason)
          setCardError(message)
          setToast(message)
          return null
        }
      }, [workspaceId])

      const open = React.useCallback((id) => {
        setSelected(id)
        setConfirm(false)
        setCardError(null)
        setFlowError(null)
        setNote('')
        setSavedNote('')
        setCard((current) => (current?.id === id ? current : null))
        return fetchCard(id)
      }, [fetchCard])

      /** Повтор чтения открытой карточки после ошибки (S10: error с повтором). */
      const retry = () => (selected ? open(selected) : Promise.resolve(null))

      /** Выбор колонки сбрасывает подтверждение Done: оно относится к прежней цели. */
      const changeColumn = (id) => {
        setColumnId(id)
        setConfirm(false)
      }

      const mutate = async (path, body) => {
        busyRef.current = true
        setBusy(true)
        try {
          return await request(path, { method: 'POST', body, workspaceId })
        } finally {
          busyRef.current = false
          setBusy(false)
        }
      }

      /** После мутации: доска и карточка перечитываются, открытая карточка не мигает загрузкой. */
      const refresh = (id) => Promise.all([loadBoard(), fetchCard(id)])

      const move = async () => {
        if (!card) return
        const payload = movePayload({ id: card.id, columnId, confirm })
        if (!payload.ok) { setToast(payload.message); return }
        try {
          const value = await mutate('card/move', payload.body)
          setConfirm(false)
          setToast('Карточка в колонке «' + value.card.column + '»')
          await refresh(card.id)
        } catch (reason) {
          if (reason.code === 'CONFIRM_REQUIRED') {
            setConfirm(true)
            setToast('Перенос в Done: нажмите «Подтвердить перенос»')
          } else setToast(errorMessage(reason))
        }
      }

      const send = async () => {
        if (!card) return
        const payload = commentPayload({ id: card.id, content: comment })
        if (!payload.ok) { setToast(payload.message); return }
        try {
          await mutate('card/comment', payload.body)
          setComment('')
          setToast('Комментарий добавлен')
          await refresh(card.id)
        } catch (reason) {
          setToast(errorMessage(reason))
        }
      }

      /** Явное сохранение описания: только по кнопке, грязная правка уходит одним patch. */
      const saveNote = async () => {
        if (!card || note === savedNote) return
        const payload = notePayload({ id: card.id, note })
        if (!payload.ok) { setToast(payload.message); return }
        try {
          await mutate('card/change', payload.body)
          setSavedNote(note)
          setToast('Описание сохранено')
          await refresh(card.id)
        } catch (reason) {
          setToast(errorMessage(reason))
        }
      }

      /** Подтверждение прочтения обязательного комментария. */
      const ackComment = async (commentId) => {
        if (!card) return
        const payload = ackPayload({ id: card.id, commentId })
        if (!payload.ok) { setToast(payload.message); return }
        try {
          await mutate('card/ack', payload.body)
          setToast('Прочтение подтверждено')
          await refresh(card.id)
        } catch (reason) {
          setToast(errorMessage(reason))
        }
      }

      /** Переход этапа: отказ флоу показывается причиной и проверками, а не только тостом. */
      const runFlow = async (event) => {
        if (!card) return
        const decision = flowDecision(card.flow?.owner === true, event)
        const payload = flowPayload({ card: card.id, event, decision })
        if (!payload.ok) { setToast(payload.message); return }
        setFlowError(null)
        try {
          const value = await mutate('flow/event', payload.body)
          setToast(value?.from && value?.to ? 'Этап: ' + value.from + ' → ' + value.to : 'Этап изменён')
          await refresh(card.id)
        } catch (reason) {
          const refusal = flowRefusal(reason)
          if (refusal) setFlowError(refusal)
          setToast(errorMessage(reason))
        }
      }

      const close = () => {
        setSelected(null)
        setCard(null)
        setCardError(null)
        setConfirm(false)
        setNote('')
        setSavedNote('')
        setFlowError(null)
      }

      return {
        selected, card, cardError, busy, toast, columnId, comment, confirm, note, noteDirty: note !== savedNote,
        flowError, setToast, changeColumn, setComment, setNote, open, retry, move, send, saveNote, ackComment, runFlow, close,
      }
    }

    /**
     * Загрузка ресурса с сохранением последнего успеха: offline не ошибка, а отдельное состояние.
     * deps - ключи запроса: при их смене loader пересоздаётся и запрос повторяется.
     */
    function useResource(loader, deps) {
      const [state, setState] = React.useState({ data: null, loading: true, error: null, offline: false })
      const load = React.useCallback(async () => {
        setState((current) => ({ ...current, loading: true, error: null }))
        try {
          const data = await loader()
          setState({ data, loading: false, error: null, offline: false })
          return data
        } catch (reason) {
          const offline = isOfflineError(reason)
          setState((current) => ({
            data: current.data, loading: false, offline, error: offline ? null : errorMessage(reason),
          }))
          return null
        }
      }, deps)
      React.useEffect(() => { void load() }, [load])
      return { ...state, load }
    }

    /* ---------- компоненты ---------- */

    /** Иконка боковой панели: доска с колонками. */
    function NavIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      },
      h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 1.5 }),
      h('path', { d: 'M2 6h12M6 6v7.5M10 6v7.5' }),
      )
    }

    /** Состояния S10 без данных: загрузка, пусто и ошибка с повтором (есть данные - ошибка идёт полосой). */
    function StateBlock({
      state, error, onRetry, loadingText = 'Загрузка доски…', emptyText = 'Доска пуста',
    }) {
      if (state === 'loading') return h('div', { className: 'orch-skeleton', role: 'status', 'aria-busy': 'true' }, loadingText)
      if (state === 'empty') return h('div', { className: 'orch-empty', role: 'status' }, emptyText)
      if (state === 'error') {
        return h('div', { className: 'orch-empty', role: 'alert' },
          h('div', null, error ?? 'Доска не загрузилась'),
          h('button', { type: 'button', className: 'orch-button', onClick: onRetry }, 'Повторить'),
        )
      }
      return null
    }

    /** Шапка панели: имя, переключатель разделов, счётчик и ручное обновление. */
    function PanelHeader({ total, onRefresh, busy, tab, onTab }) {
      const tabButton = (id, title) => h('button', {
        type: 'button', className: 'orch-button', role: 'tab',
        'aria-selected': tab === id, onClick: () => onTab(id),
      }, title)
      return h('header', { className: 'orch-head' },
        h('h1', null, 'Оркестратор'),
        h('div', { className: 'orch-tabs', role: 'tablist' }, tabButton('board', 'Доска'), tabButton('settings', 'Настройки')),
        h('span', { className: 'orch-meta' }, total + ' карточек'),
        onRefresh ? h('button', { type: 'button', className: 'orch-button', onClick: onRefresh, disabled: busy }, 'Обновить') : null,
      )
    }

    /** Ошибка загрузки доски с повтором. */
    function ErrorBanner({ message, onRetry }) {
      return h('div', { className: 'orch-banner orch-banner-error', role: 'alert' },
        h('span', null, message),
        h('button', { type: 'button', className: 'orch-button', onClick: onRetry }, 'Повторить'),
      )
    }

    /** Последнее действие панели: успех или отказ сервера. */
    function Toast({ message, onClose }) {
      return h('div', { className: 'orch-toast', role: 'status' },
        h('span', null, message),
        h('button', { type: 'button', className: 'orch-button', onClick: onClose, 'aria-label': 'Скрыть сообщение' }, '×'),
      )
    }

    /** Одна карточка в колонке - кнопка открытия деталей. */
    function CardButton({ card, selected, onOpen }) {
      const meta = [card.id, card.status, card.agent ? '@' + card.agent : null].filter(Boolean).join(' · ')
      return h('li', null,
        h('button', {
          type: 'button', className: 'orch-card', 'data-selected': selected === card.id, onClick: () => onOpen(card.id),
        },
        h('span', { className: 'orch-card-title' }, card.title ?? card.id),
        meta ? h('span', { className: 'orch-card-meta' }, meta) : null,
        ),
      )
    }

    /** Колонка доски: заголовок, счётчик, лимит WIP и карточки. */
    function Column({ column, selected, onOpen }) {
      return h('section', { className: 'orch-column', 'data-orphan': column.orphan === true, 'aria-label': column.title },
        h('header', { className: 'orch-column-head' },
          h('h2', { title: column.title }, column.title),
          h('span', { className: 'orch-count' }, column.cards.length),
          column.wipLimit === null || column.wipLimit === undefined ? null : h('span', { className: 'orch-muted' }, '/ ' + column.wipLimit),
        ),
        column.cards.length === 0
          ? h('p', { className: 'orch-muted' }, 'Пусто')
          : h('ul', { className: 'orch-cards' }, column.cards.map((card) => h(CardButton, { key: card.id, card, selected, onOpen }))),
      )
    }

    /** Доска: все колонки в порядке, который дал groupBoard. */
    function BoardView({ grouped, selected, onOpen }) {
      return h('div', { className: 'orch-board', 'aria-label': 'Доска' },
        grouped.columns.map((column) => h(Column, { key: column.id || column.title, column, selected, onOpen })),
      )
    }

    /** Поле карточки в списке «ключ - значение». */
    function Field({ label, value }) {
      const text = value === null || value === undefined || value === '' ? '—' : String(value)
      return h('div', { className: 'orch-field' }, h('dt', null, label), h('dd', null, text))
    }

    /** Подпись кнопки перехода флоу: канон O.3 по-русски, неизвестное событие - как есть. */
    const FLOW_LABELS = {
      start: 'Начать', submit: 'Отправить', accept: 'Принять', approve: 'Одобрить',
      pass: 'Проверки пройдены', complete: 'Завершить', return: 'Вернуть',
    }
    const flowLabel = (event) => FLOW_LABELS[event] ?? event

    /** Детали карточки: описание с явным Save, этап флоу, перенос, комментарий, история и события. */
    function CardDetail({ card = {}, columns = [], actions = {}, offline = false }) {
      const { summary, full, error } = card
      const {
        busy, columnId, comment, confirm, flowError, note, noteDirty,
        changeColumn, setComment, setNote, move, send, saveNote, ackComment, runFlow, retry, close,
      } = actions
      const head = h('header', { className: 'orch-detail-head' },
        h('h2', null, summary ? summary.id + ' · ' + summary.title : 'Карточка'),
        h('button', { type: 'button', className: 'orch-button', onClick: close, 'aria-label': 'Закрыть карточку' }, '×'),
      )
      if (error && !full) {
        return h('section', { className: 'orch-detail', role: 'alert' }, head, error,
          h('button', { type: 'button', className: 'orch-button', onClick: retry }, 'Повторить'))
      }
      if (!full || !summary) return h('section', { className: 'orch-detail', 'aria-busy': 'true' }, head, 'Загрузка карточки…')
      const comments = Array.isArray(full.comments) ? full.comments : []
      const events = Array.isArray(full.events) ? full.events : []
      const flow = full.flow && typeof full.flow === 'object' ? full.flow : null
      const transitions = Array.isArray(flow?.transitions) ? flow.transitions : []
      return h('section', { className: 'orch-detail', 'aria-label': 'Карточка ' + summary.id },
        head,
        h('dl', { className: 'orch-fields' },
          h(Field, { label: 'Колонка', value: summary.column }),
          h(Field, { label: 'Статус', value: summary.status }),
          h(Field, { label: 'Приоритет', value: summary.priority }),
          h(Field, { label: 'Агент', value: summary.agent }),
        ),
        h('div', { className: 'orch-note-editor' },
          h('label', { className: 'orch-muted', htmlFor: 'orch-note' }, 'Описание'),
          h('textarea', {
            id: 'orch-note', className: 'orch-note-area', value: note, rows: 5,
            onChange: (event) => setNote(event.target.value),
            disabled: busy || offline, 'aria-label': 'Описание карточки',
          }),
          h('div', { className: 'orch-note-actions' },
            h('span', { className: noteDirty ? 'orch-muted orch-dirty' : 'orch-muted', role: 'status' },
              noteDirty ? '● Не сохранено' : 'Сохранено'),
            h('button', {
              type: 'button', className: 'orch-button', onClick: saveNote, disabled: busy || offline || !noteDirty,
            }, 'Сохранить'),
          ),
        ),
        flow ? h('div', { className: 'orch-flow' },
          h('h3', null, 'Этап: ' + flow.stage + (flow.owner ? ' · решает оркестратор' : '')),
          transitions.length === 0
            ? h('p', { className: 'orch-muted' }, 'Переходов нет')
            : h('div', { className: 'orch-flow-actions' }, transitions.map((event) => h('button', {
              key: event, type: 'button', className: 'orch-button', disabled: busy || offline, onClick: () => runFlow(event),
            }, flowLabel(event)))),
          flowError ? h('div', { className: 'orch-banner orch-banner-error', role: 'alert' },
            h('span', null, flowError.reason),
            flowError.checks.length === 0 ? null : h('ul', { className: 'orch-checks' }, flowError.checks.map((check) => h('li', {
              key: check.id, className: check.ok ? 'orch-check-ok' : 'orch-check-fail',
            }, (check.ok ? '✓ ' : '✗ ') + check.id + (check.detail ? ' · ' + check.detail : '')))),
          ) : null,
        ) : null,
        h('div', { className: 'orch-move' },
          h('select', {
            value: columnId, onChange: (event) => changeColumn(event.target.value), disabled: busy || offline, 'aria-label': 'Колонка переноса',
          }, columns.map((column) => h('option', { key: column.id, value: column.id }, column.title))),
          h('button', { type: 'button', className: 'orch-button', onClick: move, disabled: busy || offline },
            confirm ? 'Подтвердить перенос' : 'Перенести'),
        ),
        h('div', { className: 'orch-comment' },
          h('textarea', {
            value: comment, onChange: (event) => setComment(event.target.value), placeholder: 'Комментарий',
            rows: 3, maxLength: COMMENT_MAX, disabled: busy || offline, 'aria-label': 'Комментарий',
          }),
          h('button', { type: 'button', className: 'orch-button', onClick: send, disabled: busy || offline || comment.trim() === '' }, 'Комментировать'),
        ),
        h('h3', null, 'Комментарии (' + comments.length + ')'),
        comments.length === 0
          ? h('p', { className: 'orch-muted' }, 'Комментариев нет')
          : h('ul', { className: 'orch-list' }, comments.map((item) => {
            const ack = commentAck(item)
            return h('li', { key: item.id },
              h('div', { className: 'orch-comment-line' },
                h('strong', null, item.author ?? '?'),
                ack.required ? h('span', { className: 'orch-badge' }, 'обязательный') : null,
                ack.required ? h('span', { className: 'orch-muted' }, 'прочитано ' + ack.count) : null,
              ),
              h('div', null, item.text),
              ack.required
                ? (ack.acked
                  ? h('span', { className: 'orch-muted' }, '✓ Прочтение подтверждено')
                  : h('button', {
                    type: 'button', className: 'orch-button', disabled: busy || offline, onClick: () => ackComment(item.id),
                  }, 'Подтвердить прочтение'))
                : null,
            )
          })),
        h('h3', null, 'События (' + events.length + ')'),
        events.length === 0
          ? h('p', { className: 'orch-muted' }, 'Событий нет')
          : h('ul', { className: 'orch-list orch-events' }, events.map((event) => h('li', { key: event.id }, eventLine(event)))),
      )
    }

    /** Строка настройки: поле по типу значения, inline-ошибка и сохранение только валидного. */
    function SettingRow({ entry, onSave, offline, notify }) {
      const [text, setText] = React.useState(() => settingInput(entry.value))
      const [busy, setBusy] = React.useState(false)
      const payload = settingPayload(entry.key, text, entry.value)
      const secret = isSecretMarker(entry.value)
      const save = async () => {
        if (!payload.ok) { notify(payload.message); return }
        setBusy(true)
        try {
          if (await onSave(payload.body) && secret) setText('')
        } finally {
          setBusy(false)
        }
      }
      const control = typeof entry.value === 'boolean'
        ? h('select', {
          className: 'orch-input', value: text, disabled: busy || offline, 'aria-label': 'Значение ' + entry.key,
          onChange: (event) => setText(event.target.value),
        }, h('option', { value: 'true' }, 'true'), h('option', { value: 'false' }, 'false'))
        : h('textarea', {
          className: 'orch-input', value: text, rows: settingInput(entry.value).length > 60 ? 4 : 1,
          disabled: busy || offline, 'aria-label': 'Значение ' + entry.key,
          placeholder: secret ? (entry.value.set ? 'Задан - введите новое значение' : 'Не задан') : '',
          onChange: (event) => setText(event.target.value),
        })
      return h('div', { className: 'orch-setting' },
        h('div', { className: 'orch-setting-head' },
          h('code', { className: 'orch-setting-key' }, entry.key),
          secret ? h('span', { className: 'orch-badge' }, entry.value.set ? 'задан' : 'не задан') : null,
        ),
        h('div', { className: 'orch-setting-edit' },
          control,
          h('button', { type: 'button', className: 'orch-button', disabled: busy || offline, onClick: save },
            busy ? 'Сохраняем…' : 'Сохранить'),
        ),
        payload.ok ? null : h('span', { className: 'orch-invalid', role: 'status' }, payload.message),
      )
    }

    /** Редактор Соула: текст владельца, вставка оркестратора и история версий с откатом. */
    function SoulEditor({ workspaceId, role, onRole, soul, offline, notify }) {
      const [text, setText] = React.useState('')
      const [insertion, setInsertion] = React.useState('')
      const [instruction, setInstruction] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      React.useEffect(() => { setText(soul.data?.soul ?? '') }, [soul.data])
      const run = async (payload, path, done) => {
        if (!payload.ok) { notify(payload.message); return }
        setBusy(true)
        try {
          await request(path, { method: 'POST', body: payload.body, workspaceId })
          notify(done)
          setInsertion('')
          await soul.load()
        } catch (reason) {
          notify(errorMessage(reason))
        } finally {
          setBusy(false)
        }
      }
      const versions = Array.isArray(soul.data?.versions) ? soul.data.versions : []
      const insertions = Array.isArray(soul.data?.insertions) ? soul.data.insertions : []
      const state = resourceState({
        loading: soul.loading && soul.data === null,
        error: soul.error, offline: offline || soul.offline, data: soul.data,
      })
      const disabled = busy || offline
      return h('section', { className: 'orch-detail', 'aria-label': 'Соул' },
        h('div', { className: 'orch-detail-head' },
          h('h2', null, 'Соул'),
          h('select', {
            className: 'orch-input', value: role, disabled, 'aria-label': 'Роль Соула',
            onChange: (event) => onRole(event.target.value),
          }, SOUL_ROLES.map((item) => h('option', { key: item, value: item }, item))),
          h('button', { type: 'button', className: 'orch-button', disabled, onClick: () => soul.load() }, 'Обновить'),
        ),
        h(StateBlock, { state, error: soul.error, onRetry: () => soul.load(), loadingText: 'Загрузка Соула…' }),
        soul.data ? h('div', { className: 'orch-note-editor' },
          h('label', { className: 'orch-muted', htmlFor: 'orch-soul' }, 'Текст Соула (только владелец)'),
          h('textarea', {
            id: 'orch-soul', className: 'orch-note-area', rows: 6, value: text, disabled,
            onChange: (event) => setText(event.target.value),
          }),
          h('div', { className: 'orch-note-actions' },
            h('span', { className: 'orch-muted' }, 'версий: ' + versions.length),
            h('button', {
              type: 'button', className: 'orch-button', disabled,
              onClick: () => run(soulSetPayload({ role, text }), 'soul/set', 'Соул сохранён'),
            }, 'Сохранить Соул'),
          ),
          h('h3', null, 'Вставка оркестратора'),
          h('textarea', {
            className: 'orch-note-area', rows: 3, value: insertion, disabled, placeholder: 'Текст вставки',
            'aria-label': 'Вставка оркестратора',
            onChange: (event) => setInsertion(event.target.value),
          }),
          h('input', {
            className: 'orch-input', value: instruction, disabled,
            placeholder: 'ownerInstruction (для Соула оркестратора)',
            onChange: (event) => setInstruction(event.target.value),
          }),
          h('div', { className: 'orch-note-actions' },
            h('button', {
              type: 'button', className: 'orch-button', disabled,
              onClick: () => run(
                soulInsertPayload({ role, text: insertion, ownerInstruction: instruction }),
                'soul/insert', 'Вставка добавлена',
              ),
            }, 'Вставить'),
          ),
          insertions.length === 0 ? null : h('ul', { className: 'orch-list' },
            insertions.map((item, index) => h('li', { key: index }, item.author + ': ' + item.text))),
          h('h3', null, 'История версий'),
          versions.length === 0
            ? h('p', { className: 'orch-muted' }, 'Версий нет')
            : h('ul', { className: 'orch-list' }, versions.map((item) => h('li', { key: item.version },
              h('span', null, soulVersionLine(item)),
              h('button', {
                type: 'button', className: 'orch-button', disabled,
                onClick: () => run(soulRestorePayload({ role, version: item.version }), 'soul/restore', 'Откат к v' + item.version),
              }, 'Откатить'),
            ))),
        ) : null,
      )
    }

    /** Секция «Настройки»: разделы по ключам с inline-валидацией и редактор Соула. */
    function SettingsSection({ workspaceId, offline, notify }) {
      const settings = useResource(() => request('settings', { workspaceId }), [workspaceId])
      const [role, setRole] = React.useState(SOUL_ROLES[0])
      const soul = useResource(
        () => request('soul?role=' + encodeURIComponent(role), { workspaceId }),
        [workspaceId, role],
      )
      const sections = settingSections(settings.data?.settings)
      const state = resourceState({
        loading: settings.loading && settings.data === null,
        error: settings.error, offline, data: settings.data, empty: sections.length === 0,
      })
      const saveSetting = async (body) => {
        try {
          const value = await request('settings/change', { method: 'POST', body, workspaceId })
          notify('Настройка сохранена: ' + value.key)
          await settings.load()
          return true
        } catch (reason) {
          notify(errorMessage(reason))
          return false
        }
      }
      return h('div', { className: 'orch-settings' },
        h('div', { className: 'orch-detail-head' },
          h('h2', null, 'Настройки'),
          h('button', { type: 'button', className: 'orch-button', disabled: offline, onClick: () => settings.load() }, 'Обновить'),
        ),
        h(StateBlock, {
          state, error: settings.error, onRetry: () => settings.load(), loadingText: 'Загрузка настроек…', emptyText: 'Настроек нет',
        }),
        sections.map((section) => h('section', {
          key: section.id, className: 'orch-detail', 'aria-label': 'Раздел ' + section.id,
        },
        h('h3', null, section.id),
        section.entries.map((entry) => h(SettingRow, {
          key: entry.key, entry, onSave: saveSetting, offline, notify,
        })),
        )),
        h(SoulEditor, { workspaceId, role, onRole: setRole, soul, offline, notify }),
      )
    }

    /** Минимальная панель D1: доска, деталь карточки, поллинг и состояния S10. */
    function Panel(props) {
      const workspaceSnapshot = props?.useWorkspaces?.(s => s)
      const currentSessionId = props?.useSessions?.(s => {
        const sessions = Object.values(s?.byId ?? {})
        return sessions.find((session) => (session?.retainedBy?.mainView ?? 0) > 0)?.id ?? ''
      })
      const workspaceId = pickWorkspaceId(workspaceSnapshot, currentSessionId)
      const feed = useBoardFeed(workspaceId)
      const actions = useCardActions(feed.load, feed.busyRef, workspaceId)
      const [tab, setTab] = React.useState('board')
      const grouped = feed.board ? groupBoard(feed.board) : null
      const state = panelState({ loading: feed.loading, error: feed.error, offline: feed.offline, board: feed.board })
      const boardView = [
        h(StateBlock, { key: 'state', state, error: feed.error, onRetry: () => feed.load() }),
        grouped ? h(BoardView, { key: 'board', grouped, selected: actions.selected, onOpen: actions.open }) : null,
        actions.selected ? h(CardDetail, {
          key: 'detail',
          card: { summary: cardSummary(actions.card), full: actions.card, error: actions.cardError },
          columns: grouped?.columns ?? [],
          actions,
          offline: feed.offline,
        }) : null,
      ]
      return h('div', { className: 'orch-panel' },
        h('style', null, STYLE),
        h(PanelHeader, {
          total: grouped?.total ?? 0,
          onRefresh: tab === 'board' ? () => feed.load() : null,
          busy: actions.busy || feed.loading,
          tab,
          onTab: setTab,
        }),
        feed.offline ? h('div', { className: 'orch-banner', role: 'status' }, 'Нет связи с плагином - изменения запрещены') : null,
        feed.error && feed.board ? h(ErrorBanner, { message: feed.error, onRetry: () => feed.load() }) : null,
        actions.toast ? h(Toast, { message: actions.toast, onClose: () => actions.setToast(null) }) : null,
        tab === 'settings'
          ? h(SettingsSection, { workspaceId, offline: feed.offline, notify: actions.setToast })
          : boardView,
      )
    }

    return {
      inject: ['slots'],
      render: {
        groupBoard, panelState, cardSummary, eventLine, movePayload, commentPayload,
        notePayload, ackPayload, flowPayload, flowDecision, flowRefusal, commentAck, pickWorkspaceId,
        resourceState, settingSections, settingInput, settingPayload,
        soulSetPayload, soulInsertPayload, soulRestorePayload, soulVersionLine,
      },
      apply(ctx) {
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'orchestrator', order: 31, label: () => 'Оркестратор',
        }, NavIcon)), 'orchestrator: sidebar entry')
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: 'orchestrator',
        }, Panel)), 'orchestrator: main panel')
      },
    }
  },
})
