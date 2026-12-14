/**
 * k3172: доступ к api журнала синхронизаций - в hooks, а не в components.
 */
import { api, ApiClientError } from '../api/client';

/** Страница журнала синков (массив - старый мок, объект - бэкенд). */
export async function fetchSyncLogs<T>(params: Record<string, string>): Promise<T> {
  return api.get<T>('/admin/sync-logs', { params });
}

/** KPI синхронизаций за период. */
export async function fetchSyncLogsKpi<T>(days: string): Promise<T> {
  return api.get<T>('/admin/sync-logs/kpi', { params: { days } });
}

/** 403 от сервера - отдельный человеческий текст вместо общего «не загрузилось». */
export function isForbiddenError(error: unknown): boolean {
  return error instanceof ApiClientError && error.error.status === 403;
}
