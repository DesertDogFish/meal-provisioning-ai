/**
 * Защита маршрута: сессию и роль читает из AuthContext (cleanup-п.7) — свой
 * `GET /auth/me` больше не делает (раньше каждый экземпляр ProtectedRoute
 * запрашивал пользователя отдельно). Потеря сессии во время работы приходит
 * из провайдера (api.onSessionLost → user=null → редирект на /login).
 */
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';

import PageLoader from './PageLoader';
import { useAuth } from './AuthProvider';

/**
 * Через сколько секунд проверки сессии показать пояснение.
 *
 * Найдено на живом устройстве: пользователь минуту смотрел на «Проверяем
 * сессию…» и решил, что приложение зависло. Причина внешняя — бэкенд на
 * бесплатном Render просыпается 30–60 секунд, и всё это время экран молчит.
 * Сам факт ожидания неизбежен, но молчание — нет: после 3 секунд человек
 * должен понимать, что происходит и что от него требуется.
 */
const SLOW_START_HINT_MS = 3000;

export default function ProtectedRoute({ children, adminOnly = false }: { children: React.ReactNode; adminOnly?: boolean }) {
  const { user, isAdmin, loading } = useAuth();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!loading) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), SLOW_START_HINT_MS);
    return () => clearTimeout(t);
  }, [loading]);

  if (loading) {
    return (
      <PageLoader
        label={slow
          ? 'Сервер просыпается… Это занимает до минуты'
          : 'Проверяем сессию…'}
      />
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // FIX: нормализация роли (без учёта регистра) — в контексте (isAdmin)
  if (adminOnly && !isAdmin) {
    return <Navigate to="/trips" replace />;
  }

  return <>{children}</>;
}
