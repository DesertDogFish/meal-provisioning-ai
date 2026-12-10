import type { IntegrationInfo } from '../../integrations/types';
import { pluralize } from '../../../utils/pluralize';

import { formatSyncTime } from './syncTime';

/** Подписи провайдеров — как в макете («ЕМИСС · цены»), бэк отдаёт код `ROSSTAT`. */
const PROVIDER_LABEL: Record<string, string> = {
  ROSSTAT: 'ЕМИСС · цены',
};

const POSITION_WORDS: [string, string, string] = ['позиция', 'позиции', 'позиций'];

export interface SourceRow {
  provider: string;
  name: string;
  meta: string;
  connected: boolean;
}

/**
 * Строки карточки источников по реальным данным `GET /admin/integrations`.
 *
 * Мета — формат макета «обновлено сегодня 09:12 · 12 480 позиций»; число позиций
 * берётся из последнего успешного синка (created+updated), а не из макета.
 * Нет данных синка — «не подключено» / «подключено» (тексты макета).
 */
export function buildSourceRows(
  integrations: IntegrationInfo[],
  lastSyncCount: number | null,
): SourceRow[] {
  return integrations.map((i) => {
    const connected = i.status === 'CONNECTED';
    const at = connected ? formatSyncTime(i.lastSyncAt) : '';
    const count = lastSyncCount != null && lastSyncCount > 0
      ? ` · ${lastSyncCount.toLocaleString('ru-RU')} ${pluralize(lastSyncCount, POSITION_WORDS)}`
      : '';
    return {
      provider: i.provider,
      name: PROVIDER_LABEL[i.provider] ?? i.provider,
      meta: !connected ? 'не подключено' : at ? `обновлено ${at}${count}` : 'подключено',
      connected,
    };
  });
}

export interface SourcesCardProps {
  rows: SourceRow[];
  loading: boolean;
  onToggle: (provider: string) => void;
}

/** Карточка источников: `.card` → `.row` (row-name + row-meta + кнопка). */
export default function SourcesCard({ rows, loading, onToggle }: SourcesCardProps) {
  // Пустого состояния в макете нет, а строка ROSSTAT сеется миграцией V24. Пока
  // список не пришёл (или пуст) — карточка без строк: без придуманного текста и
  // без сдвига соседних блоков/`nth-child` в гейте.
  return (
    <div className="card" data-testid="integration-sources">
      {rows.map((s) => (
        <div className="row" key={s.provider}>
          <div className="row-name">
            {s.name}
            <div className="row-meta">{s.meta}</div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${s.connected ? 'btn-ghost' : 'btn-primary'}`}
            disabled={loading}
            data-testid={`integration-toggle-${s.provider}`}
            onClick={() => onToggle(s.provider)}
          >
            {s.connected ? 'Отключить' : 'Подключить'}
          </button>
        </div>
      ))}
    </div>
  );
}
