/* D3 · общая шапка панели: бренд, табы, проект, тема, боковая панель, уведомления, профиль. */
import { Link, useLocation } from 'react-router-dom';
import { usePanel } from './panelStore';
import { useTheme } from './ThemeProvider';

type Tab = 'board' | 'metrics' | 'journal' | 'settings';

function activeTab(pathname: string): Tab {
  if (pathname.startsWith('/metrics')) return 'metrics';
  if (pathname.startsWith('/journal')) return 'journal';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'board';
}

export function ShellHeader() {
  const { state } = usePanel();
  const theme = useTheme();
  const location = useLocation();
  const unread = state.notifications.filter((n) => !n.read).length;
  const active = activeTab(location.pathname);
  const themeLabel = theme.choice === 'system' ? 'системная' : theme.choice === 'light' ? 'светлая' : 'тёмная';

  return (
    <header className="app-header">
      <Link className="app-brand" to="/board" aria-label="Оркестратор — доска">
        <span className="app-brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="2.4" />
            <circle cx="5" cy="6" r="1.8" />
            <circle cx="19" cy="6" r="1.8" />
            <circle cx="5" cy="18" r="1.8" />
            <circle cx="19" cy="18" r="1.8" />
            <path d="M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9" />
          </svg>
        </span>
        <span className="app-brand-name">Оркестратор</span>
      </Link>

      <nav className="app-tabs" data-active={active} aria-label="Разделы оркестратора">
        <Link className="app-tab t-board" to="/board">Доска</Link>
        <Link className="app-tab t-metrics" to="/metrics">Метрики</Link>
        <Link className="app-tab t-journal" to="/journal">Журнал</Link>
        <Link className="app-tab t-settings" to="/settings">Настройки</Link>
      </nav>

      <div className="app-header-right">
        <button className="app-project" type="button" aria-label="Проект: meal-provisioning">
          <i className="i i-folder" aria-hidden="true" />
          <span className="app-project-name">meal-provisioning</span>
          <i className="i i-chev-down" aria-hidden="true" />
        </button>
        <button
          className="btn-icon tip"
          type="button"
          data-tip={'Тема: ' + themeLabel}
          aria-label={'Переключить тему (сейчас ' + themeLabel + ')'}
          onClick={theme.cycle}
        >
          <i className={'i ' + (theme.resolved === 'dark' ? 'i-moon' : 'i-sun')} aria-hidden="true" />
        </button>
        <Link className="btn-icon tip" to="/sidebar" data-tip="Боковая панель S7" aria-label="Боковая панель">
          <i className="i i-panel-right" aria-hidden="true" />
        </Link>
        <Link className="app-bell" to="/notifications" aria-label={'Уведомления, ' + unread + ' непрочитанных'}>
          <i className="i i-bell" aria-hidden="true" />
          {unread > 0 ? <span className="app-bell-count" aria-hidden="true">{unread}</span> : null}
        </Link>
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
            <Link className="app-profile-link" to="/settings">
              <i className="i i-sliders" aria-hidden="true" />Настройки оркестратора
            </Link>
            <Link className="app-profile-link" to="/notifications">
              <i className="i i-bell" aria-hidden="true" />Уведомления
            </Link>
            <p className="app-profile-foot">Версия 1.0 · локальный режим</p>
          </div>
        </details>
      </div>
    </header>
  );
}
