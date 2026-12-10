import { ShieldCheck } from 'lucide-react';

import { Button } from '../../components/Button';
import Modal from '../../components/Modal';
import type { useSettingsPage } from '../useSettingsPage';

type Vm = ReturnType<typeof useSettingsPage>;

/**
 * Форма смены пароля (общая для веба и мобильного).
 *
 * В мобильном макете `m-settings.html` кнопка «Изменить» показывает тост
 * «Письмо для смены пароля отправлено», но эндпоинта письма в бэкенде нет:
 * есть только `POST /users/me/password` (текущий + новый). Поэтому кнопка
 * открывает реальную форму, а не имитирует письмо — см. «Не подтверждено»
 * в `tasks/mock-port-settings.md`.
 */
export default function SettingsPasswordModal({ vm }: { vm: Vm }) {
  if (!vm.passwordOpen) return null;
  return (
    <Modal onClose={() => vm.setPasswordOpen(false)}>
      <form className="settings-modal" onSubmit={vm.savePassword} aria-label="Смена пароля">
        <h2 className="settings-modal__title"><ShieldCheck size={18} aria-hidden /> Смена пароля</h2>
        <label className="settings-field">
          <span>Текущий пароль</span>
          <input
            type="password"
            aria-label="Текущий пароль"
            autoComplete="current-password"
            value={vm.passwordForm.current}
            onChange={(e) => vm.setPasswordForm((p) => ({ ...p, current: e.target.value }))}
            data-testid="settings-password-current"
          />
        </label>
        <label className="settings-field">
          <span>Новый пароль</span>
          <input
            type="password"
            aria-label="Новый пароль"
            autoComplete="new-password"
            value={vm.passwordForm.next}
            onChange={(e) => vm.setPasswordForm((p) => ({ ...p, next: e.target.value }))}
            data-testid="settings-password-next"
          />
        </label>
        <label className="settings-field">
          <span>Повторите новый пароль</span>
          <input
            type="password"
            aria-label="Повторите новый пароль"
            autoComplete="new-password"
            value={vm.passwordForm.repeat}
            onChange={(e) => vm.setPasswordForm((p) => ({ ...p, repeat: e.target.value }))}
            data-testid="settings-password-repeat"
          />
        </label>
        {vm.passwordError && <p className="settings-modal__error" role="alert" data-testid="settings-password-error">{vm.passwordError}</p>}
        <div className="settings-modal__actions">
          <Button variant="ghost" type="button" onClick={() => vm.setPasswordOpen(false)}>Отмена</Button>
          <Button variant="primary" type="submit" disabled={vm.savingPassword} data-testid="settings-password-submit">{vm.savingPassword ? 'Сохраняем…' : 'Сохранить'}</Button>
        </div>
      </form>
    </Modal>
  );
}
