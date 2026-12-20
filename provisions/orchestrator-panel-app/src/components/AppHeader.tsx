interface AppHeaderProps {
  active?: string;
}

export function AppHeader({ active = 'board' }: AppHeaderProps) {
  return (
    <header className="app-header">
      <a className="app-brand" href="/01-shell" aria-label="Оркестратор — каркас панели">
        <span className="app-brand-mark" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="2.4" />
            <circle cx="5" cy="6" r="1.8" />
            <circle cx="19" cy="6" r="1.8" />
            <circle cx="5" cy="18" r="1.8" />
            <circle cx="19" cy="18" r="1.8" />
            <path d="M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9" />
          </svg>
        </span>
        <span className="app-brand-name">Оркестратор</span>
      </a>

      <nav className="app-tabs" data-active={active} aria-label="Разделы оркестратора">
        <a className="app-tab t-board" href="/02-board">Доска</a>
        <a className="app-tab t-metrics" href="/04-metrics">Метрики</a>
        <a className="app-tab t-journal" href="/05-journal">Журнал</a>
        <a className="app-tab t-settings" href="/06-settings">Настройки</a>
      </nav>

      <div className="app-header-right">
        <button className="app-project" type="button" aria-label="Проект: meal-provisioning">
          <i className="i i-folder" aria-hidden="true" />
          <span className="app-project-name">meal-provisioning</span>
          <i className="i i-chev-down" aria-hidden="true" />
        </button>
        <a className="app-bell" href="/08-notifications" aria-label="Уведомления, 3 непрочитанных">
          <i className="i i-bell" aria-hidden="true" />
          <span className="app-bell-count" aria-hidden="true">3</span>
        </a>
        <details className="app-profile">
          <summary className="app-avatar" aria-label="Профиль — DD">DD</summary>
          <div className="app-profile-menu">
            <div className="app-profile-id">
              <span className="app-avatar" aria-hidden="true">DD</span>
              <span className="app-profile-meta">
                <strong>Владелец</strong>
                <span>DD · meal-provisioning</span>
              </span>
            </div>
            <a className="app-profile-link" href="/06-settings">
              <i className="i i-sliders" aria-hidden="true" />Настройки оркестратора
            </a>
            <a className="app-profile-link" href="/08-notifications">
              <i className="i i-bell" aria-hidden="true" />Уведомления
            </a>
            <p className="app-profile-foot">Версия 1.0 · локальный режим</p>
          </div>
        </details>
      </div>
    </header>
  );
}
