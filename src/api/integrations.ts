import { api } from './client';

/**
 * Задача product-nomenclature-хвост «убрать any» (решение владельца 04.12.2026).
 *
 * Интеграции и журнал синков. Типы описаны по РЕАЛЬНЫМ полям, которые читает
 * `IntegrationsPage` — раньше здесь стоял `any`, и опечатка в имени поля
 * (`log.updatedCont` вместо `updatedCount`) давала тихо `undefined` в UI,
 * а не ошибку компиляции.
 */

export interface Integration {
  id: string | number;
  provider: string;
  /** CONNECTED | DISCONNECTED и т.п. */
  status: string;
  available?: boolean;
  lastSyncAt?: string | null;
  [extra: string]: unknown;
}

export type SyncLogStatus = 'RUNNING' | 'SUCCESS' | 'ERROR' | 'PARTIAL';

export interface SyncLog {
  id: string | number;
  status: SyncLogStatus | string;
  createdCount?: number | null;
  updatedCount?: number | null;
  errorCount?: number | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  [extra: string]: unknown;
}

/** Результат запуска синка: id записи журнала и текст ошибки, если была. */
export interface SyncRunResult {
  logId?: string | number | null;
  status?: string;
  errorMessage?: string | null;
  available?: boolean;
  [extra: string]: unknown;
}

interface PageLike<T> {
  content?: T[];
}

export async function getIntegrations(): Promise<Integration[]> {
  const data = await api.get<Integration[] | PageLike<Integration>>('/admin/integrations');
  return Array.isArray(data) ? data : (data?.content ?? []);
}

export async function getSyncLogs(params?: Record<string, string | number>): Promise<SyncLog[]> {
  // Параметры запроса уходят в query-string — приводим к строкам здесь,
  // а не полагаемся на неявное приведение в клиенте.
  const normalized: Record<string, string> | undefined = params
    ? Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))
    : undefined;
  const data = await api.get<SyncLog[] | PageLike<SyncLog>>('/admin/integrations/sync-logs', { params: normalized });
  return Array.isArray(data) ? data : (data?.content ?? []);
}

export async function connectRosstat(): Promise<SyncRunResult> {
  return api.post<SyncRunResult>('/admin/integrations/ROSSTAT/connect');
}

export async function disconnectRosstat(): Promise<SyncRunResult> {
  return api.post<SyncRunResult>('/admin/integrations/ROSSTAT/disconnect');
}

export async function syncRosstatPrices(): Promise<SyncRunResult> {
  return api.post<SyncRunResult>('/admin/integrations/ROSSTAT/sync/prices');
}

export async function uploadRosstatFile(file: File): Promise<SyncRunResult> {
  return api.postFile<SyncRunResult>('/admin/integrations/ROSSTAT/upload', file);
}
