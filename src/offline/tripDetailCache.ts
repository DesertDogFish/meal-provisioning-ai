import type { TripBundle } from '../utils/tripLoader';

/**
 * Локальная копия бандла похода (k332 «Trip: ограничить ожидание загрузки»).
 *
 * Зачем: на странице похода главный запрос GET /trips/{id} идёт без ограничения
 * по времени, а при офлайне/плохой сети вообще не резолвится — экран висит в
 * спиннере. Теперь загрузчик (utils/tripLoader) ограничивает ожидание
 * (TRIP_LOAD_TIMEOUT_MS) и при сбое/таймауте поднимает последний успешный бандл
 * отсюда; в UI такая загрузка помечается fromCache.
 *
 * Хранение — localStorage (образец — offline/tripCache.ts): бандл небольшой,
 * ключ версионируется, чтобы после смены контракта кэш не притворялся валидным,
 * модуль НИКОГДА не бросает.
 *
 * `import type` — намеренно: обратный импорт значения из tripLoader дал бы цикл
 * (tripLoader тоже импортирует этот модуль).
 */
const KEY_PREFIX = 'trip-detail-cache-v1:';

export interface CachedTripDetail {
  bundle: TripBundle;
  /** Когда сохранялась копия (ms). */
  at: number;
}

const keyOf = (tripId: string) => `${KEY_PREFIX}${tripId}`;

/** Сохранить бандл после успешной загрузки. Никогда не бросает. */
export function cacheTripDetail(tripId: string, bundle: TripBundle): void {
  try {
    localStorage.setItem(keyOf(String(tripId)), JSON.stringify({ at: Date.now(), bundle }));
  } catch {
    // Переполнение/приватный режим — кэш необязателен, работа не падает.
  }
}

/** Прочитать локальную копию. null — кэша нет или он битый. */
export function readCachedTripDetail(tripId: string): CachedTripDetail | null {
  try {
    const raw = localStorage.getItem(keyOf(String(tripId)));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; bundle?: unknown };
    const at = typeof parsed.at === 'number' ? parsed.at : Number(parsed.at);
    if (!parsed.bundle || typeof parsed.bundle !== 'object' || !Number.isFinite(at)) return null;
    return { bundle: parsed.bundle as TripBundle, at };
  } catch {
    return null;
  }
}
