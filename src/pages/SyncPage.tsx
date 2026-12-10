import { Navigate } from 'react-router-dom';

import { useIsMobile } from '../components/FilterSheet';

import SyncMobile from './mobile/SyncMobile';

/**
 * `/sync` — мобильный экран «Синхронизация» (`m-sync.html`). Доступен всем
 * авторизованным (не только админу): очередь правок — пользовательская, и
 * раньше строка из «Настроек» вела обычного человека в admin-only `/integrations`.
 *
 * Десктопная версия макета (`sync-web.html`) ещё не перенесена — на широком
 * экране уводим в раздел «Офлайн и данные» настроек.
 */
export default function SyncPage() {
  const isMobile = useIsMobile();
  if (!isMobile) return <Navigate to="/settings?sec=offline" replace />;
  return <SyncMobile />;
}
