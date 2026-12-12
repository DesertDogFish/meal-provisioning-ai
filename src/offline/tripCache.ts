import type { Trip } from '../types/tripDetail';

/**
 * Локальная копия списка походов для офлайна.
 *
 * Зачем отдельный модуль, а не Dexie-таблица `trips`: в `db.trips` лежит
 * `LocalTrip` (урезанная форма под очередь синка правок), а экрану «Походы»
 * нужен полный ответ сервера (`Trip` с прогрессом/датами/флагами). Подменять
 * одно другим значит менять контракт офлайн-слоя — для кэша списка это лишнее.
 *
 * Хранение — localStorage: список небольшой (десятки походов), а ключ
 * версионируется, чтобы после смены контракта кэш не притворялся валидным.
 */
const KEY = 'trips-cache-v1';

/** Сохранить список после успешного ответа сервера. Никогда не бросает. */
export function cacheTrips(list: Trip[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), list }));
  } catch (err) {
    // Переполнение/приватный режим: кэш необязателен и работу не роняет,
    // но ошибку не глотаем молча (аудит офлайн-флоу, п.7).
    console.warn('trips-cache: не удалось сохранить список походов', err);
  }
}

/** Прочитать локальную копию. Пустой массив — кэша нет или он битый. */
export function readCachedTrips(): Trip[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { at?: number; list?: Trip[] };
    return Array.isArray(parsed.list) ? parsed.list : [];
  } catch {
    return [];
  }
}

/** Когда сохранялась копия (null — не сохранялась). */
export function cachedTripsAt(): number | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const at = (JSON.parse(raw) as { at?: number }).at;
    return typeof at === 'number' ? at : null;
  } catch {
    return null;
  }
}