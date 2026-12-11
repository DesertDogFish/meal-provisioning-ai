import { useNavigate } from 'react-router-dom';

import type { useSettingsPage } from '../useSettingsPage';

import LookSection from './settings/LookSection';
import OfflineSection from './settings/OfflineSection';
import PasswordSheet from './settings/PasswordSheet';
import ProfileSection from './settings/ProfileSection';
import UnitsSection from './settings/UnitsSection';

import '../../styles/settings-mobile.css';

type Vm = ReturnType<typeof useSettingsPage>;

/**
 * Мобильные «Настройки» — 1:1 `provisions/design-lab/m-settings.html`:
 * `.topbar` (назад + h1) → `.view` с четырьмя секциями (`card-label` + `.card`).
 *
 * Гейт — `settings-m` в `scripts/parity/selector-map.json`. Десктопная версия
 * (`SettingsWebView`) не меняется: выбор вида — в `SettingsPage`.
 */
export default function SettingsMobile({ vm }: { vm: Vm }) {
  const navigate = useNavigate();

  return (
    <div className="settings-m" data-testid="m-settings">
      <div className="topbar">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={() => navigate('/more')}>
          {/* SVG дословно из m-settings.html:14 */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h1>Настройки</h1>
      </div>

      <div className="view">
        {vm.profileError && (
          <div className="card" role="status" data-testid="settings-profile-error">
            <div className="row">
              <div className="row-name">
                Профиль не обновился
                <div className="row-meta">Не удалось обновить профиль с сервера — показаны сохранённые данные.</div>
              </div>
            </div>
          </div>
        )}
        <ProfileSection vm={vm} />
        <LookSection vm={vm} />
        <UnitsSection vm={vm} />
        <OfflineSection vm={vm} />
      </div>

      {vm.passwordOpen && <PasswordSheet vm={vm} />}
      {vm.dialog}
    </div>
  );
}
