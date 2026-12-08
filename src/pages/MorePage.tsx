import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, LogOut, Wifi, WifiOff } from 'lucide-react';

import { useAuth } from '../components/AuthProvider';
import { useIsMobile } from '../components/FilterSheet';
import { useOffline } from '../hooks/useOffline';
import { getResolutionReport } from '../api/resolution';
import { syncManager, type SyncState } from '../sync/SyncManager';

import './MorePage.css';
import '../styles/m-more.css';

/**
 * k870: мобильный экран «Ещё» (m-more.html) — сервис и аккаунт.
 * Доступен с нижнего дока; на десктопе открывается по прямому URL.
 */
export default function MorePage() {
  const { user, isAdmin, logout } = useAuth();
  const { online } = useOffline();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [sync, setSync] = useState<SyncState>(() => syncManager.getState());
  const [pendingResolutions, setPendingResolutions] = useState<number | null>(null);
  const [resolutionError, setResolutionError] = useState(false);

  useEffect(() => {
    const un = syncManager.subscribe(setSync);
    void syncManager.refreshPending();
    return un;
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    void getResolutionReport()
      .then((report) => {
        if (!alive) return;
        setPendingResolutions((report.summary?.unresolved ?? 0) + (report.summary?.suggested ?? 0));
      })
      .catch(() => { if (alive) setResolutionError(true); });
    return () => { alive = false; };
  }, [isAdmin]);

  const handleLogout = async () => {
    try { await logout(); } catch { /* локальный выход выполнен в любом случае */ }
    navigate('/login', { replace: true });
  };

  const syncLabel = !online
    ? 'офлайн · локальная очередь'
    : sync.pending > 0
      ? `${sync.pending} ждут отправки`
      : 'всё отправлено · очередь пуста';

  return (
    <div className="more-page">
      {isMobile ? (
        <div className="m-trips-head" data-testid="m-more-head">
          <div className="m-topbar"><h1>Ещё</h1></div>
        </div>
      ) : (
        <div className="page-head" data-testid="more-page-head">
          <div>
            <h1>Ещё</h1>
            <div className="head-sub">Сервис и аккаунт</div>
          </div>
        </div>
      )}

      {isAdmin && (
        <>
          <div className="card-label">Сервис</div>
          <div className="panel more-card" data-testid="more-service">
            <Link className="row more-row" to="/integrations" data-testid="more-integrations">
              <span className="row-name">
                Интеграции
                <span className="row-meta">импорт каталога, журнал синков</span>
              </span>
              <ChevronRight size={18} className="more-chev" aria-hidden />
            </Link>
            <Link className="row more-row" to="/resolution" data-testid="more-resolution">
              <span className="row-name">
                Разбор названий
                <span className="row-meta">
                  {resolutionError
                    ? 'счётчик недоступен'
                    : pendingResolutions == null
                      ? 'считаем…'
                      : pendingResolutions > 0
                        ? `${pendingResolutions} ждут решения`
                        : 'всё разобрано'}
                </span>
              </span>
              {pendingResolutions != null && pendingResolutions > 0 && (
                <span className="badge live" data-testid="more-resolution-badge">{pendingResolutions}</span>
              )}
            </Link>
          </div>
        </>
      )}

      <div className="card-label">Аккаунт</div>
      <div className="panel more-card" data-testid="more-account">
        <Link className="row more-row" to="/settings" data-testid="more-settings">
          <span className="row-name">
            Настройки
            <span className="row-meta">профиль, тема, единицы, офлайн</span>
          </span>
          <ChevronRight size={18} className="more-chev" aria-hidden />
        </Link>

        <div className="row more-row" data-testid="more-sync">
          <span className="row-name">
            Синхронизация
            <span className="row-meta" data-testid="more-sync-status">{syncLabel}</span>
          </span>
          <span className={`badge ${online ? 'ok' : 'warn'}`} data-testid="more-sync-badge">
            {online ? <Wifi size={13} aria-hidden /> : <WifiOff size={13} aria-hidden />}
            {online ? 'ок' : 'офлайн'}
          </span>
        </div>

        <button type="button" className="row more-row more-row--button" onClick={() => void handleLogout()} data-testid="more-logout">
          <span className="row-name">
            Выйти
            <span className="row-meta">{user?.email ?? 'завершить сеанс'}</span>
          </span>
          <LogOut size={18} className="more-chev" aria-hidden />
        </button>
      </div>

      <p className="more-foot">Провиант · мобильная версия</p>
    </div>
  );
}
