/**
 * Стадия этапа похода: URL — главный источник, сохранённая стадия — per-trip.
 *
 * Владелец 10.12.2026: «дошёл до чеков, вышел из похода — всё скинулось».
 * Воспроизведено: ключ `trip:lastStage` был ОДИН на все походы, поэтому
 * открытие похода B показывало стадию похода A («Чеки»). Здесь:
 * - ключ стадии — `trip:<id>:lastStage` (у каждого похода свой);
 * - URL `?stage=` приоритетнее сохранённой стадии (ссылка самодостаточна);
 * - старое глобальное значение применяется РОВНО ОДИН раз — при первом
 *   открытии любого похода после обновления — и удаляется, чтобы не «перетекать».
 *
 * Модуль чистый (без React): так его можно покрыть тестами на useTripDetail/StageTabBar.
 */
import { parseStage, type StageId } from '../components/StageTabBar';

/** Устаревший общий ключ (до 10.12.2026) — только для миграции. */
export const LEGACY_STAGE_KEY = 'trip:lastStage';
/** Куда попадаем, если стадии нет ни в URL, ни в сохранённых. */
export const DEFAULT_STAGE: StageId = 'menu';

/** Минимум от Storage — чтобы в тестах подставлять фейк без DOM. */
export interface StageStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** localStorage или null (приватный режим/SSR — молча работаем без сохранения). */
function defaultStorage(): StageStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Ключ стадии конкретного похода: `trip:<id>:lastStage`. */
export function stageStorageKey(tripId: string | number | null | undefined): string {
  return `trip:${tripId == null ? '' : String(tripId)}:lastStage`;
}

/** Сохранённая стадия похода или null, если её ещё нет. */
export function readSavedStage(
  tripId: string | number | null | undefined,
  storage: StageStorage | null = defaultStorage(),
): StageId | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(stageStorageKey(tripId));
    return raw ? parseStage(raw) : null;
  } catch {
    return null;
  }
}

/** Запомнить стадию похода (per-trip; ошибки приватного режима игнорируем). */
export function writeSavedStage(
  tripId: string | number | null | undefined,
  stage: StageId,
  storage: StageStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(stageStorageKey(tripId), stage);
  } catch {
    /* нет места/приватный режим — стадия просто не переживёт reload */
  }
}

/** Устаревшее глобальное значение (ещё не удалённое). Не удаляет. */
export function readLegacyStage(storage: StageStorage | null = defaultStorage()): StageId | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LEGACY_STAGE_KEY);
    return raw ? parseStage(raw) : null;
  } catch {
    return null;
  }
}

/** Снести устаревший общий ключ: дальше стадия живёт только per-trip. */
export function dropLegacyStage(storage: StageStorage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(LEGACY_STAGE_KEY);
  } catch {
    /* no-op */
  }
}

/**
 * Стадия для открытия похода. Порядок:
 * 1) `?stage=` из URL (ссылка приоритетнее всего — её можно сохранить/переслать);
 * 2) сохранённая стадия ЭТОГО похода;
 * 3) устаревшее глобальное значение (первое открытие после обновления);
 * 4) «Меню».
 */
export function resolveStage(
  tripId: string | number | null | undefined,
  urlStage: string | null | undefined,
  storage: StageStorage | null = defaultStorage(),
): StageId {
  if (urlStage) return parseStage(urlStage);
  return readSavedStage(tripId, storage) ?? readLegacyStage(storage) ?? DEFAULT_STAGE;
}
