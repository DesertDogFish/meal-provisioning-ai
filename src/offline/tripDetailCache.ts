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

/**
 * k1681 (аудит п.7): кэш не растёт вечно и не живёт вечно. Держим не больше
 * 10 походов и не старше 30 дней; при записи вытесняем самые старые по `at`.
 */
export const MAX_CACHED_TRIPS = 10;
export const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Вытеснение старых/просроченных копий. Никогда не бросает. */
function evictOld(now: number): void {
  try {
    const entries: Array<{ key: string; at: number }> = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(KEY_PREFIX)) continue;
      let at = 0;
      try {
        at = Number((JSON.parse(localStorage.getItem(key) ?? '{}') as { at?: unknown }).at) || 0;
      } catch { at = 0; }
      entries.push({ key, at });
    }
    entries.sort((a, b) => b.at - a.at);
    entries.forEach((entry, idx) => {
      if (idx >= MAX_CACHED_TRIPS || now - entry.at > CACHE_TTL_MS) localStorage.removeItem(entry.key);
    });
  } catch {
    // кэш необязателен — молча выходим, работу не роняем
  }
}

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
    evictOld(Date.now());
  } catch (err) {
    // Переполнение/приватный режим: кэш необязателен и работу не роняет,
    // но ошибку не глотаем молча (аудит офлайн-флоу, п.7).
    console.warn('trip-detail-cache: не удалось сохранить копию похода', err);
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
    // Просроченную копию не отдаём: данные недельной давности не должны выглядеть свежими.
    if (Date.now() - at > CACHE_TTL_MS) return null;
    return { bundle: parsed.bundle as TripBundle, at };
  } catch {
    return null;
  }
}
