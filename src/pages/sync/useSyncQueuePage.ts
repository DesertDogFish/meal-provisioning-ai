import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useConfirm } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ToastProvider';
import { useOffline } from '../../hooks/useOffline';
import type { SyncQueueItem } from '../../db/schema';
import { rollbackQueuedEdit } from '../../offline/tripEditRollback';
import { syncQueue } from '../../sync/SyncQueue';
import { syncManager, type SyncState } from '../../sync/SyncManager';
import { loadDirtyChecklistScopes, type PendingChecklistScope } from '../../sync/pendingCount';
import { getSyncSettings, subscribeSyncSettings, type SyncSettings } from '../../sync/syncSettings';
import { STAGE_EVENT } from '../../utils/tripStaging';

import {
  buildHero, buildQueueGroups, dirtyScopeRows, journalForRun, nowTime, type JournalEntry, type QueueRow,
} from './syncQueueModel';

const JOURNAL_KEY = 'pv-sync-journal-mobile';
const JOURNAL_OPEN_KEY = 'pv-sync-journal-open';
const JOURNAL_MAX = 8;

function readJournal(): JournalEntry[] {
  try {
    const raw = sessionStorage.getItem(JOURNAL_KEY);
    const list = raw ? (JSON.parse(raw) as JournalEntry[]) : [];
    return Array.isArray(list) ? list.slice(0, JOURNAL_MAX) : [];
  } catch {
    return [];
  }
}

function writeJournal(entries: JournalEntry[]): void {
  try { sessionStorage.setItem(JOURNAL_KEY, JSON.stringify(entries.slice(0, JOURNAL_MAX))); } catch { /* приватный режим */ }
}

function readJournalOpen(): boolean {
  try { return localStorage.getItem(JOURNAL_OPEN_KEY) === '1'; } catch { return false; }
}

/**
 * Данные/действия мобильного экрана «Синхронизация» (`m-sync.html`).
 *
 * Источник правды — реальная очередь IndexedDB (`syncQueue`) и `syncManager`;
 * журнал — только фактические прогоны в этой сессии (sessionStorage), без демо-записей
 * макета.
 */
export function useSyncQueuePage() {
  const navigate = useNavigate();
  const { online } = useOffline();
  const { showSuccess, showError } = useToast();
  const { confirm, dialog } = useConfirm();

  const [items, setItems] = useState<SyncQueueItem[]>([]);
  /** k1718: не досланные «взято»/факт — их может не быть в общей очереди. */
  const [dirtyScopes, setDirtyScopes] = useState<PendingChecklistScope[]>([]);
  const [sync, setSync] = useState<SyncState>(() => syncManager.getState());
  const [syncSettings, setSyncSettingsState] = useState<SyncSettings>(() => getSyncSettings());
  const [journal, setJournal] = useState<JournalEntry[]>(readJournal);
  const [journalOpen, setJournalOpen] = useState(readJournalOpen);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const reload = useCallback(async () => {
    // Очередь и dirty-области: число на экране должно совпадать с баннером
    // (единое правило счёта — sync/pendingCount). Сначала очередь: её чтение
    // открывает Dexie, иначе список dirty-областей мог бы не дождаться базы.
    const next = await syncQueue.getAll();
    const dirty = await loadDirtyChecklistScopes();
    setItems(next);
    setDirtyScopes(dirty);
    setExpanded((prev) => {
      const merged = new Set(prev);
      next.filter((i) => i.lastError || i.retries > 0 || i.needsAuth).forEach((i) => merged.add(i.id));
      return merged;
    });
    await syncManager.refreshPending();
  }, []);

  useEffect(() => {
    document.title = 'Синхронизация — Провиант';
    return () => { document.title = 'Провиант'; };
  }, []);

  useEffect(() => {
    void reload();
    const unSync = syncManager.subscribe(setSync);
    const unSettings = subscribeSyncSettings(setSyncSettingsState);
    // Смена dirty-флага (досылка «взято»/факта) не меняет очередь, но меняет число.
    const onStage = () => { void reload(); };
    window.addEventListener(STAGE_EVENT, onStage);
    return () => {
      unSync();
      unSettings();
      window.removeEventListener(STAGE_EVENT, onStage);
    };
  }, [reload]);

  const pushJournal = useCallback((entries: JournalEntry[]) => {
    if (!entries.length) return;
    setJournal((prev) => {
      const next = [...entries, ...prev].slice(0, JOURNAL_MAX);
      writeJournal(next);
      return next;
    });
  }, []);

  const runSync = useCallback(async () => {
    if (!online) { showError('Нет сети — синхронизация невозможна'); return; }
    const result = await syncManager.forceSync();
    await reload();
    pushJournal(journalForRun(result));
    if (result.skipped) { showError('Синхронизация уже идёт'); return; }
    if (result.failed > 0) { showError(`Отправлено ${result.sent}, осталось ${result.failed}`); return; }
    if (result.dropped > 0) { showSuccess(`Снято с учёта: ${result.dropped}`); return; }
    if (result.sent > 0) { showSuccess(`Синхронизировано: ${result.sent}`); return; }
    showSuccess('Отправлять нечего: очередь пуста');
  }, [online, pushJournal, reload, showError, showSuccess]);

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
      message: 'На сервер она не уйдёт, а локальное изменение откатится к серверному значению. Если правка нужна, внесите её заново.',
      confirmLabel: 'Снять',
      cancelLabel: 'Оставить',
      tone: 'danger',
    });
    if (!ok) return;
    const item = items.find((i) => i.id === row.id);
    const result = item ? await rollbackQueuedEdit(item) : { rolledBack: false };
    if (!item) await syncQueue.remove(row.id);
    await reload();
    pushJournal([{
      time: nowTime(),
      out: 'dropped',
      text: row.title,
      detail: result.rolledBack ? 'Снято вручную — локальная правка откачена' : 'Снято вручную — на сервер не уйдёт',
    }]);
    showSuccess(result.rolledBack ? 'Правка снята, локальное изменение откачено' : 'Правка снята с очереди');
  }, [confirm, items, pushJournal, reload, showSuccess]);

  const toggleJournal = useCallback(() => {
    setJournalOpen((prev) => {
      const next = !prev;
      try { localStorage.setItem(JOURNAL_OPEN_KEY, next ? '1' : '0'); } catch { /* no-op */ }
      return next;
    });
  }, []);

  const groups = useMemo(() => {
    const base = buildQueueGroups(items);
    // Строки своего канала («взято»/факт) идут первыми и не дублируют очередь.
    const extra = dirtyScopeRows(items, dirtyScopes);
    return extra.length > 0 ? { ...base, pending: [...extra, ...base.pending] } : base;
  }, [items, dirtyScopes]);
  const hero = useMemo(() => buildHero({
    online,
    syncing: sync.syncing,
    stuck: groups.stuck.length,
    pending: groups.pending.length,
    lastRunAt: sync.lastRunAt,
  }), [online, sync.syncing, sync.lastRunAt, groups]);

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
    runSync,
    retryRow,
    removeRow,
    toggleRow,
    toggleJournal,
  };
}
