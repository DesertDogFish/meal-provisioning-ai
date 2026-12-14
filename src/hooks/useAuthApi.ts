/**
 * k3172: доступ к api авторизации - в hooks, а не в components.
 *
 * AuthProvider остаётся провайдером состояния; сеть ( /auth/me, logout,
 * подписка на потерю сессии) живёт здесь.
 */
import { api } from '../api/client';

/** Текущий профиль сессии (GET /auth/me). */
export async function fetchCurrentUser<T>(): Promise<T> {
  return api.get<T>('/auth/me');
}

/** Серверный выход (best effort): отзыв refresh-токена. */
export async function logoutSession(refreshToken: string): Promise<void> {
  await api.post('/auth/logout', { refreshToken });
}

/** Подписка на потерю сессии из интерсептора; возвращает отписку. */
export function onSessionLost(listener: () => void): () => void {
  return api.onSessionLost(listener);
}
