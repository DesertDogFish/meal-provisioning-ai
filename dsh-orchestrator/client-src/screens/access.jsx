/**
 * 5A.13 · «Доступ» настроек панели, перенесённый 1:1 из макета
 * provisions/orchestrator-panel-app (screens/SettingsAccess.tsx, api/auth.ts):
 * статус data-токена, однократный показ, перевыпуск с подтверждением, копирование
 * и тумблер access.dataAuth. Экран владельца (06-settings) не переписывается -
 * это отдельная секция его панели «Доступ».
 *
 * Данные - реальный транспорт (../transport.js), мока в плагине нет:
 *   - статус читается из GET /settings: access.dataAuth и флаг access.tokenHash
 *     (сам хэш токена наружу не отдаётся, §6.8);
 *   - тумблер идёт через settingsChange - роут хоста, в карте клиента его ещё нет,
 *     до интеграции вызов честно отказывает NOT_CONNECTED;
 *   - показа и перевыпуска data-токена у панели нет роутов вовсе: те же
 *     NOT_CONNECTED, а не выдуманный токен.
 * CSS - строкой в ../styles/access-css.js: esbuild собирает без CSS-загрузчика.
 */
import React, { useEffect, useMemo, useState } from 'react'

import ACCESS_CSS from '../styles/access-css.js'
import { createTransport, ToolError } from '../transport.js'

/** Заголовок data-интерфейса (lib/auth.mjs хоста): по нему передаётся токен. */
export const DATA_TOKEN_HEADER = 'X-Orchestrator-Token'
/** Свитч «доступ к данным» и ключ хэша токена в реестре настроек §O.6. */
export const DATA_AUTH_SETTING = 'access.dataAuth'
export const TOKEN_HASH_SETTING = 'access.tokenHash'

/** Статус без значения токена: только флаги (O.6). */
const EMPTY_STATUS = { tokenSet: false, dataAuth: false }

/** Текст ошибки для UI: ToolError уже говорит по-русски, остальное - общая фраза. */
function errorText(error) {
  return error instanceof Error && error.message ? error.message : 'Не удалось выполнить действие'
}

/** Строка статуса: загружен, ошибка загрузки или идёт проверка. */
function statusLine(loaded, tokenSet, error) {
  if (loaded) return 'Data-интерфейс: ' + (tokenSet ? 'токен задан' : 'токен не задан')
  if (error) return 'Data-интерфейс: статус не загружен'
  return 'Data-интерфейс: проверяю токен…'
}

/** Копирование в буфер: честный отказ, если API нет или он запрещён. */
async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* ниже - честный отказ: пользователь скопирует поле вручную */
  }
  return false
}

/**
 * Статус из дерева GET /settings: access.tokenHash приходит флагом {set},
 * access.dataAuth - булевым. Нет группы или флага - MALFORMED, не выдуманный ноль.
 */
export function accessStatusOf(tree) {
  if (!tree || typeof tree !== 'object' || Array.isArray(tree)) {
    throw new ToolError('MALFORMED', 'Ответ настроек - не дерево ключей')
  }
  const access = tree.access
  if (!access || typeof access !== 'object' || Array.isArray(access)) {
    throw new ToolError('MALFORMED', 'В ответе настроек нет группы access')
  }
  const mark = access.tokenHash
  const tokenSet = typeof mark === 'boolean' ? mark : mark !== null && typeof mark === 'object' && mark.set === true
  if (typeof access.dataAuth !== 'boolean') {
    throw new ToolError('MALFORMED', 'В настройках нет флага ' + DATA_AUTH_SETTING)
  }
  return { tokenSet, dataAuth: access.dataAuth }
}

/**
 * Инструменты «Доступа» поверх транспорта панели - контракт AuthTools макета.
 * status и setDataAuth ходят в реальные роуты; showTokenOnce и reissueToken
 * называют инструменты, которых у панели нет, и получают NOT_CONNECTED.
 */
