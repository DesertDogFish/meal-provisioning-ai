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

import { api } from '../api/client';
import { clearTokens, getProfile, getTokens, saveProfile } from '../db/authStorage';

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
  // ApiClientError всегда несёт HTTP-статус; его отсутствие = сеть.
  if (typeof e.status === 'number') return false;
  if (e.name === 'TypeError') return true;           // fetch failed
  const msg = String(e.message ?? '').toLowerCase();
  return msg.includes('failed to fetch') || msg.includes('network')
    || msg.includes('offline') || msg.includes('load failed');
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  /**
   * Стартовое значение loading — НЕ «есть ли токен в localStorage».
   *
   * Найдено при разборе офлайн-входа (offline-first-mobile п.6): токен мог
   * лежать только в Dexie (браузер почистил localStorage). Тогда loading
   * начинался с false, `load()` ещё не отработал, ProtectedRoute видел
   * «не авторизован» и дёргал редирект на /login — ДО того, как токен успевал
   * подняться из Dexie. То есть офлайн-вход ломался на первом же кадре.
   *
   * Поэтому начинаем с true ВСЕГДА и опускаем его в `load()` (в finally).
   * Цена — краткая «Проверяем сессию…» даже для гостя; она честнее, чем
   * мигающий редирект у пользователя, который на самом деле авторизован.
   */
  const [loading, setLoading] = useState<boolean>(true);
  const [profileError, setProfileError] = useState(false);
  const inflight = useRef<Promise<AuthUser | null> | null>(null);

  /**
   * Фоновая проверка сессии после быстрого старта по кэшу.
   *
   * Не трогает `loading` (экран уже работает) и не выкидывает пользователя:
   * если токен мёртв — сработает штатный `api.onSessionLost` из интерсептора
   * при первом же запросе страницы. Смысл здесь только в одном: обновить
   * профиль, если сервер отдал более свежие данные (например, сменилась роль).
   */
  const verifySessionInBackground = useCallback(async (cached: AuthUser) => {
    try {
      const fresh = await api.get<AuthUser>('/auth/me');
      setUser(fresh);
      void saveProfile(fresh).catch(() => {});
    } catch {
      // Молча: сеть недоступна или сессию уже отсеял интерсептор.
      // Показывать ошибку не нужно — пользователь работает с кэшем.
      void cached;
    }
  }, []);

  const load = useCallback((): Promise<AuthUser | null> => {
    if (inflight.current) return inflight.current;
    const p = (async () => {
      // Баг-фикс (найден e2e navigation-п.10): раньше ветка «нет токена»
      // возвращалась ДО очистки inflight, и inflight.current навсегда
      // оставался устаревшим решённым промисом. Single-flight затем отдавал
      // его refresh()-у после логина вместо настоящего /auth/me — user не
      // загружался, loading не сбрасывался, UI залипал на «Проверяем сессию…».
      // ВАЖНО: очистка — в `p.finally` СНАРУЖИ, т.к. безтокенная ветка
      // отрабатывает синхронно, до присваивания `inflight.current = p`.
      try {
        // Задача offline-first-mobile п.6: если localStorage пуст (браузер
        // почистил), но в Dexie есть сохранённые токены — восстанавливаем их.
        // Без этого офлайн-вход работал бы только до первой очистки хранилища.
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
          setUser(null);
          return null;
        }

        /**
         * БЫСТРЫЙ СТАРТ по кэшу профиля.
         *
         * Найдено на живом устройстве: приложение минуту показывало «Проверяем
         * сессию…». Причина — бэкенд на бесплатном Render спит, и `/auth/me`
         * ждёт пробуждения 30–60 секунд. Всё это время человек не видит
         * приложения, хотя токен у него есть и профиль лежит в Dexie.
         *
         * Теперь: если профиль закэширован — показываем интерфейс СРАЗУ и
         * проверяем сессию ФОНОМ. Неверный токен отсеет первый же запрос
         * страницы (api.onSessionLost → выход), а пользователь не сидит
         * перед спиннером.
         */
        const cached = await getProfile<AuthUser>();
        if (cached) {
          setUser(cached);
          setProfileError(false);
          setLoading(false);
          // Фоновая проверка: результат применяется, но экран уже работает.
          void verifySessionInBackground(cached);
          return cached;
        }

        try {
          const u = await api.get<AuthUser>('/auth/me');
          setUser(u);
          setProfileError(false);
          // Задача offline-first-mobile п.6: профиль кэшируем, чтобы офлайн
          // работали роль и админские экраны. Сбой кэша не должен ломать вход.
          void saveProfile(u).catch(() => {});
          return u;
        } catch (err) {
          // Задача offline-first-mobile п.6: НЕТ СЕТИ ≠ сессия мертва.
          // Раньше любой сбой /auth/me чистил токены и выкидывал на /login —
          // то есть офлайн-вход был невозможен по определению.
          if (isNetworkError(err)) {
            // Кэша нет (первый вход на этом устройстве) — честно показываем,
            // что нужна сеть, но токены НЕ выкидываем: сеть вернётся.
            setUser(null);
            setProfileError(true);
            return null;
          }
          // P0.5#1: api.get сам пробует refresh; сюда попадаем, если сессия мертва.
          console.error('Auth: /auth/me failed, session cleared:', err);
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          void clearTokens().catch(() => {});
          setUser(null);
          setProfileError(true);
          return null;
        }
      } finally {
        setLoading(false);
      }
    })();
    inflight.current = p;
    void p.finally(() => {
      if (inflight.current === p) inflight.current = null;
    });
    return p;
  }, []);

  useEffect(() => { void load(); }, [load]);

  // P0.5#1: сессия потеряна во время работы (refresh не помог) — контекст пустеет,
  // ProtectedRoute редиректит на /login (подписка в ОДНОМ месте, а не в каждом роуте).
  useEffect(() => {
    const unsubscribe = api.onSessionLost(() => { setUser(null); setProfileError(false); });
    return unsubscribe;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    await load();
  }, [load]);

  const logout = useCallback(async () => {
    try {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        await api.post('/auth/logout', { refreshToken });
      }
    } finally {
      // локальный выход выполняется всегда (как прежний Layout.handleLogout)
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      setUser(null);
      setProfileError(false);
    }
  }, []);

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
