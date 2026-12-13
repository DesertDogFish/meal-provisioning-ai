import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '../../api/client';
import { connectRosstat, disconnectRosstat, syncRosstatPrices } from '../../api/integrations';
import type { SyncRunResult } from '../../api/integrations';
import { formatFileSize } from '../../utils/fileSize';
import { useToast } from '../../components/ToastProvider';
import { errorDetail, errorStatus } from '../../utils/apiError';
import { pluralize } from '../../utils/pluralize';

import type { IntegrationInfo } from './types';

export type IntegrationsTab = 'settings' | 'logs' | 'import';
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Запись журнала синков — поля контракта `SyncLogDto` (k1239). */
export interface SyncLogEntry {
  id: number;
  status: string;
  createdCount: number;
  updatedCount: number;
  errorCount: number;
  /** `ROSSTAT` — для подписи провайдера в мобильном журнале. */
  provider?: string | null;
  type?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export function parseTab(raw: string | null): IntegrationsTab {
  return raw === 'logs' || raw === 'import' ? raw : 'settings';
}

export function useIntegrationsPage() {
  const { showError, showSuccess } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTabState] = useState<IntegrationsTab>(() => parseTab(searchParams.get('tab')));
  const [integrations, setIntegrations] = useState<IntegrationInfo[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [watchedLogId, setWatchedLogId] = useState<number | null>(null);

  const setTab = (t: IntegrationsTab) => {
    setTabState(t);
    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.set('tab', t); return next; }, { replace: true });
  };

  const extractErrorMessage = (error: unknown): string => errorDetail(error) ?? 'Неизвестная ошибка';
  const isFailureEnvelope = (response: unknown): boolean => {
    const status = errorStatus(response); return status != null && status >= 400;
  };
  const handleApiError = (error: unknown, fallback: string) => {
    const msg = extractErrorMessage(error);
    if (/not connected|Provider is not connected/i.test(msg)) {
      showError('Интеграция не подключена — сначала подключите её, чтобы обновлять цены'); return;
    }
    showError(msg || fallback);
  };

  const loadIntegrations = useCallback(async () => {
    try { setIntegrations(await api.get<IntegrationInfo[]>('/admin/integrations')); }
    catch (error) { console.error('Failed to load integrations:', error); setIntegrations([]); showError('Не удалось загрузить список интеграций'); }
  }, [showError]);

  const loadSyncLogs = useCallback(async () => {
    try { setSyncLogs(await api.get<SyncLogEntry[]>('/admin/integrations/sync-logs')); }
    catch (error) { console.error('Failed to load sync logs:', error); setSyncLogs([]); showError('Не удалось загрузить журнал синков'); }
  }, [showError]);

  useEffect(() => { void loadIntegrations(); void loadSyncLogs(); }, [loadIntegrations, loadSyncLogs]);

  const rosstatIntegration = integrations.find(i => i.provider === 'ROSSTAT');
  const hasRunningSync = syncLogs.some(l => l.status === 'RUNNING');

  /**
   * k1239: `successMessage` — для мобильного экрана (макет: тост «Подключено»);
   * веб-версия вызывает без аргумента и получает прежний текст.
   */
  const handleConnect = async (successMessage = 'Успешно подключено') => {
    setLoading(true);
    try {
      const result = await connectRosstat();
      const failedByStatus = result?.status === 'ERROR' || result?.available === false;
      if (failedByStatus) showError(`Ошибка: ${result?.errorMessage || extractErrorMessage(result) || 'Неизвестная ошибка'}`);
      else if (isFailureEnvelope(result)) showError(`Ошибка: ${extractErrorMessage(result) || 'Неизвестная ошибка'}`);
      else if (result?.errorMessage && !/^connected successfully$/i.test(result.errorMessage)) showError(`Ошибка: Не удалось подключиться: ${result.errorMessage}`);
      else showSuccess(successMessage);
      await loadIntegrations();
    } catch (error) { console.error('Failed to connect:', error); handleApiError(error, 'Не удалось подключиться'); }
    finally { setLoading(false); }
  };

  const handleDisconnect = async () => {
    setLoading(true);
    try {
      const result = await disconnectRosstat();
      if (isFailureEnvelope(result)) showError(extractErrorMessage(result)); else showSuccess('Отключено');
      await loadIntegrations();
    } catch (error) { console.error('Failed to disconnect:', error); handleApiError(error, 'Не удалось отключить'); }
    finally { setLoading(false); }
  };

  /** k1239: `successMessage` — мобильный экран показывает текст макета «Синхронизация запущена». */
  const handleSyncPrices = async (successMessage?: string) => {
    setSyncing(true);
    try {
      const result = await syncRosstatPrices();
      if (isFailureEnvelope(result)) { showError(extractErrorMessage(result)); setSyncing(false); return; }
      showSuccess(successMessage ?? `Синхронизация цен запущена${result?.logId != null ? ` (задача #${result.logId})` : ''}`);
      await loadSyncLogs();
      if (result?.logId != null) { const n = Number(result.logId); if (Number.isFinite(n)) setWatchedLogId(n); }
      await loadIntegrations();
    } catch (error) { console.error('Failed to sync prices:', error); handleApiError(error, 'Не удалось обновить цены'); setSyncing(false); }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setFileError(null);
    if (!file) { setSelectedFile(null); return; }
    if (file.size === 0) { setSelectedFile(null); setFileError('Файл пуст — скачайте выгрузку ЕМИСС заново'); return; }
    if (file.size > MAX_UPLOAD_BYTES) { setSelectedFile(null); setFileError(`Файл ${formatFileSize(file.size)} — больше лимита ${formatFileSize(MAX_UPLOAD_BYTES)}`); return; }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true); setFileError(null);
    try {
      const result = await api.postFile<SyncRunResult>('/admin/integrations/ROSSTAT/upload', selectedFile);
      if (isFailureEnvelope(result)) { showError(extractErrorMessage(result)); setUploading(false); return; }
      showSuccess(`Файл «${selectedFile.name}» принят, цены пересчитываются${result?.logId != null ? ` (задача #${result.logId})` : ''}`);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadSyncLogs();
      if (result?.logId != null) { const n = Number(result.logId); if (Number.isFinite(n)) setWatchedLogId(n); }
      await loadIntegrations();
    } catch (error) { console.error('Failed to upload snapshot:', error); handleApiError(error, 'Не удалось загрузить файл'); setUploading(false); }
  };

  useEffect(() => {
    if (watchedLogId == null && !hasRunningSync) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      void loadSyncLogs(); void loadIntegrations();
    }, 2000);
    return () => clearInterval(t);
  }, [hasRunningSync, watchedLogId, loadSyncLogs, loadIntegrations]);

  useEffect(() => {
    if (watchedLogId == null) return;
    const log = syncLogs.find(l => l.id === watchedLogId);
    if (!log) { if (!syncLogs.some(l => l.status === 'RUNNING')) { setWatchedLogId(null); setSyncing(false); setUploading(false); } return; }
    if (log.status === 'RUNNING') return;
    setWatchedLogId(null); setSyncing(false); setUploading(false);
    const recordWords: [string, string, string] = ['запись', 'записи', 'записей'];
    const created = log.createdCount ?? 0;
    const updated = log.updatedCount ?? 0;
    const errors = log.errorCount ?? 0;
    const counts = `создано ${created} ${pluralize(created, recordWords)}, обновлено ${updated} ${pluralize(updated, recordWords)}, ошибок ${errors} ${pluralize(errors, ['ошибка', 'ошибки', 'ошибок'])}`;
    if (log.status === 'SUCCESS') showSuccess(`Синхронизация цен завершена (${counts})`);
    else if (log.status === 'PARTIAL') showError(`Синхронизация завершилась с ошибками (${counts}) — детали в журнале синков`);
    else showError(`Синхронизация не удалась (${counts}) — детали в журнале синков`);
  }, [syncLogs, watchedLogId, showError, showSuccess]);

  return {
    /** k1239: полный список для мобильного экрана (источников может быть больше одного). */
    integrations,
    tab, setTab, syncLogs, loading, syncing, uploading, selectedFile, fileError,
    fileInputRef, rosstatIntegration, hasRunningSync, handleConnect, handleDisconnect,
    handleSyncPrices, handleFileChange, handleUpload,
    clearFile: () => { setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; },
    maxUploadLabel: formatFileSize(MAX_UPLOAD_BYTES),
  };
}
