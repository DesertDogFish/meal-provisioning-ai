import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useConfirm } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ToastProvider';
import { useOffline } from '../../hooks/useOffline';
import type { SyncJournalRow, SyncQueueItem } from '../../db/schema';
import { rollbackQueuedEdit } from '../../offline/tripEditRollback';
import { syncQueue } from '../../sync/SyncQueue';
import { syncManager, type SyncState } from '../../sync/SyncManager';
import { loadDirtyChecklistScopes, type PendingChecklistScope } from '../../sync/pendingCount';
import { appendJournal, JOURNAL_CHANGED_EVENT, listJournal } from '../../sync/syncJournal';
import { getSyncSettings, subscribeSyncSettings, type SyncSettings } from '../../sync/syncSettings';
import { STAGE_EVENT } from '../../utils/tripStaging';

import {
  buildHero, buildQueueGroups, dirtyScopeRows, isBlockedItem, journalEntryOf, type JournalEntry, type QueueRow,
} from './syncQueueModel';

const JOURNAL_OPEN_KEY = 'pv-sync-journal-open';

function readJournalOpen(): boolean {
  try { return localStorage.getItem(JOURNAL_OPEN_KEY) === '1'; } catch { return false; }
}

/**
 * Данные/действия экрана «Синхронизация» (`m-sync.html`).
 *
 * Источник правды один: очередь IndexedDB (`syncQueue`), состояние `syncManager`
 * и реальный журнал `syncJournal` (те же записи, что пишет SyncManager). Экран
 * ничего не переформатирует сам: строки журнала приходят из модели.
 */