export function createAccessTools(transport) {
  const status = async () => accessStatusOf((await transport.settings())?.settings)

  return Object.freeze({
    status,

    async showTokenOnce() {
      const envelope = await transport.call('accessTokenShow')
      if (envelope?.token === null) return null
      if (typeof envelope?.token !== 'string' || !envelope.token) {
        throw new ToolError('MALFORMED', 'Ответ показа токена без токена')
      }
      return envelope.token
    },

    async reissueToken() {
      const envelope = await transport.call('accessTokenReissue')
      if (typeof envelope?.token !== 'string' || !envelope.token) {
        throw new ToolError('MALFORMED', 'Перевыпуск не вернул токен')
      }
      return envelope.token
    },

    async setDataAuth(enabled) {
      await transport.call('settingsChange', { key: DATA_AUTH_SETTING, value: enabled })
      return status()
    },
  })
}

/**
 * Секция «Доступ»: статус, показ токена один раз, перевыпуск и тумблер dataAuth.
 * tools - инструменты доступа; без них - реальный транспорт панели.
 */
export function SettingsAccess({ tools }) {
  const access = useMemo(() => tools ?? createAccessTools(createTransport()), [tools])
  const [status, setStatus] = useState(EMPTY_STATUS)
  const [loaded, setLoaded] = useState(false)
  const [reloadNo, setReloadNo] = useState(0)
  const [token, setToken] = useState(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoaded(false)
    access.status().then(
      (next) => {
        if (cancelled) return
        setStatus(next)
        setError(null)
        setLoaded(true)
      },
      (failure) => {
        if (cancelled) return
        setError(errorText(failure))
      },
    )
    return () => {
      cancelled = true
    }
  }, [access, reloadNo])

  const run = async (action) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  const showOnce = () => run(async () => {
    setNotice(null)
    const shown = await access.showTokenOnce()
    if (!shown) {
      setNotice('Токен уже задан: значение не восстанавливается - только перевыпуск.')
      return
    }
    setToken(shown)
    setCopied(false)
    setStatus((prev) => ({ ...prev, tokenSet: true }))
    setNotice('Токен покажется один раз: сохрани его - после закрытия поля его не вернуть.')
  })

  const reissue = () => run(async () => {
    setConfirmOpen(false)
    setNotice(null)
    const shown = await access.reissueToken()
    setToken(shown)
    setCopied(false)
    setStatus((prev) => ({ ...prev, tokenSet: true }))
    setNotice('Старый токен больше не работает. Новый покажется один раз.')
  })

  const hideToken = () => {
    setToken(null)
    setCopied(false)
    setNotice('Токен скрыт: снова его покажет только перевыпуск.')
  }

  const toggleDataAuth = (enabled) => run(async () => {
    setNotice(null)
    const next = await access.setDataAuth(enabled)
    setStatus(next)
    setNotice(enabled
      ? 'access.dataAuth включён: токен обязателен и с loopback.'
      : 'access.dataAuth выключен: loopback ходит без токена.')
  })

  const copy = async () => {
    if (!token) return
    const done = await copyText(token)
    setCopied(done)
    if (!done) setError('Не удалось скопировать: выдели токен в поле и скопируй вручную.')
  }

  return (
    <section className="set-pane" data-pane="access" aria-label="Доступ">
      <style>{ACCESS_CSS}</style>
      <div className="set-head">
        <h2>Доступ</h2>
        <p>Токен data-интерфейса и тумблер access.dataAuth. Значение показывается один раз, на сервере хранится только его хэш.</p>
      </div>

      <div className="access-card">
        <div className="access-card-head">
          <div>
            <div className="option-title">Data-интерфейс</div>
            <p className="option-desc">Доступ к данным оркестратора по заголовку {DATA_TOKEN_HEADER}.</p>
          </div>
        </div>

        <p className="access-status">{statusLine(loaded, status.tokenSet, error)}</p>

        {token ? (
          <div className="field access-token-field">
            <label className="field-label" htmlFor="data-token">Токен (показывается один раз)</label>
            <div className="password-field">
              <input
                id="data-token"
                className="input"
                type="password"
                value={token}
                readOnly
                autoComplete="off"
                spellCheck={false}
              />
              <button data-tip="Скрыть показанный токен" className="btn-icon password-eye" type="button" onClick={hideToken} aria-label="Скрыть токен">
                <i className="i i-close" aria-hidden="true" />
              </button>
            </div>
            <span className="field-hint">Закрой поле - и значение не вернуть: на сервере только хэш.</span>
          </div>
        ) : (
          <p className="field-hint">
            {status.tokenSet
              ? 'Токен задан: значение не показывается, сервер хранит его хэшем.'
              : 'Токен ещё не создан.'}
          </p>
        )}

        <div className="access-check">
          <button data-tip={status.tokenSet ? 'Токен уже задан: значение не показывается' : 'Показать токен один раз - потом его не восстановить'} className="btn btn-secondary" type="button" onClick={showOnce} disabled={busy || !loaded || status.tokenSet}>
            <i className="i i-eye" aria-hidden="true" />
            Показать один раз
          </button>
          <button data-tip="Перевыпустить data-токен (с подтверждением)" className="btn btn-secondary" type="button" onClick={() => setConfirmOpen(true)} disabled={busy || !loaded}>
            <i className="i i-refresh" aria-hidden="true" />
            Перевыпустить
          </button>
          <button data-tip="Скопировать токен в буфер обмена" className="btn btn-secondary" type="button" onClick={copy} disabled={!token || busy}>
            <i className="i i-copy" aria-hidden="true" />
            {copied ? 'Скопировано' : 'Скопировать'}
          </button>
        </div>

        {status.tokenSet && !token && (
          <p className="field-hint">Токен уже задан: показ погаснет - значение не восстанавливается, только перевыпуск.</p>
        )}
        {notice && <p className="field-hint" role="status">{notice}</p>}
        {error && (
          <p className="field-hint" role="alert">
            {error}
            {!loaded && (
              <button data-tip="Повторить загрузку статуса"
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setError(null)
                  setReloadNo((n) => n + 1)
                }}
              >
                Повторить
              </button>
            )}
          </p>
        )}
      </div>

      <div className="access-card">
        <div className="access-card-head">
          <div>
            <div className="option-title">Требовать токен</div>
            <p className="option-desc">Тумблер access.dataAuth: токен обязателен даже с loopback-адреса. Выключен - loopback ходит без токена.</p>
          </div>
          <label className="switch" data-tip="Требовать data-токен даже с loopback-адреса">
            <input
              type="checkbox"
              checked={status.dataAuth}
              disabled={busy || !loaded || !status.tokenSet}
              onChange={(event) => toggleDataAuth(event.target.checked)}
              aria-label="access.dataAuth: требовать токен для data-интерфейса"
            />
            <span className="switch-track" />
          </label>
        </div>
        {!status.tokenSet && (
          <p className="field-hint">Сначала задай токен: включённый тумблер без токена закроет доступ даже с loopback.</p>
        )}
      </div>

      {confirmOpen && (
        <>
          <div className="modal-backdrop" aria-hidden="true" onClick={() => setConfirmOpen(false)} />
          <div
            className="modal nc-modal confirm-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="reissue-token-title"
            aria-describedby="reissue-token-text"
          >
            <div className="modal-head">
              <h1 className="modal-title" id="reissue-token-title">Перевыпустить токен?</h1>
            </div>
            <div className="nc-body">
              <p id="reissue-token-text">Старый токен перестанет работать: клиенты с ним получат 401.</p>
              <p className="muted">Новый токен покажется один раз - сохрани его сразу.</p>
            </div>
            <div className="modal-foot">
              <div className="modal-actions">
                <button data-tip="Закрыть без перевыпуска" className="btn btn-secondary" type="button" onClick={() => setConfirmOpen(false)}>
                  Отмена
                </button>
                <button data-tip="Подтвердить перевыпуск: старый токен перестанет работать" className="btn btn-primary" type="button" onClick={reissue} disabled={busy}>
                  Перевыпустить
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

export const path = '/settings/access'
export const label = 'Доступ'
export const Component = SettingsAccess
export default { path, label, Component }
