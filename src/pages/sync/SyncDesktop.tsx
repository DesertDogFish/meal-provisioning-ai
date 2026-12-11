import { Link } from 'react-router-dom';

import type { useSyncQueuePage } from './useSyncQueuePage';
import SyncContent from './SyncContent';

type Vm = ReturnType<typeof useSyncQueuePage>;

/**
 * Десктопная «Синхронизация» — 1:1 `provisions/design-lab/sync-web.html:29-65`.
 *
 * `.page-head` (h1 «Синхронизация», подзаголовок «Очередь и журнал», ссылка
 * «Настройки» → `/settings?sec=offline`) + тот же контент, что на мобайле
 * (`SyncContent`): очередь, журнал, «Что происходит само».
 *
 * Гейт: `node scripts/parity/full-diff.mjs --screen sync` (1440).
 * Сайдбар и `.main` — общая оболочка `Layout` (в макете `.shell`/`.side`),
 * экран их не повторяет: гейт мерит контент, а не оболочку.
 */
export default function SyncDesktop({ vm }: { vm: Vm }) {
  return (
    <div className="sync-web" data-testid="sync-desktop">
      <div className="page-head" data-testid="sync-page-head">
        <div>
          <h1>Синхронизация</h1>
          <div className="head-sub">Очередь и журнал</div>
        </div>
        <Link className="sync-headlink" to="/settings?sec=offline" data-testid="sync-settings-link">
          Настройки
        </Link>
      </div>

      <SyncContent vm={vm} view="desktop" />

      {vm.dialog && <div data-testid="sync-remove-confirm">{vm.dialog}</div>}
    </div>
  );
}
