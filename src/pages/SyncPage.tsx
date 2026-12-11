import { useIsMobile } from '../components/FilterSheet';

import SyncDesktop from './sync/SyncDesktop';
import { useSyncQueuePage } from './sync/useSyncQueuePage';
import SyncMobile from './mobile/SyncMobile';

/**
 * `/sync` — экран «Синхронизация». Доступен всем авторизованным (не только
 * админу): очередь правок — пользовательская, и раньше строка из «Настроек»
 * вела обычного человека в admin-only `/integrations`.
 *
 * k1707 (срез B): оболочка выбирается по ширине, данные — ОДИН раз здесь, тем же
 * хуком `useSyncQueuePage` для обоих видов, чтобы счётчики и очередь не
 * расходились между 390 и 1440:
 *  - широкий экран — `SyncDesktop` (sync-web.html: `.page-head` + контент);
 *  - узкий — `SyncMobile` (m-sync.html: `.topbar` + тот же контент).
 * Раньше на широком экране был редирект в `/settings?sec=offline`.
 */
export default function SyncPage() {
  const isMobile = useIsMobile();
  const vm = useSyncQueuePage();
  return isMobile ? <SyncMobile vm={vm} /> : <SyncDesktop vm={vm} />;
}
