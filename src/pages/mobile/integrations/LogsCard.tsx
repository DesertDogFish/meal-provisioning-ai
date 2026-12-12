import type { useIntegrationsPage } from '../../integrations/useIntegrationsPage';
import { pluralize } from '../../../utils/pluralize';

import { formatSyncTime } from './syncTime';

type LogEntry = ReturnType<typeof useIntegrationsPage>['syncLogs'][number];

/** Подписи провайдеров — как в макете («ЕМИСС · цены»), API отдаёт код `ROSSTAT`. */
const PROVIDER_LABEL: Record<string, string> = {
  ROSSTAT: 'ЕМИСС · цены',
};

const POSITION_WORDS: [string, string, string] = ['позиция', 'позиции', 'позиций'];

/**
 * Текст записи журнала — формат макета:
 * «ЕМИСС · цены — 12 480 позиций, ошибок 0» (m-integrations.html:31).
 *
 * Статусы бэкенда (`PriceSyncService.statusOf` + `SyncLogService`):
 * RUNNING → «синхронизация идёт»; SUCCESS → сводка; PARTIAL → сводка (часть
 * строк с ошибками, работа выполнена); **FAILED** (и любой неизвестный статус) —
 * отказ: сводка с нулями маскировала бы его под успех. Текста ошибки в
 * `SyncLogDto` нет (контракт), поэтому при отказе — «синхронизация не удалась».
 * `ERROR` оставлен алиасом на случай старых записей.
 */
export function logMessage(log: LogEntry): string {
  const provider = log.provider ?? '';
  const label = PROVIDER_LABEL[provider] ?? (provider || 'Синхронизация');
  if (log.status === 'RUNNING') return `${label} — синхронизация идёт`;
  const failed = !['SUCCESS', 'PARTIAL', 'RUNNING'].includes(log.status);
  if (failed) return `${label} — синхронизация не удалась`;
  const total = (log.createdCount ?? 0) + (log.updatedCount ?? 0);
  return `${label} — ${total.toLocaleString('ru-RU')} ${pluralize(total, POSITION_WORDS)}, ошибок ${log.errorCount ?? 0}`;
}

/**
 * Бейдж статуса. В макете два состояния — `ok` («ок») и `warn` («ошибка»).
 * RUNNING — служебный статус бэкенда, в макете его нет: «идёт» тем же `warn`-контуром;
 * PARTIAL и FAILED — «ошибка» (см. tasks/mock-port-integrations.md §6).
 */
export function logBadge(status: string): { cls: 'ok' | 'warn'; text: string } {
  if (status === 'SUCCESS') return { cls: 'ok', text: 'ок' };
  if (status === 'RUNNING') return { cls: 'warn', text: 'идёт' };
  return { cls: 'warn', text: 'ошибка' };
}

/** Время записи в формате макета: «сегодня 09:12» / «вчера 21:40» / «05.12 18:04». */
export const logTime = (log: LogEntry): string => formatSyncTime(log.startedAt ?? null);

export interface LogsCardProps {
  logs: LogEntry[];
  /** Действие пустого журнала: запустить синхронизацию (нет, если она уже идёт). */
  onSync?: () => void;
}

/**
 * Подэкран «Журнал» — разметка макета: одна `.card`, в ней `.row` на запись:
 * `row-name` (сообщение) + `row-meta` (время) и `.badge ok|warn` справа.
 *
 * Пустого состояния в макете нет — ветка минимальная (текст из прежней панели),
 * роль в гейте помечена `optional`, т.к. при живом журнале её нет ни с одной стороны.
 */
export default function LogsCard({ logs, onSync }: LogsCardProps) {
  if (logs.length === 0) {
    return (
      <div className="card" data-testid="sync-logs-empty">
        <div className="empty">
          Журнал синков пуст
          {onSync && (
            <button type="button" className="btn btn-soft btn-sm" onClick={onSync}>Запустить синхронизацию</button>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="card" data-testid="integration-logs">
      {logs.map((log) => {
        const badge = logBadge(log.status);
        return (
          <div className="row" key={log.id}>
            <div className="row-name">
              {logMessage(log)}
              <div className="row-meta">{logTime(log)}</div>
            </div>
            <span className={`badge ${badge.cls}`}>{badge.text}</span>
          </div>
        );
      })}
    </div>
  );
}
