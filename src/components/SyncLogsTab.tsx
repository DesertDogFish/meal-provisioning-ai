/**
 * План plans/2026-10-31-ux-audit-cleanup-dedup.md (п.3): вкладка «Журнал синков»
 * раздела «Интеграции» — полный журнал (фильтры/KPI/таблица/детали запуска)
 * переехал сюда со страницы `SyncLogsPage` (страница и короткий дубль
 * `IntegrationSyncLogs` демонтированы: ОДНА витрина журнала).
 *
 * Кнопка запуска синка — одна и живёт в табе «Настройка» (единственный триггер):
 * отсюда действия «Повторить запуск» — ссылка-действие, переключающая на таб
 * «Настройка» (проп onGoToSettings), без собственного POST.
 *
 * Статус провайдера здесь НЕ дублируется (витрина статуса — таб «Настройка»).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';

import { api, ApiClientError } from '../api/client';
import { formatNum, formatPrice } from '../utils/format';

import { useToast } from './ToastProvider';
import { DatePicker } from './DatePicker';
import Modal from './Modal';
import PageLoader from './PageLoader';
import { Button } from './Button';

// UX-осмотр 31.10 (п.10): числа журнала — через единый ru-формат (запятая, а не toFixed)

interface SyncItem {
  productId: number;
  productName: string;
  externalCode: string;
  priceDate: string;
  oldPrice: number | null;
  newPrice: number | null;
  action: string;
  reason: string | null;
  anomaly: boolean;
}

interface SyncError {
  externalCode: string;
  message: string;
}

/** Запуск синхронизации в полной форме SyncLogDto (GET /admin/sync-logs). */
export interface SyncLog {
  id: number;
  provider: string;
  type: string;
  status: string;
  triggeredBy: string;
  triggeredUserEmail: string;
  startedAt: string;
  finishedAt: string | null;
  durationSeconds: number | null;
  createdCount: number;
  updatedCount: number;
  errorCount: number;
  details: {
    requestCount: number;
    items: SyncItem[];
    errors: SyncError[];
    // Fix-15: фатальная ошибка запуска (вне цикла маппингов)
    fatalError?: string | null;
  } | null;
}

interface Kpi {
  totalRuns: number;
  successRate: number;
  totalUpdated: number;
  totalErrors: number;
}

/** Форма Spring Page/PageResponse: бэкенд отдаёт страницу, старый mock мог массив. */
interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/** Размер страницы журнала; сервер всё равно режет до 200. */
const PAGE_SIZE = 50;

export interface SyncLogsTabProps {
  /** ссылка-действие «запуск синка — в табе Настройка» (единственный триггер) */
  onGoToSettings: () => void;
}

