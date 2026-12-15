/**
 * План plans/2026-10-31-ux-audit-cleanup-dedup.md (п.7): ОДИН `GET /auth/me`
 * на сессию. Раньше свой запрос пользователя делали ProtectedRoute (каждый
 * экземпляр!), Layout, TripsPage, RecipesPage и useTripDetail — до семи
 * одинаковых запросов на проход по сайдбару. Теперь провайдер над роутами
 * держит `{user, isAdmin, loading, refresh, logout}`, а потребители читают
 * контекст. Ошибка загрузки профиля — тоже здесь (тост показывает Layout,
 * состояние «не авторизован» — общий редирект ProtectedRoute).
 *
 * Single-flight: параллельные вызовы `refresh()` во время загрузки не плодят
 * запросы (общий in-flight промис). Logout инвалидирует контекст и чистит токены.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { fetchCurrentUser, logoutSession, onSessionLost } from '../hooks/useAuthApi';
import { clearTokens, getProfile, getTokens, saveProfile } from '../db/authStorage';
import { probeOnline } from '../sync/NetworkMonitor';
import { syncManager } from '../sync/SyncManager';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'USER' | 'ADMIN' | string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  /** роль нормализована без учёта регистра (FIX: бэкенд отдаёт 'ADMIN') */
  isAdmin: boolean;
  /** первичная проверка сессии ещё идёт */
  loading: boolean;
  /** /auth/me не удалось загрузить (сессия есть/была) — для тоста в Layout */
  profileError: boolean;
  /** перечитать /auth/me (после login/регистрации, смена роли) */
  refresh: () => Promise<void>;
  /** выход: POST /auth/logout (best effort) + очистка токенов и контекста.
   * Бросает ошибку серверного logout — локальный выход выполнен в любом случае. */
  logout: () => Promise<void>;
}

/**
 * Задача offline-first-mobile п.6: отличить «нет сети» от «сессия недействительна».
 *
 * Это ключевое различие подзадачи. Ошибка сети (fetch не дошёл) НЕ означает,
 * что токен плохой: выбрасывать его — значит запретить офлайн-вход.
 * А вот 401/403 — означает, и тогда токены надо чистить.
 */
function isNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; name?: string; message?: string };
  if (typeof e.status === 'number') return false;
  if (e.name === 'TypeError') return true;
  const msg = String(e.message ?? '').toLowerCase();
  return msg.includes('failed to fetch') || msg.includes('network')
    || msg.includes('offline') || msg.includes('load failed');
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [profileError, setProfileError] = useState(false);
  const inflight = useRef<Promise<AuthUser | null> | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  /** Обновление состояния после await: размонтированный компонент не трогаем. */
  const safeSetState = useCallback((apply: () => void) => {
    if (mounted.current) apply();
  }, []);

  const verifySessionInBackground = useCallback(async (cached: AuthUser) => {
    if (!(await probeOnline())) return;
    if (!mounted.current) return;
    try {
      const fresh = await fetchCurrentUser<AuthUser>();
      if (!mounted.current) return;
      setUser(fresh);
      void saveProfile(fresh).catch(() => {});
    } catch {
      void cached;
    }
  }, []);

  const load = useCallback((): Promise<AuthUser | null> => {
    if (inflight.current) return inflight.current;
    const p = (async () => {
      try {
        let token = localStorage.getItem('accessToken');
        if (!token) {
          const stored = await getTokens();
          if (stored) {
            localStorage.setItem('accessToken', stored.accessToken);
            localStorage.setItem('refreshToken', stored.refreshToken);
            token = stored.accessToken;
          }
        }
        if (!token) {
          safeSetState(() => setUser(null));
          return null;
        }

        const [cached, online] = await Promise.all([getProfile<AuthUser>(), probeOnline()]);
        if (cached) {
          safeSetState(() => {
            setUser(cached);
            setProfileError(false);
            setLoading(false);
          });
          if (online) void verifySessionInBackground(cached);
          return cached;
        }

        if (!online) {
          safeSetState(() => {
            setUser(null);
            setProfileError(true);
          });
          return null;
        }

        try {
          const u = await fetchCurrentUser<AuthUser>();
          safeSetState(() => {
            setUser(u);
            setProfileError(false);
          });
          void saveProfile(u).catch(() => {});
          return u;
        } catch (err) {
          if (isNetworkError(err)) {
            safeSetState(() => {
              setUser(null);
              setProfileError(true);
            });
            return null;
          }
          console.error('Auth: /auth/me failed, session cleared:', err);
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          void clearTokens().catch(() => {});
          safeSetState(() => {
            setUser(null);
            setProfileError(true);
          });
          return null;
        }
      } finally {
        safeSetState(() => setLoading(false));
      }
    })();
    inflight.current = p;
    void p.finally(() => {
      if (inflight.current === p) inflight.current = null;
    });
    return p;
  }, [verifySessionInBackground, safeSetState]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const unsubscribe = onSessionLost(() => {
      setUser(null);
      setProfileError(false);
      void clearTokens().catch(() => {});
    });
    return unsubscribe;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    await load();
  }, [load]);

  const logout = useCallback(async () => {
    syncManager.stopAutoSync();
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        await logoutSession(refreshToken);
      }
    } finally {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      await clearTokens().catch(() => {});
      safeSetState(() => {
        setUser(null);
        setProfileError(false);
      });
    }
  }, [safeSetState]);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    isAdmin: String(user?.role ?? '').toUpperCase() === 'ADMIN',
    loading,
    profileError,
    refresh,
    logout,
  }), [user, loading, profileError, refresh, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export default AuthProvider;
