/* k4943: секция «Доступ» настроек панели: статус токена data-интерфейса,
   однократный показ, перевыпуск с подтверждением, копирование и тумблер
   access.dataAuth. Экран владельца (06-settings) не переписывается - это
   отдельный компонент для его панели «Доступ». */

import { useEffect, useMemo, useState } from 'react';
import {
  createAuthTools, createMockAuthTransport, DATA_TOKEN_HEADER, type AccessStatus, type AuthTools,
} from '../api/auth';

export interface SettingsAccessProps {
  /** Auth-инструменты; без них - демо-мок, пока у панели нет реального бэкенда. */
  tools?: AuthTools;
}

const EMPTY_STATUS: AccessStatus = { tokenSet: false, dataAuth: false };

/** Текст ошибки для UI: ToolError уже говорит по-русски, остальное - общая фраза. */
function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Не удалось выполнить действие';
}

/** Строка статуса: загружен, ошибка загрузки или идёт проверка. */
function statusLine(loaded: boolean, tokenSet: boolean, error: string | null): string {
  if (loaded) return 'Data-интерфейс: ' + (tokenSet ? 'токен задан' : 'токен не задан');
  if (error) return 'Data-интерфейс: статус не загружен';
  return 'Data-интерфейс: проверяю токен…';
}

/** Копирование в буфер: честный отказ, если API нет или он запрещён. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* ниже - честный отказ: пользователь скопирует поле вручную */
  }
  return false;
}

export function SettingsAccess({ tools }: SettingsAccessProps) {
  const auth = useMemo<AuthTools>(() => tools ?? createAuthTools(createMockAuthTransport()), [tools]);
  const [status, setStatus] = useState<AccessStatus>(EMPTY_STATUS);
  const [loaded, setLoaded] = useState(false);
  const [reloadNo, setReloadNo] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    auth.status().then(
      (next) => {
        if (cancelled) return;
        setStatus(next);
        setError(null);
        setLoaded(true);
      },
      (failure: unknown) => {
        if (cancelled) return;
        setError(errorText(failure));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [auth, reloadNo]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  const showOnce = () => run(async () => {
    setNotice(null);
    const shown = await auth.showTokenOnce();
    if (!shown) {
      setNotice('Токен уже задан: значение не восстанавливается - только перевыпуск.');
      return;
    }
    setToken(shown);
    setCopied(false);
    setStatus((prev) => ({ ...prev, tokenSet: true }));
    setNotice('Токен покажется один раз: сохрани его - после закрытия поля его не вернуть.');
  });

  const reissue = () => run(async () => {
    setConfirmOpen(false);
    setNotice(null);
    const shown = await auth.reissueToken();
    setToken(shown);
    setCopied(false);
    setStatus((prev) => ({ ...prev, tokenSet: true }));
    setNotice('Старый токен больше не работает. Новый покажется один раз.');
  });

  const hideToken = () => {
    setToken(null);
    setCopied(false);
    setNotice('Токен скрыт: снова его покажет только перевыпуск.');
  };

  const toggleDataAuth = (enabled: boolean) => run(async () => {
    setNotice(null);
    const next = await auth.setDataAuth(enabled);
    setStatus(next);
    setNotice(enabled
      ? 'access.dataAuth включён: токен обязателен и с loopback.'
      : 'access.dataAuth выключен: loopback ходит без токена.');
  });

  const copy = async () => {
    if (!token) return;
    const done = await copyText(token);
    setCopied(done);
    if (!done) setError('Не удалось скопировать: выдели токен в поле и скопируй вручную.');
  };

  return (
    <section className="set-pane" data-pane="access" aria-label="Доступ">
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
              <button className="btn-icon password-eye" type="button" onClick={hideToken} aria-label="Скрыть токен">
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
          <button className="btn btn-secondary" type="button" onClick={showOnce} disabled={busy || !loaded || status.tokenSet}>
            <i className="i i-eye" aria-hidden="true" />
            Показать один раз
          </button>
          <button className="btn btn-secondary" type="button" onClick={() => setConfirmOpen(true)} disabled={busy || !loaded}>
            <i className="i i-refresh" aria-hidden="true" />
            Перевыпустить
          </button>
          <button className="btn btn-secondary" type="button" onClick={copy} disabled={!token || busy}>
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
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setError(null);
                  setReloadNo((n) => n + 1);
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
          <label className="switch">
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
                <button className="btn btn-secondary" type="button" onClick={() => setConfirmOpen(false)}>
                  Отмена
                </button>
                <button className="btn btn-primary" type="button" onClick={reissue} disabled={busy}>
                  Перевыпустить
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
