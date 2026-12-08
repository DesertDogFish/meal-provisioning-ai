export interface SyncLogEntry {
  id: number;
  status: string;
  createdCount: number;
  updatedCount: number;
  errorCount: number;
  startedAt?: string | null;
  createdAt?: string | null;
  provider?: string | null;
}

/** k1191: журнал синков по integrations-web.html — panel + rowitem + badge ok/warn. */
export default function SyncLogPanel({ logs, onGoToSettings }: { logs: SyncLogEntry[]; onGoToSettings: () => void }) {
  if (logs.length === 0) {
    return (
      <div className="panel" data-testid="sync-logs-empty">
        <div className="rowitem">
          <div>
            Журнал синков пуст
            <small>Запуски синхронизации появятся здесь после первого обновления цен</small>
          </div>
          <button type="button" className="btn btn-soft btn-sm" onClick={onGoToSettings}>Настройка</button>
        </div>
      </div>
    );
  }
  return (
    <div className="panel" data-testid="sync-logs">
      {logs.map((l) => {
        const ok = l.status === 'SUCCESS';
        return (
          <div className="rowitem" key={l.id}>
            <div>
              {l.provider ? `${l.provider}: ` : ''}{l.createdCount} создано, {l.updatedCount} обновлено, {l.errorCount} ошибок
              <small>{new Date(l.startedAt ?? l.createdAt ?? Date.now()).toLocaleString('ru-RU')}</small>
            </div>
            <span className={`badge ${ok ? 'ok' : 'warn'}`}>{ok ? 'успешно' : l.status === 'RUNNING' ? 'идёт' : 'ошибка'}</span>
          </div>
        );
      })}
    </div>
  );
}
