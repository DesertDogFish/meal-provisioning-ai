import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

import { lockBodyScroll, unlockBodyScroll } from '../../../components/Modal';
import { trapTab } from '../../../utils/focusTrap';
import { isTopOverlay, popOverlay, pushOverlay } from '../../../utils/overlayStack';
import type { useSettingsPage } from '../../useSettingsPage';

type Vm = ReturnType<typeof useSettingsPage>;

/**
 * Мобильный лист «Смена пароля» (k1614, шаг 3).
 *
 * В `m-settings.html` есть только кнопка «Изменить» у строки «Пароль» (без
 * разметки листа), поэтому лист собран из штатного мобильного sheet-набора
 * проекта (`.overlay.is-open > .sheet`, `.sheet-h/.sheet-b/.sheet-f`,
 * `.field/.inp`, `.btn`) — тем же, что лист «Связать название»
 * (`ResolutionLinkSheet`). Поведение тоже общее: портал в body, `pushOverlay`,
 * блокировка скролла, Esc, Tab-ловушка, возврат фокуса.
 *
 * Валидация и сеть — в `useSettingsPage.savePassword`:
 * непустые поля, новый ≥ 8 (контракт бэкенда `@Size(min=8)`), совпадение;
 * отправка `POST /users/me/password`, успех → тост + закрытие, ошибка → текст в листе.
 */
export default function PasswordSheet({ vm }: { vm: Vm }) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const restoreTo = useRef<HTMLElement | null>(null);
  const curId = useId();
  const nextId = useId();
  const repeatId = useId();

  useEffect(() => {
    restoreTo.current = document.activeElement as HTMLElement | null;
    const entry = pushOverlay();
    lockBodyScroll();
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopOverlay(entry)) {
        e.stopPropagation();
        vm.setPasswordOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      popOverlay(entry);
      unlockBodyScroll();
      restoreTo.current?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { passwordForm, setPasswordForm, savingPassword, passwordError } = vm;

  return createPortal(
    <div className="pwd-sheet">
      <div
        className="overlay is-open"
        role="presentation"
        data-testid="settings-password-overlay"
        onClick={() => vm.setPasswordOpen(false)}
        onKeyDown={(e) => trapTab(e, sheetRef.current)}
      >
        <div
          ref={sheetRef}
          className="sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Смена пароля"
          tabIndex={-1}
          data-testid="settings-password-sheet"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sheet-h">
            <div>
              <div className="sheet-title">Смена пароля</div>
              <div className="sheet-sub">Текущий пароль и новый — не короче 8 символов</div>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Закрыть"
              onClick={() => vm.setPasswordOpen(false)}
              data-testid="settings-password-close"
            >
              ✕
            </button>
          </div>

          <form className="pwd-sheet__form" onSubmit={vm.savePassword}>
            <div className="sheet-b">
              <div className="field">
                <label htmlFor={curId}>Текущий пароль</label>
                <input
                  id={curId}
                  type="password"
                  aria-label="Текущий пароль"
                  autoComplete="current-password"
                  value={passwordForm.current}
                  onChange={(e) => setPasswordForm((p) => ({ ...p, current: e.target.value }))}
                  data-testid="settings-password-current"
                />
              </div>
              <div className="field">
                <label htmlFor={nextId}>Новый пароль</label>
                <input
                  id={nextId}
                  type="password"
                  aria-label="Новый пароль"
                  autoComplete="new-password"
                  value={passwordForm.next}
                  onChange={(e) => setPasswordForm((p) => ({ ...p, next: e.target.value }))}
                  data-testid="settings-password-next"
                />
              </div>
              <div className="field">
                <label htmlFor={repeatId}>Повторите новый пароль</label>
                <input
                  id={repeatId}
                  type="password"
                  aria-label="Повторите новый пароль"
                  autoComplete="new-password"
                  value={passwordForm.repeat}
                  onChange={(e) => setPasswordForm((p) => ({ ...p, repeat: e.target.value }))}
                  data-testid="settings-password-repeat"
                />
              </div>
              {passwordError && (
                <p className="pwd-sheet__error" role="alert" data-testid="settings-password-error">
                  {passwordError}
                </p>
              )}
            </div>

            <div className="sheet-f">
              <button type="button" className="btn btn-soft" onClick={() => vm.setPasswordOpen(false)}>Отмена</button>
              <button type="submit" className="btn btn-primary" disabled={savingPassword} data-testid="settings-password-submit">
                {savingPassword ? 'Сохраняем…' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body,
  );
}
