import type { useSettingsPage } from '../../useSettingsPage';

type Vm = ReturnType<typeof useSettingsPage>;

/** Секция «Профиль» — `m-settings.html:16–21`: имя и логин только читаются. */
export default function ProfileSection({ vm }: { vm: Vm }) {
  return (
    <>
      <div className="card-label">Профиль</div>
      <div className="card">
        <div className="row">
          <div className="row-name">
            Имя
            <div className="row-meta">видно в походах</div>
          </div>
          <span className="row-val" data-testid="settings-name">
            {vm.loading ? '…' : (vm.displayName || '—')}
          </span>
        </div>
        <div className="row">
          <div className="row-name">
            Логин
            <div className="row-meta">почта для входа, изменить нельзя</div>
          </div>
          <span className="row-val muted" data-testid="settings-email">{vm.user?.email ?? '—'}</span>
        </div>
        <div className="row">
          <div className="row-name">
            Пароль
            <div className="row-meta">текущий пароль и новый</div>
          </div>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => vm.openPassword()}
            data-testid="settings-change-password"
          >
            Изменить
          </button>
        </div>
      </div>
    </>
  );
}
