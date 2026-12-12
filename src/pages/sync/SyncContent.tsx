import { resolveScreenState } from '../../components/ScreenState';
import SyncHelpSection from '../mobile/sync/SyncHelpSection';
import SyncHero from '../mobile/sync/SyncHero';
import SyncJournalSection from '../mobile/sync/SyncJournalSection';
import SyncQueueSection from '../mobile/sync/SyncQueueSection';

import { useSyncQueuePage } from './useSyncQueuePage';

type Vm = ReturnType<typeof useSyncQueuePage>;

/**
 * k1707 (срез B): ОДИН контент для десктопа и мобайла.
 *
 * До среза B эта разметка жила инлайн в `SyncMobile`; записи меню экрана
 * (hero → «Не отправлено» → «Ждут отправки» → журнал → «Что происходит само»)
 * одинаковы в обоих макетах — `sync-web.html:38-64` и `m-sync.html:26-52`,
 * отличается только оболочка (шапка страницы против `.topbar`).
 *
 * Данные — из того же хука `useSyncQueuePage`, который контейнер передаёт
 * сюда как `vm`: экраны не читают очередь по отдельности и не расходятся.
 */
export default function SyncContent({ vm, view }: { vm: Vm; view: 'desktop' | 'mobile' }) {
  const {
    hero, groups, journal, journalOpen, expanded, syncSettings, loading, error, reloadPage,
  } = vm;
  const queueIsEmpty = groups.stuck.length === 0 && groups.pending.length === 0;
  // k1997: состояния экрана через единый контракт (ScreenState). Каждое — по одному
  // входу, чтобы поведение осталось ровно прежним; приоритет описан в контракте.
  const loadingState = resolveScreenState({ loading });
  const errorState = resolveScreenState({ error });
  const emptyState = resolveScreenState({ empty: queueIsEmpty });

  return (
    <div className="sync-page" data-view={view} data-testid="sync-page">
      <SyncHero hero={hero} onAct={() => { void vm.runSync(); }} />

      {loadingState === 'loading' && (
        <div className="sync-loading" data-testid="sync-loading" role="status">Загружаем очередь…</div>
      )}
      {errorState === 'error' && (
        <div className="sync-load-error" data-testid="sync-error" role="alert">
          <p className="sync-err">{error}</p>
          <button type="button" className="sync-tbtn" onClick={() => { void reloadPage(); }} data-testid="sync-error-retry">
            Повторить
          </button>
        </div>
      )}

      <div id="syncLists" data-testid={emptyState === 'empty' ? 'sync-empty' : undefined}>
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
  );
}