export function useSyncQueuePage() {
  const navigate = useNavigate();
  const { online } = useOffline();
  const { showSuccess, showError } = useToast();
  const { confirm, dialog } = useConfirm();

  const [items, setItems] = useState<SyncQueueItem[]>([]);
  /** k1718: не досланные «взято»/факт — их может не быть в общей очереди. */
  const [dirtyScopes, setDirtyScopes] = useState<PendingChecklistScope[]>([]);
  const [journalRows, setJournalRows] = useState<SyncJournalRow[]>([]);
  const [sync, setSync] = useState<SyncState>(() => syncManager.getState());
  const [syncSettings, setSyncSettingsState] = useState<SyncSettings>(() => getSyncSettings());
  const [journalOpen, setJournalOpen] = useState(readJournalOpen);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadJournal = useCallback(async () => {
    // Журнал необязателен: его сбой не должен ронять экран (listJournal уже
    // возвращает [] при недоступной IndexedDB).
    try {
      setJournalRows(await listJournal());
    } catch {
      setJournalRows([]);
    }
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Сначала очередь: её чтение открывает Dexie для остальных чтений.
      const next = await syncQueue.getAll();
      const dirty = await loadDirtyChecklistScopes();
      setItems(next);
      setDirtyScopes(dirty);
      setExpanded((prev) => {
        const merged = new Set(prev);
        next.filter((i) => isBlockedItem(i)).forEach((i) => merged.add(i.id));
        return merged;
      });
      await syncManager.refreshPending();
      await loadJournal();
    } catch (cause) {
      console.error('sync page: не удалось прочитать очередь', cause);
      setError('Не удалось прочитать очередь синхронизации. Проверьте связь и повторите.');
    } finally {
      setLoading(false);
    }
  }, [loadJournal]);

  useEffect(() => {
    document.title = 'Синхронизация — Провиант';
    return () => { document.title = 'Провиант'; };
  }, []);

  useEffect(() => {
    void reload();
    const unSync = syncManager.subscribe(setSync);
    const unSettings = subscribeSyncSettings(setSyncSettingsState);
    const onStage = () => { void reload(); };
    const onJournal = () => { void loadJournal(); };
    window.addEventListener(STAGE_EVENT, onStage);
    window.addEventListener(JOURNAL_CHANGED_EVENT, onJournal);
    return () => {
      unSync();
      unSettings();
      window.removeEventListener(STAGE_EVENT, onStage);
      window.removeEventListener(JOURNAL_CHANGED_EVENT, onJournal);
    };
  }, [loadJournal, reload]);

  // Текущий элемент макета раскрыт и помечен живой точкой.
  useEffect(() => {
    const id = sync.currentItemId;
    if (!id) return;
    setExpanded((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, [sync.currentItemId]);

  const runSync = useCallback(async () => {
    if (!online) { showError('Нет сети — синхронизация невозможна'); return; }
    const result = await syncManager.forceSync();
    await reload();
    if (result.skipped) { showError('Синхронизация уже идёт'); return; }
    if (result.failed > 0) { showError(`Отправлено ${result.sent}, осталось ${result.failed}`); return; }
    if (result.dropped > 0) { showSuccess(`Снято с учёта: ${result.dropped}`); return; }
    if (result.sent > 0) { showSuccess(`Синхронизировано: ${result.sent}`); return; }
    showSuccess('Отправлять нечего: очередь пуста');
  }, [online, reload, showError, showSuccess]);

  const retryRow = useCallback(async (row: QueueRow) => {
    if (!online) {
      showError('Нет сети — повторим, когда появится связь');
      return;
    }
    // «Повторить» — единственный выход из карантина (`stuckAt`): политика
    // ретраев намеренно не отправляет застрявшее сама.
    await syncQueue.clearQuarantine(row.id);
    showSuccess(`Пробуем ещё раз: ${row.title}`);
    await runSync();
  }, [online, runSync, showError, showSuccess]);

  const toggleRow = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const removeRow = useCallback(async (row: QueueRow) => {
    const ok = await confirm({
      title: 'Снять правку?',
      message: 'На сервер она не уйдёт. Если правка нужна, внесите её заново.',
      confirmLabel: 'Снять',
      cancelLabel: 'Оставить',
      tone: 'danger',
    });
    if (!ok) return;
    const item = items.find((i) => i.id === row.id);
    const result = item ? await rollbackQueuedEdit(item) : { rolledBack: false };
    if (!item) await syncQueue.remove(row.id);
    if (item) {
      await appendJournal('dropped', {
        entityType: item.entityType,
        entityId: item.entityId,
        detail: result.rolledBack
          ? 'Снято вручную — локальная правка откачена'
          : 'Снято вручную — на сервер не уйдёт',
      });
    }
    await reload();
    showSuccess(result.rolledBack ? 'Правка снята, локальное изменение откачено' : 'Правка снята с очереди');
  }, [confirm, items, reload, showSuccess]);

  const toggleJournal = useCallback(() => {
    setJournalOpen((prev) => {
      const next = !prev;
      try { localStorage.setItem(JOURNAL_OPEN_KEY, next ? '1' : '0'); } catch { /* no-op */ }
      return next;
    });
  }, []);

  const groups = useMemo(() => {
    const base = buildQueueGroups(items, sync.currentItemId);
    // Строки своего канала («взято»/факт) идут первыми и не дублируют очередь.
    const extra = dirtyScopeRows(items, dirtyScopes);
    return extra.length > 0 ? { ...base, pending: [...extra, ...base.pending] } : base;
  }, [items, dirtyScopes, sync.currentItemId]);

  const hero = useMemo(() => buildHero({
    online,
    syncing: sync.syncing,
    stuck: groups.stuck.length,
    pending: groups.pending.length,
    auth: sync.authWaiting,
    lastRunAt: sync.lastRunAt,
    runDone: sync.runDone,
    runTotal: sync.runTotal,
  }), [online, sync, groups]);

  const journal: JournalEntry[] = useMemo(() => journalRows.map(journalEntryOf), [journalRows]);

  return {
    navigate,
    online,
    sync,
    syncSettings,
    groups,
    hero,
    journal,
    journalOpen,
    expanded,
    dialog,
    loading,
    error,
    reloadPage: reload,
    runSync,
    retryRow,
    removeRow,
    toggleRow,
    toggleJournal,
  };
}
