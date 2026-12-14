import { useMemo, useState } from 'react';

import type { Trip } from '../../types/tripDetail';
import type { TripView } from '../../utils/tripDerived';
import { buildItogModel, itogShopRows, type ItogTab } from '../../utils/itogModel';
import { ScreenStateView } from '../ScreenStateViews';
import { useOffline } from '../../hooks/useOffline';

import { ItogMenu, ItogShares, ItogShop, ItogSummary } from './TripItogSections';
import '../../styles/trip-itog-mobile.css';

export interface TripItogMobileProps {
  trip: Trip;
  view: TripView;
  /** отметки «куплено» (ключи `checklistRowKey`) — колонка «куплено / не куплено» */
  boughtSet: ReadonlySet<string>;
  /** «Поделиться итогом» (mock #btn-share) */
  onShare: () => void | Promise<void>;
  /** «PDF» (mock #btn-print) — печать/отчёт похода */
  onPrint: () => void;
}

/** Табы макета: `data-r2` + подписи renderReady() (trip2.html:739). */
const TABS: ReadonlyArray<readonly [ItogTab, string]> = [
  ['summary', 'Итог'],
  ['menu', 'Меню'],
  ['shop', 'Закупка'],
  ['shares', 'Доли'],
];

/**
 * Мобильный «Итог» — 1:1 provisions/design-lab/trip2.html (#v-ready):
 * .view → .stage-ready-art/.stage-ready-veil → .stage-ready-in → .seg#rtabs + блок таба.
 *
 * Шапка похода и этапы — общие (.trip-header-glass, .stage-bar), здесь их нет (как в макете).
 * Логика макета: renderReady() (trip2.html:700–742) — S.rt (выбранный таб), сводка из
 * totalsNow() с «примерно/факт», суммы на человека, счётчик купленного, кнопки share/PDF
 * (обработчики 1271–1272), переключение таба кликом по `[data-r2]` (1278–1281).
 * Состояние таба — как S.rt в макете: живёт в компоненте (серверного поля нет).
 */
export default function TripItogMobile({ trip, view, boughtSet, onShare, onPrint }: TripItogMobileProps) {
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  const [tab, setTab] = useState<ItogTab>('summary');
  const model = useMemo(() => buildItogModel(trip, view), [trip, view]);
  const shopRows = useMemo(() => itogShopRows(view, boughtSet), [view, boughtSet]);

  return (
    <div className="m-trip m-itog" data-testid="m-trip-itog" data-trip-itog="mobile">
      <ScreenStateView offline={!online} />
      {/* макет #v-ready: style="position:relative" + арт camp-ready.webp под контентом */}
      <div className="view" style={{ position: 'relative' }}>
        <div className="stage-ready-art" aria-hidden />
        <div className="stage-ready-veil" aria-hidden />
        <div className="stage-ready-in">
          <div className="seg" id="rtabs" role="tablist" aria-label="Разделы итога">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" data-r2={id} aria-selected={tab === id}
                      onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>

          {tab === 'summary' && <ItogSummary model={model} onShare={onShare} onPrint={onPrint} />}
          {tab === 'menu' && <ItogMenu view={view} />}
          {tab === 'shop' && <ItogShop model={model} rows={shopRows} />}
          {tab === 'shares' && <ItogShares model={model} />}
        </div>
      </div>
    </div>
  );
}
