import { db } from './indexedDb';

export async function saveTokens(accessToken: string, refreshToken: string): Promise<void> {
  await db.table('auth').put({ key: 'tokens', accessToken, refreshToken, savedAt: Date.now() });
}

export async function getTokens(): Promise<{ accessToken: string; refreshToken: string } | null> {
  const row = await db.table('auth').get('tokens');
  if (!row) return null;
  return { accessToken: row.accessToken, refreshToken: row.refreshToken };
}

export async function clearTokens(): Promise<void> {
  await db.table('auth').delete('tokens');
  await db.table('auth').delete('profile');
}

/**
 * Задача offline-first-mobile, подзадача 6: офлайн-профиль.
 *
 * Зачем кэшировать пользователя отдельно от токена. ProtectedRoute допускает по
 * наличию сессии, а UI (имя, роль ADMIN) читает из профиля. Без кэша офлайн
 * пользователь «входит», но интерфейс пустой: нет роли — нет админских
 * экранов, хотя человек тот же.
 *
 * Профиль НЕ секрет (имя/роль/email), поэтому лежит рядом с токенами в Dexie,
 * а не в localStorage: logout чистит localStorage, и профиль пропадал бы
 * вместе с валидным офлайн-кешем каталога.
 */
export async function saveProfile(profile: unknown): Promise<void> {
  await db.table('auth').put({ key: 'profile', profile, savedAt: Date.now() });
}

export async function getProfile<T>(): Promise<T | null> {
  const row = await db.table('auth').get('profile');
  return (row?.profile as T) ?? null;
}