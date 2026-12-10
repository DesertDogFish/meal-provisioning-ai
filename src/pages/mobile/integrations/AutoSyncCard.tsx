import { useState } from 'react';

import { useToast } from '../../../components/ToastProvider';
import { pluralize } from '../../../utils/pluralize';

import { formatSyncTimeComma } from './syncTime';

/** Варианты интервала — дословно из макета (`SYNC_INT`). */
const SYNC_INTERVALS = [
  ['0', 'выкл'],
  ['1', '1 мин'],
  ['5', '5 мин'],
  ['15', '15 мин'],
  ['60', '60 мин'],
] as const;

const POSITION_WORDS: [string, string, string] = ['позиция', 'позиции', 'позиций'];

export interface AutoSyncCardProps {
  lastSyncAt: string | null;
  lastSyncCount: number | null;
  syncing: boolean;
  hasRunningSync: boolean;
  onSync: () => void;
}

/**
 * Блок «Автосинк»: интервал + ручной запуск.
 *
 * ⚠️ Контракта на интервал в бэке НЕТ (ни эндпоинта, ни поля настроек): в макете
 * выбор тоже живёт только в памяти страницы (`SYNC_CUR`), поэтому здесь он
 * локальный — после reload снова «60 мин». См. tasks/mock-port-integrations.md §2.
 */
export default function AutoSyncCard({ lastSyncAt, lastSyncCount, syncing, hasRunningSync, onSync }: AutoSyncCardProps) {
  const { showSuccess } = useToast();
  const [current, setCurrent] = useState('60');

  const at = formatSyncTimeComma(lastSyncAt);
  const count = lastSyncCount != null && lastSyncCount > 0
    ? ` · ${lastSyncCount.toLocaleString('ru-RU')} ${pluralize(lastSyncCount, POSITION_WORDS)}`
    : '';
  const meta = at ? `последний автосинк: ${at}${count}` : 'последний автосинк: ещё не было';

  return (
    <>
      <div className="card-label">Автосинк</div>
      <div className="card" data-testid="integration-autosync">
        <div className="row row--stack">
          <div className="row-name">
            Интервал
            <div className="row-meta">{meta}</div>
          </div>
          <div className="seg" id="sync-seg">
            {SYNC_INTERVALS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                data-sync={value}
                aria-selected={current === value}
                onClick={() => {
                  setCurrent(value);
                  showSuccess(`Автосинк: ${label}`);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <div className="row-name">
            Синхронизировать сейчас
            <div className="row-meta">ручной запуск вне расписания</div>
          </div>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            id="check-now"
            disabled={syncing || hasRunningSync}
            onClick={onSync}
          >
            Синхронизировать
          </button>
        </div>
      </div>
    </>
  );
}