export function SyncLogsTab({ onGoToSettings }: SyncLogsTabProps) {
  const { showError } = useToast();
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [kpi, setKpi] = useState<Kpi | null>(null);
  // bugs-app-ui п.2: loading — флаг ПЕРВОЙ загрузки (тогда и только тогда
  // рендерится PageLoader). Обновления (поллинг RUNNING каждые 2 с, смена
  // фильтров) флаг не трогают: таблица остаётся смонтированной, данные
  // подменяются на месте — витрина больше не мигает.
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState<SyncLog | null>(null);
  // Пагинация журнала (аудит 2026-12, P1-3): раньше грузился весь список.
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  // Текущая страница для поллинга/«ещё» без пересоздания колбэка на каждый ответ.
  const pageRef = useRef(0);

  // Filters
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');

  const loadSyncLogs = useCallback(async (targetPage?: number) => {
    const pageToLoad = targetPage ?? pageRef.current;
    // БЕЗ setLoading(true): повторные вызовы — это «обновление», а не «первая
    // загрузка» (bugs-app-ui п.2). setLoading(false) в finally закрывает только
    // первый прогон (повторно — no-op).
    try {
      const params: Record<string, string> = { page: String(pageToLoad), size: String(PAGE_SIZE) };
      if (filterType) params.type = filterType;
      if (filterStatus) params.status = filterStatus;
      if (filterFrom) params.from = filterFrom;
      if (filterTo) params.to = filterTo;
      const data = await api.get<PageResponse<SyncLog> | SyncLog[]>('/admin/sync-logs', { params });
      // Терпим массив (старый mock): бэкенд теперь отдаёт страницу.
      const content = Array.isArray(data) ? data : (data?.content ?? []);
      const current = Array.isArray(data) ? 0 : (data?.page ?? pageToLoad);
      pageRef.current = current;
      setPage(current);
      setTotalPages(Array.isArray(data) ? 1 : (data?.totalPages ?? 0));
      setTotalElements(Array.isArray(data) ? data.length : (data?.totalElements ?? content.length));
      setSyncLogs(content);
    } catch (error) {
      // R10: сбой виден в логе и тостом; 403 — отдельный человеческий текст
      console.error('Failed to load sync logs:', error);
      setSyncLogs([]);
      setTotalPages(0);
      setTotalElements(0);
      if (error instanceof ApiClientError && error.error.status === 403) {
        showError('Нет прав для просмотра журнала синков');
      } else {
        showError('Не удалось загрузить журнал синков');
      }
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterType, filterStatus, filterFrom, filterTo]);

  const loadKpi = useCallback(async () => {
    try {
      const data = await api.get<Kpi>('/admin/sync-logs/kpi', { params: { days: '7' } });
      setKpi(data);
    } catch (error) {
      console.error('Failed to load KPI:', error);
      setKpi(null);
      if (!(error instanceof ApiClientError && error.error.status === 403)) {
        showError('Не удалось загрузить KPI синхронизаций');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Смена фильтров = новая выборка: с первой страницы.
    pageRef.current = 0;
    void loadSyncLogs(0);
    void loadKpi();
  }, [loadSyncLogs, loadKpi]);

  // Polling for RUNNING status (Fix-15): журнал оживает без F5.
  // Зависим от boolean, а не от массива: иначе таймер пересоздаётся на каждый
  // ответ поллинга. В фоне (document.hidden) сеть не дёргаем.
  const hasRunning = syncLogs.some(log => log.status === 'RUNNING');
  useEffect(() => {
    if (!hasRunning) return;
    const interval = setInterval(() => {
      if (document.hidden) return;
      void loadSyncLogs();
    }, 2000);
    return () => clearInterval(interval);
  }, [hasRunning, loadSyncLogs]);

  const resetFilters = () => {
    setFilterType('');
    setFilterStatus('');
    setFilterFrom('');
    setFilterTo('');
  };

  const formatDate = (dateStr: string) => new Date(dateStr).toLocaleString('ru-RU');

  const formatDuration = (seconds: number | null) =>
    seconds === null ? '—' : `${formatNum(seconds, 1)} с`;

  const getStatusChip = (status: string) => {
    const styles = {
      SUCCESS: { background: 'var(--success-soft)', color: 'var(--wave-600)' },
      // Fix-15: PARTIAL — запуск с ошибками, но часть работы выполнена (янтарный)
      PARTIAL: { background: 'color-mix(in srgb, var(--amber-500) 14%, transparent)', color: 'var(--amber-600)' },
      FAILED: { background: 'var(--danger-soft)', color: 'var(--danger)' },
      RUNNING: { background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', color: 'var(--wave-300)' },
    };
    return (
      <span className="chip-delta" style={styles[status as keyof typeof styles]}>
        {status === 'RUNNING' && <span className="animate-pulse">●</span>} {status}
      </span>
    );
  };

  /**
   * Чип действия по продукту (SyncDetailsBuilder): CREATED / UPDATED / SKIPPED / ERROR.
   */
  const getActionChip = (action: string) => {
    const styles: Record<string, { background: string; color: string }> = {
      UPDATED: { background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', color: 'var(--wave-300)' },
      CREATED: { background: 'var(--success-soft)', color: 'var(--wave-300)' },
      SKIPPED: { background: 'color-mix(in srgb, var(--line-strong) 28%, transparent)', color: 'var(--muted)' },
      ERROR: { background: 'var(--danger-soft)', color: 'var(--danger)' },
    };
    const style = styles[action]
      ?? { background: 'color-mix(in srgb, var(--line-strong) 28%, transparent)', color: 'var(--muted)' };
    return <span className="chip-delta" style={style}>{action}</span>;
  };

  const lastFailed = page === 0 && syncLogs.length > 0 && syncLogs[0].status === 'FAILED';

  return (
    <div className="space-y-6" data-testid="sync-logs-tab">
      {/* KPI Chips */}
      {kpi && (
        <div className="flex gap-3 flex-wrap" data-testid="sync-kpi">
          <div className="chip-delta dim">запусков за 7 дней: {kpi.totalRuns}</div>
          <div className="chip-delta" style={{ background: 'var(--success-soft)', color: 'var(--wave-300)' }}>
            успешность: {formatNum(kpi.successRate, 0)}%
          </div>
          <div className="chip-delta" style={{ background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', color: 'var(--wave-300)' }}>
            обновлено строк: {kpi.totalUpdated}
          </div>
          <div className="chip-delta fire">ошибок: {kpi.totalErrors}</div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex gap-3 items-center flex-wrap">
        <select
          value={filterType}
          onChange={e => setFilterType(e.target.value)}
          aria-label="Фильтр по типу"
          className="px-4 py-2.5 rounded-lg outline-none"
          style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)', minHeight: 'var(--touch-target, 44px)' }}
        >
          <option value="">Тип: все</option>
          <option value="PRICES">PRICES</option>
          <option value="CATALOG">CATALOG</option>
        </select>

        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
          aria-label="Фильтр по статусу"
          className="px-4 py-2.5 rounded-lg outline-none"
          style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)', minHeight: 'var(--touch-target, 44px)' }}
        >
          <option value="">Статус: все</option>
          <option value="RUNNING">RUNNING</option>
          <option value="SUCCESS">SUCCESS</option>
          <option value="PARTIAL">PARTIAL</option>
          <option value="FAILED">FAILED</option>
        </select>

        <DatePicker value={filterFrom || null} onChange={(v) => setFilterFrom(v)} placeholder="С" />
        <DatePicker value={filterTo || null} onChange={(v) => setFilterTo(v)} placeholder="По" />
        <Button variant="ghost" onClick={resetFilters}>Сбросить</Button>
      </div>

      {/* Error Banner: единственный триггер синка — в «Настройке» (ссылка-действие) */}
      {lastFailed && (
        <div className="rounded-xl p-4 flex items-center gap-3" style={{
          background: 'color-mix(in srgb, var(--amber-500) 12%, transparent)',
          border: '1px solid color-mix(in srgb, var(--amber-500) 40%, transparent)',
        }}>
          <AlertCircle size={20} style={{ color: 'var(--amber-300)' }} />
          <span style={{ color: 'var(--amber-300)', fontSize: '13px' }}>
            Последний запуск упал: {syncLogs[0].details?.errors?.[0]?.message || 'Неизвестная ошибка'}
          </span>
          <div style={{ flex: 1 }}></div>
          <Button variant="ghost" onClick={onGoToSettings} data-testid="sync-retry-link">
            Повторить в «Настройке»
          </Button>
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl overflow-hidden" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
        {loading ? (
          <PageLoader />
        ) : syncLogs.length === 0 ? (
          <div className="p-12 text-center">
            <p style={{ color: 'var(--muted)' }}>Ничего не найдено</p>
            <Button variant="ghost" onClick={resetFilters} className="mt-4">Сбросить фильтры</Button>
          </div>
        ) : (
          <div className="mob-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ background: 'var(--elev)' }}>
                <th className="text-left px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Старт</th>
                <th className="text-left px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Длит.</th>
                <th className="text-left px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Тип</th>
                <th className="text-left px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Триггер</th>
                <th className="text-left px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Статус</th>
                <th className="text-right px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Создано</th>
                <th className="text-right px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Обновлено</th>
                <th className="text-right px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Ошибки</th>
                <th className="text-right px-4 py-3 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Действия</th>
              </tr>
            </thead>
            <tbody>
              {syncLogs.map(log => (
                <tr key={log.id} style={{ borderTop: '1px solid var(--border)' }} className={log.status === 'RUNNING' ? 'animate-pulse' : ''} data-testid={`sync-log-row-${log.id}`}>
                  <td className="px-4 py-3" style={{ color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                    {formatDate(log.startedAt)}
                  </td>
                  <td className="px-4 py-3" style={{ color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {formatDuration(log.durationSeconds)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="chip-delta" style={{
                      background: log.type === 'PRICES' ? 'color-mix(in srgb, var(--wave-400) 14%, transparent)' : 'color-mix(in srgb, var(--line-strong) 28%, transparent)',
                      color: log.type === 'PRICES' ? 'var(--wave-300)' : 'var(--muted)',
                    }}>
                      {log.type}
                    </span>
                  </td>
                  <td className="px-4 py-3" style={{ color: 'var(--muted)' }}>
                    {log.triggeredBy === 'MANUAL' ? `вручную: ${log.triggeredUserEmail}` : 'планово'}
                  </td>
                  <td className="px-4 py-3">{getStatusChip(log.status)}</td>
                  <td className="px-4 py-3 text-right" style={{ color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                    {log.createdCount}
                  </td>
                  <td className="px-4 py-3 text-right" style={{ color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                    {log.updatedCount}
                  </td>
                  <td className="px-4 py-3 text-right" style={{
                    color: log.errorCount > 0 ? 'var(--fire)' : 'var(--text)',
                    fontWeight: log.errorCount > 0 ? 'bold' : 'normal',
                    fontVariantNumeric: 'tabular-nums',
                  }}>
                    {log.errorCount}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="ghost" size="sm" onClick={() => setSelectedLog(log)} data-testid={`sync-log-details-${log.id}`}>
                      детали
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}

        {/* Пагинация: страница от сервера, поллинг обновляет её же. */}
        {!loading && totalPages > 1 && (
          <div
            className="flex items-center justify-between gap-3 px-4 py-3"
            style={{ borderTop: '1px solid var(--border)' }}
            data-testid="sync-logs-pagination"
          >
            <span style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>
              Страница {page + 1} из {totalPages} · всего {totalElements}
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" disabled={page <= 0}
                      onClick={() => { void loadSyncLogs(page - 1); }}
                      data-testid="sync-logs-prev">Назад</Button>
              <Button variant="ghost" size="sm" disabled={page >= totalPages - 1}
                      onClick={() => { void loadSyncLogs(page + 1); }}
                      data-testid="sync-logs-next">Вперёд</Button>
            </div>
          </div>
        )}
      </div>

      {/* Drawer — детали запуска */}
      {selectedLog && (
        <Modal onClose={() => setSelectedLog(null)}>
          <div
            className="modal-sheet rounded-2xl w-full max-w-2xl overflow-auto p-6"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>
                Запуск #{selectedLog.id} · {selectedLog.type}
              </h2>
              <button onClick={() => setSelectedLog(null)} className="p-2 rounded-lg hover:bg-white/5" aria-label="Закрыть детали запуска">
                <X size={20} style={{ color: 'var(--muted)' }} />
              </button>
            </div>

            <p style={{ color: 'var(--muted)', fontSize: '12px', marginBottom: '14px' }}>
              {formatDate(selectedLog.startedAt)} · {selectedLog.triggeredBy === 'MANUAL' ? `вручную: ${selectedLog.triggeredUserEmail}` : 'планово'} · {formatDuration(selectedLog.durationSeconds)} · запросов к источнику: {selectedLog.details?.requestCount ?? '—'}
            </p>

            {/* Fix-15: фатальная ошибка запуска — первым блоком */}
            {selectedLog.details?.fatalError && (
              <div className="chip-delta fire" style={{ display: 'block', marginBottom: '12px' }} title={selectedLog.details.fatalError}>
                <b>Фатальная ошибка:</b> {selectedLog.details.fatalError}
              </div>
            )}

            {/* Items */}
            {selectedLog.details?.items && selectedLog.details.items.length > 0 ? (
              <div className="mob-scroll">
              <table className="w-full text-sm mb-4">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    <th className="text-left py-2 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Продукт</th>
                    <th className="text-left py-2 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Дата цены</th>
                    <th className="text-left py-2 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Старая → новая</th>
                    <th className="text-left py-2 font-bold" style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>Действие</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedLog.details.items.map((item, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td className="py-2">
                        <b style={{ color: 'var(--text)' }}>{item.productName}</b>
                        {item.anomaly && <span className="chip-delta fire" style={{ marginLeft: '8px' }}>⚑</span>}
                        <div style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)' }}>{item.externalCode}</div>
                      </td>
                      <td className="py-2" style={{ color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {item.priceDate}
                      </td>
                      <td className="py-2" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {item.oldPrice !== null && item.newPrice !== null ? (
                          <>
                            {formatPrice(item.oldPrice)}
                            <span style={{ color: 'var(--muted)', padding: 'var(--sp-1) var(--sp-2)' }}>→</span>
                            <b style={{ color: item.newPrice > item.oldPrice ? 'var(--danger)' : 'var(--wave-300)' }}>
                              {formatPrice(item.newPrice)}
                            </b>
                          </>
                        ) : (
                          <span style={{ color: 'var(--muted)' }}>—</span>
                        )}
                      </td>
                      <td className="py-2">
                        {getActionChip(item.action)}
                        {item.reason && (
                          <div style={{ color: 'var(--muted)', fontSize: 'var(--fs-caption)', marginTop: '4px' }}>
                            {item.reason}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            ) : (
              <p style={{ color: 'var(--muted)' }}>Постатейных данных нет.</p>
            )}

            {/* Errors */}
            {selectedLog.details?.errors && selectedLog.details.errors.length > 0 && (
              <div className="mt-4">
                <b style={{ color: 'var(--muted)', fontSize: '12px' }}>Ошибки</b>
                {selectedLog.details.errors.map((err, idx) => (
                  /* Fix-11 (п.9): длинные сообщения режем до 160 символов; полный текст — в title */
                  <div key={idx} className="chip-delta fire" style={{ display: 'block', marginTop: '6px' }} title={err.message}>
                    {err.externalCode} · {err.message && err.message.length > 160
                      ? `${err.message.slice(0, 160)}…`
                      : err.message}
                  </div>
                ))}
              </div>
            )}

            {/* Actions: запуск — только из «Настройки» (единственный триггер, cleanup-п.3) */}
            <div className="flex gap-3 mt-6">
              <Button variant="primary" onClick={() => { setSelectedLog(null); onGoToSettings(); }} className="flex-1" data-testid="sync-drawer-goto-settings">
                Повторить запуск (в «Настройке»)
              </Button>
              <Button variant="ghost" onClick={() => setSelectedLog(null)} className="flex-1">
                Закрыть
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default SyncLogsTab;
