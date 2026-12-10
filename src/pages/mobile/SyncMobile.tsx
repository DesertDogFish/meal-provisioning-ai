import { Link } from 'react-router-dom';

import { useSyncQueuePage } from '../sync/useSyncQueuePage';
import SyncHelpSection from './sync/SyncHelpSection';
import SyncHero from './sync/SyncHero';
import SyncJournalSection from './sync/SyncJournalSection';
import SyncQueueSection from './sync/SyncQueueSection';

import '../../styles/sync-mobile.css';

/**
 * Мобильная «Синхронизация» — 1:1 `provisions/design-lab/m-sync.html`:
 * `.topbar` (назад · заголовок · настройки) → `.sync-page[data-view=mobile]`
 * (hero, секции очереди, журнал, «Что происходит само»).
 *
 * Гейт — `settings-m-sync` (пустая очередь: mock переключается в state=empty,
 * приложение на свежем контексте тоже пустое). Строки очереди проверяются
 * интерактивно на реальных записях — см. `tasks/mock-port-settings.md`.
 */
export default function SyncMobile() {
  const vm = useSyncQueuePage();
  const { hero, groups, journal, journalOpen, expanded, syncSettings, dialog } = vm;

  return (
    <div className="sync-m" data-testid="m-sync">
      <div className="topbar">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={() => vm.navigate('/more')}>
          {/* SVG дословно из m-sync.html:17 */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h1>Синхронизация</h1>
        <Link className="icon-btn" to="/settings" aria-label="Настройки синхронизации" data-testid="sync-settings-link">
          {/* SVG дословно из m-sync.html:21 */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </Link>
      </div>

      <div className="view">
        <div className="sync-page" data-view="mobile" data-testid="sync-page">
          <SyncHero hero={hero} onAct={() => { void vm.runSync(); }} />

          <div id="syncLists">
            <SyncQueueSection
              title="Не отправлено"
              rows={groups.stuck}
              expanded={expanded}
              onToggle={vm.toggleRow}
              onRetry={(row) => void vm.retryRow(row)}
              onRemove={(row) => void vm.removeRow(row)}
            />
            <SyncQueueSection
              title="Ждут отправки"
              rows={groups.pending}
              expanded={expanded}
              onToggle={vm.toggleRow}
              onRetry={(row) => void vm.retryRow(row)}
              onRemove={(row) => void vm.removeRow(row)}
            />
          </div>

          <SyncJournalSection entries={journal} open={journalOpen} onToggle={vm.toggleJournal} />

          <SyncHelpSection
            intervalMin={syncSettings.intervalMin}
            enabled={syncSettings.enabled}
          />
        </div>
      </div>

      {dialog}
    </div>
  );
}
