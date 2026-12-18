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
    /** Периоды метрик в днях и размер страницы журнала (log_tail). */
    const METRIC_PERIODS = [7, 30, 90]
    const JOURNAL_PAGE = 100
    const JOURNAL_MAX = 1000
    /** Типы вложений панели: тот же набор, что принимает схема store (§6.5); лимиты проверяет сервер. */
    const ATTACHMENT_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'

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

    /** Вложения карточки из ответа /card: только записи с id, путь на диске сюда не приходит. */
    function attachmentList(card) {
      const items = Array.isArray(card?.attachments) ? card.attachments : []
      return items
        .filter((item) => item !== null && typeof item === 'object' && typeof item.id === 'string' && item.id !== '')
        .map((item) => ({
          id: item.id,
          name: String(item.name ?? item.id),
          mime: String(item.mime ?? ''),
          size: Number(item.size) || 0,
          url: typeof item.url === 'string' ? item.url : '',
          addedBy: item.addedBy ?? null,
          addedAt: item.addedAt ?? null,
        }))
    }

    /** Тело вложения: id, имя и base64 файла (data-префикс FileReader срезается). */
    function attachmentPayload(input = {}) {
      const id = typeof input.id === 'string' ? input.id.trim() : ''
      const name = typeof input.name === 'string' ? input.name.trim() : ''
      const raw = typeof input.dataBase64 === 'string' ? input.dataBase64.trim() : ''
      const comma = raw.indexOf(',')
      const dataBase64 = raw.startsWith('data:') ? (comma >= 0 ? raw.slice(comma + 1) : '') : raw
      if (!id) return { ok: false, message: 'id карточки обязателен' }
      if (!name) return { ok: false, message: 'имя файла обязательно' }
      if (!dataBase64) return { ok: false, message: 'файл пуст' }
      return { ok: true, body: { id, name, dataBase64 } }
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

    /* ---------- D4: метрики и журнал ---------- */

    /** Окно периода метрик: N дней до now, ISO-границы - тот же диапазон, что вернёт metric_show. */
    function periodWindow(days, now = Date.now()) {
      const span = (Number.isFinite(days) && days > 0 ? days : 30) * 86400000
      return { from: new Date(now - span).toISOString(), to: new Date(now).toISOString() }
    }

    /** Путь метрик: окно периода и (необязательно) имена агрегатов через запятую. */
    function metricsPath({ days = 30, metrics, now } = {}) {
      const window = periodWindow(days, now)
      const parts = ['from=' + encodeURIComponent(window.from), 'to=' + encodeURIComponent(window.to)]
      const names = Array.isArray(metrics)
        ? metrics.filter((name) => typeof name === 'string' && name.trim()).map((name) => name.trim())
        : []
      if (names.length) parts.push('metrics=' + encodeURIComponent(names.join(',')))
      return 'metrics?' + parts.join('&')
    }

    /** Распределение ответа -> строки по убыванию числа: ничью решает ключ, порядок стабилен. */
    function distributionRows(distribution) {
      if (!distribution || typeof distribution !== 'object') return []
      return Object.entries(distribution)
        .map(([key, count]) => ({ key, count: Number(count) || 0 }))
        .filter((row) => row.count > 0)
        .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    }

    /** KPI, разбивка и окно ответа metric_show: пустой ответ - empty, а не нули без подписи. */
    function metricView(data) {
      const metrics = data?.metrics ?? {}
      const cards = distributionRows(metrics.cards?.byColumn)
      const statuses = distributionRows(metrics.cards?.byStatus)
      const events = distributionRows(metrics.events?.byKind)
      const measures = Number(metrics.measurements?.count ?? 0)
      const minutes = Number(metrics.measurements?.totalMin ?? 0)
      const sum = (rows) => rows.reduce((total, row) => total + row.count, 0)
      const cardsTotal = sum(cards)
      const eventsTotal = sum(events)
      return {
        window: data?.window ?? null,
        empty: cardsTotal === 0 && eventsTotal === 0 && measures === 0,
        kpis: [
          { id: 'cards', label: 'Карточки', value: cardsTotal, hint: 'колонок: ' + cards.length },
          { id: 'events', label: 'События', value: eventsTotal, hint: 'видов: ' + events.length },
          { id: 'measurements', label: 'Замеры', value: measures, hint: minutes + ' мин' },
        ],
        groups: [
          { id: 'cards.byColumn', title: 'Карточки по колонкам', rows: cards },
          { id: 'cards.byStatus', title: 'Карточки по статусам', rows: statuses },
          { id: 'events.byKind', title: 'События по видам', rows: events },
          {
            id: 'measurements', title: 'Замеры', rows: [
              { key: 'count', label: 'Замеров', count: measures },
              { key: 'totalMin', label: 'Минут', count: minutes },
            ],
          },
        ],
      }
    }

    /** Путь журнала: пустые фильтры не пишутся, курсор и лимит - только целыми. */
    function journalPath(input = {}) {
      const text = (value) => (typeof value === 'string' ? value.trim() : '')
      const parts = []
      if (text(input.kind)) parts.push('kind=' + encodeURIComponent(text(input.kind)))
      if (text(input.card)) parts.push('card=' + encodeURIComponent(text(input.card)))
      if (Number.isInteger(input.since) && input.since > 0) parts.push('since=' + input.since)
      if (Number.isInteger(input.limit) && input.limit > 0) parts.push('limit=' + input.limit)
      return 'journal' + (parts.length ? '?' + parts.join('&') : '')
    }

    /**
     * Слияние страниц журнала: по id, без дублей, по возрастанию.
     * Курсор не откатывается: страница более ранних событий не сдвигает live-позицию.
     */
    function journalMerge(current, page) {
      const events = Array.isArray(current) ? current : []
      const incoming = Array.isArray(page?.events) ? page.events : []
      const known = new Set(events.map((event) => event.id))
      const byId = new Map(events.map((event) => [event.id, event]))
      let added = 0
      for (const event of incoming) {
        if (!known.has(event.id)) { known.add(event.id); added += 1 }
        byId.set(event.id, event)
      }
      const merged = [...byId.values()].sort((a, b) => a.id - b.id)
      const lastId = merged.length ? merged[merged.length - 1].id : 0
      const cursor = Math.max(Number.isInteger(page?.cursor) ? page.cursor : 0, lastId)
      return { events: merged, cursor, added }
    }

    /** Строка ленты журнала: время (UTC), вид события, карточка и кто записал. */
    function journalLine(event) {
      const ts = typeof event?.ts === 'string' ? event.ts.slice(5, 19).replace('T', ' ') : '?'
      const parts = [ts, String(event?.kind ?? '?')]
      if (event?.cardId) parts.push(String(event.cardId))
      const who = event?.agent ?? event?.actor
      if (who) parts.push(String(who))
      return parts.join(' · ')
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

    /** Файл из input -> data URL: FileReader есть только в браузере, поэтому вне чистого рендера. */
    function readAsDataUrl(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () => reject(reader.error ?? new Error('файл не прочитан'))
        reader.readAsDataURL(file)
      })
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
      '.orch-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}',
      '.orch-kpi{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:var(--dsw-radius-lg,12px);border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}',
      '.orch-kpi-value{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}',
      '.orch-kpi-label{font-size:12px}',
      '.orch-dist li{display:flex;align-items:center;gap:8px}',
      '.orch-dist li span:first-child{flex:1;overflow-wrap:anywhere}',
      '.orch-journal-filters{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
      '.orch-journal-filters .orch-input{flex:0 1 180px}',
      '.orch-journal{max-height:40vh}',
      '.orch-journal-row{font:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;display:block;width:100%;text-align:left;padding:5px 7px;border-radius:var(--dsw-radius-md,8px);border:.5px solid transparent;background:transparent;color:inherit;overflow-wrap:anywhere}',
      'button.orch-journal-row{cursor:pointer}',
      '@media (hover:hover){button.orch-journal-row:hover{background:var(--dsw-alias-bg-layer-2)}}',
      'button.orch-journal-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.orch-attach-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}',
      '.orch-attach{display:flex;align-items:center;gap:8px;padding:6px 8px;border:.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-2)}',
      '.orch-attach-preview{width:40px;height:40px;object-fit:cover;border-radius:var(--dsw-radius-sm,6px);border:.5px solid var(--dsw-alias-border-l1);flex:none}',
      '.orch-attach-tile{width:40px;height:40px;display:flex;align-items:center;justify-content:center;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-1);font-size:10px;flex:none}',
      '.orch-attach-name{flex:1;overflow-wrap:anywhere}',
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

      /** Вложение: файл читается в base64, тело проверяется до отправки, лимиты проверяет store. */
      const attach = async (file) => {
        if (!card || !file) return
        let data
        try {
          data = await readAsDataUrl(file)
        } catch (reason) {
          setToast(errorMessage(reason))
          return
        }
        const payload = attachmentPayload({ id: card.id, name: file.name, dataBase64: data })
        if (!payload.ok) { setToast(payload.message); return }
        try {
          await mutate('card/attach', payload.body)
          setToast('Вложение добавлено: ' + file.name)
          await refresh(card.id)
        } catch (reason) {
          setToast(errorMessage(reason))
        }
      }

      /** Удаление вложения - тот же путь, что card_detach. */
      const detach = async (attachmentId) => {
        if (!card || !attachmentId) return
        try {
          await mutate('card/detach', { id: card.id, attachmentId })
          setToast('Вложение удалено')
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
        attachments: attachmentList(card), attach, detach,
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

    /**
     * Журнал: страницы log_tail по курсору до короткой страницы (потолок JOURNAL_MAX),
     * live-опрос раз в 5 с (пауза останавливает и опрос) и окно показа более ранних.
     * Смена фильтра начинает журнал заново; ошибка опроса не стирает показанное.
     */
    function useJournalFeed(workspaceId, kind, card) {
      const [feed, setFeed] = React.useState({
        events: [], cursor: 0, visible: JOURNAL_PAGE, complete: false, loading: true, error: null, offline: false,
      })
      const [paused, setPaused] = React.useState(false)
      const [reload, setReload] = React.useState(0)
      const feedRef = React.useRef(feed)
      feedRef.current = feed
      const filterRef = React.useRef({ kind, card })
      filterRef.current = { kind, card }
      // Между сменой фильтра и ответом на первую страницу live-опрос не идёт:
      // иначе он ушёл бы со старым курсором под новым фильтром.
      const resettingRef = React.useRef(false)

      const fail = React.useCallback((reason) => {
        const offline = isOfflineError(reason)
        setFeed((current) => ({
          ...current, loading: false, offline, error: offline ? null : errorMessage(reason),
        }))
      }, [])

      // Окно заново: фильтр, проект или повтор начинают ленту с первой страницы.
      React.useEffect(() => {
        let cancelled = false
        resettingRef.current = true
        setFeed((current) => ({
          ...current, events: [], cursor: 0, visible: JOURNAL_PAGE, complete: false, loading: true, error: null,
        }))
        // Весь журнал страницами по курсору: короткая страница - конец, JOURNAL_MAX - потолок.
        const loadAll = async () => {
          let all = []
          let since = 0
          let complete
          do {
            const page = await request(journalPath({ kind, card, since, limit: JOURNAL_PAGE }), { workspaceId })
            if (cancelled) return
            const merged = journalMerge(all, page)
            all = merged.events
            since = merged.cursor
            complete = page.events.length < JOURNAL_PAGE
          } while (!complete && all.length < JOURNAL_MAX)
          resettingRef.current = false
          setFeed({ events: all, cursor: since, visible: JOURNAL_PAGE, complete, loading: false, error: null, offline: false })
        }
        loadAll().catch((reason) => {
          if (cancelled) return
          resettingRef.current = false
          fail(reason)
        })
        return () => { cancelled = true }
      }, [workspaceId, kind, card, reload, fail])

      // Live: следующий опрос только после ответа - наложения запросов нет.
      React.useEffect(() => {
        if (paused) return undefined
        let cancelled = false
        let timer
        const poll = async () => {
          const current = feedRef.current
          if (!current.loading && !resettingRef.current) {
            try {
              const page = await request(
                journalPath({ ...filterRef.current, since: current.cursor, limit: JOURNAL_PAGE }), { workspaceId },
              )
              if (cancelled) return
              setFeed((prev) => {
                const merged = journalMerge(prev.events, page)
                // Новые события сразу видны: окно показа расширяется на их число.
                return {
                  ...prev, events: merged.events, cursor: merged.cursor,
                  visible: prev.visible + merged.added,
                  // Короткая страница в live значит, что журнал догружен до конца.
                  complete: prev.complete || page.events.length < JOURNAL_PAGE,
                  error: null, offline: false,
                }
              })
            } catch (reason) {
              if (cancelled) return
              fail(reason)
            }
          }
          if (!cancelled) timer = setTimeout(poll, POLL_MS)
        }
        void poll()
        return () => { cancelled = true; clearTimeout(timer) }
      }, [workspaceId, kind, card, paused, reload, fail])

      /**
       * Более ранние события: log_tail листает только вперёд (since), поэтому старые
       * страницы уже в загруженном журнале - расширяем окно показа, а не курсор.
       */
      const loadOlder = React.useCallback(() => {
        setFeed((prev) => ({ ...prev, visible: Math.min(prev.events.length, prev.visible + JOURNAL_PAGE) }))
      }, [])

      return { ...feed, paused, setPaused, loadOlder, retry: () => setReload((value) => value + 1) }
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
      const tabs = [['board', 'Доска'], ['metrics', 'Метрики'], ['journal', 'Журнал'], ['settings', 'Настройки']]
      const tabButton = (id, title) => h('button', {
        key: id, type: 'button', className: 'orch-button', role: 'tab',
        'aria-selected': tab === id, onClick: () => onTab(id),
      }, title)
      return h('header', { className: 'orch-head' },
        h('h1', null, 'Оркестратор'),
        h('div', { className: 'orch-tabs', role: 'tablist' }, tabs.map(([id, title]) => tabButton(id, title))),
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

    /** Размер вложения строкой: байты, килобайты или мегабайты. */
    function sizeLabel(size) {
      const bytes = Number(size)
      if (!Number.isFinite(bytes) || bytes <= 0) return ''
      if (bytes < 1024) return bytes + ' Б'
      if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' КБ'
      return Math.round((bytes / (1024 * 1024)) * 10) / 10 + ' МБ'
    }

    /** Вложение в drawer: превью (или плитка mime, если картинка не открылась), имя, размер, удаление. */
    function AttachmentItem({ item, busy, offline, onRemove }) {
      const [broken, setBroken] = React.useState(false)
      const kind = item.mime.startsWith('image/') ? item.mime.slice('image/'.length) : 'file'
      return h('li', { className: 'orch-attach' },
        item.url && !broken
          ? h('img', {
            className: 'orch-attach-preview', src: item.url, alt: item.name, loading: 'lazy',
            onError: () => setBroken(true),
          })
          : h('span', { className: 'orch-attach-tile', 'aria-hidden': 'true' }, kind.toUpperCase()),
        h('span', { className: 'orch-attach-name' }, item.name),
        h('span', { className: 'orch-muted' }, sizeLabel(item.size)),
        h('button', {
          type: 'button', className: 'orch-button', disabled: busy || offline,
          'aria-label': 'Удалить вложение ' + item.name, onClick: () => onRemove(item.id),
        }, 'Удалить'),
      )
    }

    /** Детали карточки: описание с явным Save, этап флоу, перенос, комментарий, вложения, история и события. */
    function CardDetail({ card = {}, columns = [], actions = {}, offline = false }) {
      const { summary, full, error } = card
      const {
        busy, columnId, comment, confirm, flowError, note, noteDirty,
        changeColumn, setComment, setNote, move, send, saveNote, ackComment, runFlow, retry, close,
        attach, detach, attachments = [],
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
        h('h3', null, 'Вложения (' + attachments.length + ')'),
        attachments.length === 0
          ? h('p', { className: 'orch-muted' }, 'Вложений нет')
          : h('ul', { className: 'orch-attach-list' }, attachments.map((item) => h(AttachmentItem, {
            key: item.id, item, busy, offline, onRemove: detach,
          }))),
        h('input', {
          type: 'file', className: 'orch-input', accept: ATTACHMENT_ACCEPT, disabled: busy || offline,
          'aria-label': 'Добавить вложение',
          onChange: (event) => {
            const file = event.target.files?.[0]
            if (file) attach(file)
            event.target.value = ''
          },
        }),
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

    /** Переключатель периода метрик: одно окно на все блоки экрана. */
    function PeriodSwitch({ days, onDays }) {
      return h('div', { className: 'orch-tabs', role: 'group', 'aria-label': 'Период метрик' },
        METRIC_PERIODS.map((value) => h('button', {
          key: value, type: 'button', className: 'orch-button', 'aria-pressed': days === value,
          onClick: () => onDays(value),
        }, value + ' дн.')),
      )
    }

    /** Метрики окна (S4): KPI, разбивка по колонкам/статусам/видам событий и замеры за 7/30/90 дней. */
    function MetricsSection({ workspaceId, offline }) {
      const [days, setDays] = React.useState(30)
      const feed = useResource(() => request(metricsPath({ days }), { workspaceId }), [workspaceId, days])
      const view = feed.data ? metricView(feed.data) : null
      const state = resourceState({
        loading: feed.loading && feed.data === null,
        error: feed.error,
        offline: offline || feed.offline,
        data: feed.data,
        empty: view?.empty === true,
      })
      return h('div', { className: 'orch-settings' },
        h('div', { className: 'orch-detail-head' },
          h('h2', null, 'Метрики'),
          h(PeriodSwitch, { days, onDays: setDays }),
          h('button', {
            type: 'button', className: 'orch-button', disabled: offline || feed.loading, onClick: () => feed.load(),
          }, 'Обновить'),
        ),
        h(StateBlock, {
          state, error: feed.error, onRetry: () => feed.load(), loadingText: 'Загрузка метрик…', emptyText: 'За период данных нет',
        }),
        feed.offline && !offline
          ? h('div', { className: 'orch-banner', role: 'status' }, 'Нет связи с плагином - показанное могло устареть')
          : null,
        view && !view.empty ? h('div', { className: 'orch-kpis' }, view.kpis.map((kpi) => h('div', {
          key: kpi.id, className: 'orch-kpi', 'aria-label': kpi.label + ': ' + kpi.value,
        },
        h('span', { className: 'orch-kpi-value' }, String(kpi.value)),
        h('span', { className: 'orch-kpi-label' }, kpi.label),
        h('span', { className: 'orch-muted' }, kpi.hint),
        ))) : null,
        view && !view.empty ? view.groups.map((group) => h('section', {
          key: group.id, className: 'orch-detail', 'aria-label': group.title,
        },
        h('h3', null, group.title),
        group.rows.length === 0
          ? h('p', { className: 'orch-muted' }, 'Нет данных за период')
          : h('ul', { className: 'orch-list orch-dist' }, group.rows.map((row) => h('li', { key: row.key },
            h('span', null, row.label ?? row.key),
            h('span', { className: 'orch-count' }, String(row.count)),
          ))),
        )) : null,
        view?.window ? h('p', { className: 'orch-muted' }, 'Окно: ' + view.window.from + ' — ' + view.window.to) : null,
      )
    }

    /** Журнал (S5): фильтры kind/card, live с паузой, более ранние страницы и открытие карточки. */
    function JournalSection({ workspaceId, offline, cards = [], onOpenCard }) {
      const [kindText, setKindText] = React.useState('')
      const [filters, setFilters] = React.useState({ kind: '', card: '' })
      const feed = useJournalFeed(workspaceId, filters.kind, filters.card)
      const rows = feed.events.slice(-feed.visible).reverse()
      const state = resourceState({
        loading: feed.loading && rows.length === 0,
        error: feed.error,
        offline: offline || feed.offline,
        data: feed.events,
        empty: rows.length === 0,
      })
      const applyKind = () => setFilters((current) => ({ ...current, kind: kindText.trim() }))
      return h('div', { className: 'orch-settings' },
        h('div', { className: 'orch-detail-head' },
          h('h2', null, 'Журнал'),
          h('button', {
            type: 'button', className: 'orch-button', 'aria-pressed': feed.paused,
            onClick: () => feed.setPaused(!feed.paused),
          }, feed.paused ? 'Продолжить' : 'Пауза'),
          h('button', {
            type: 'button', className: 'orch-button',
            disabled: offline || feed.visible >= feed.events.length, onClick: feed.loadOlder,
          }, 'Раньше'),
        ),
        h('div', { className: 'orch-journal-filters' },
          h('input', {
            className: 'orch-input', placeholder: 'kind, например done', value: kindText,
            'aria-label': 'Фильтр по виду события',
            onChange: (event) => setKindText(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter') applyKind() },
          }),
          h('select', {
            className: 'orch-input', value: filters.card, 'aria-label': 'Фильтр по карточке',
            onChange: (event) => setFilters((current) => ({ ...current, card: event.target.value })),
          }, h('option', { value: '' }, 'Все карточки'), cards.map((id) => h('option', { key: id, value: id }, id))),
          h('button', { type: 'button', className: 'orch-button', onClick: applyKind }, 'Применить'),
          h('button', {
            type: 'button', className: 'orch-button',
            onClick: () => { setKindText(''); setFilters({ kind: '', card: '' }) },
          }, 'Сбросить'),
        ),
        h(StateBlock, {
          state, error: feed.error, onRetry: feed.retry, loadingText: 'Загрузка журнала…', emptyText: 'Событий нет',
        }),
        feed.offline && !offline
          ? h('div', { className: 'orch-banner', role: 'status' }, 'Нет связи с плагином - показанное могло устареть')
          : null,
        feed.error && rows.length > 0 ? h(ErrorBanner, { message: feed.error, onRetry: feed.retry }) : null,
        rows.length === 0 ? null : h('ol', { className: 'orch-list orch-journal', 'aria-label': 'Лента журнала' },
          rows.map((event) => h('li', { key: event.id },
            event.cardId
              ? h('button', {
                type: 'button', className: 'orch-journal-row', 'aria-label': 'Открыть карточку ' + event.cardId,
                onClick: () => onOpenCard?.(event.cardId),
              }, journalLine(event))
              : h('span', { className: 'orch-journal-row' }, journalLine(event)),
          ))),
        h('p', { className: 'orch-muted' },
          'Показано: ' + rows.length + ' из ' + feed.events.length + ' · курсор: ' + feed.cursor
          + (feed.complete ? '' : ' · журнал ещё грузится')),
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
      // Карточка из ленты журнала открывается в том же drawer, что и с доски.
      const detail = actions.selected ? h(CardDetail, {
        key: 'detail',
        card: { summary: cardSummary(actions.card), full: actions.card, error: actions.cardError },
        columns: grouped?.columns ?? [],
        actions,
        offline: feed.offline,
      }) : null
      const cardIds = [...new Set((feed.board?.cards ?? []).map((item) => String(item.id ?? '')).filter(Boolean))].sort()
      const views = {
        board: [
          h(StateBlock, { key: 'state', state, error: feed.error, onRetry: () => feed.load() }),
          grouped ? h(BoardView, { key: 'board', grouped, selected: actions.selected, onOpen: actions.open }) : null,
          detail,
        ],
        metrics: h(MetricsSection, { workspaceId, offline: feed.offline }),
        journal: [
          h(JournalSection, { key: 'journal', workspaceId, offline: feed.offline, cards: cardIds, onOpenCard: actions.open }),
          detail,
        ],
        settings: h(SettingsSection, { workspaceId, offline: feed.offline, notify: actions.setToast }),
      }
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
        views[tab] ?? views.board,
      )
    }

    return {
      inject: ['slots'],
      render: {
        groupBoard, panelState, cardSummary, eventLine, movePayload, commentPayload,
        notePayload, ackPayload, flowPayload, flowDecision, flowRefusal, commentAck, pickWorkspaceId,
        resourceState, settingSections, settingInput, settingPayload,
        soulSetPayload, soulInsertPayload, soulRestorePayload, soulVersionLine,
        metricsPath, metricView, journalPath, journalMerge, journalLine,
        attachmentList, attachmentPayload,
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
