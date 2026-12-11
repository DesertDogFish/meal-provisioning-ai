import { pendingTripEditKeys } from './tripEditsOffline';

/**
 * Локальный стейдж офлайн-правок похода (offline-trip-edits).
 *
 * Хранит ТОЛЬКО ещё не подтверждённые правки: после успешной досылки запись
 * игнорируется при гидрации (сервер — источник истины). Это переходный слой
 * поверх существующего стейджа (`tripStaging` не переписываем, см. границы задачи).
 */

const AMOUNT_KEY = (tripId: string) => `trip-amount-overrides-${tripId}`;
const GRAND_KEY = (tripId: string) => `trip-checks-grand-${tripId}`;

/** Значение количества: число — оверрайд, null — «сбросить к расчёту». */
export type LocalAmountOverrides = Record<string, number | null>;
export interface LocalGrandTotal { value: number | null }

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed as T : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // приватный режим/переполнение — стейдж необязателен, работа не падает
  }
}

function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // приватный режим — нечего чистить
  }
}

export function readAmountOverridesLocal(tripId: string): LocalAmountOverrides {
  const raw = readJson<Record<string, unknown>>(AMOUNT_KEY(tripId), {});
  const out: LocalAmountOverrides = {};
  for (const [ing, v] of Object.entries(raw)) {
    if (v === null) out[ing] = null;
    else if (typeof v === 'number' && Number.isFinite(v)) out[ing] = v;
  }
  return out;
}

export function saveAmountOverrideLocal(tripId: string, ingredientId: string, amount: number | null): void {
  const cur = readAmountOverridesLocal(tripId);
  cur[ingredientId] = amount;
  writeJson(AMOUNT_KEY(tripId), cur);
}

/**
 * k1686: убрать локальную правку количества вовсе (не «сброс к расчёту», а
 * откат правки: очередь по этой позиции снята). Пустой стейдж удаляется целиком,
 * чтобы не оставлять мусорный ключ в localStorage.
 */
export function clearAmountOverrideLocal(tripId: string, ingredientId: string): void {
  const cur = readAmountOverridesLocal(tripId);
  if (!(ingredientId in cur)) return;
  delete cur[ingredientId];
  if (Object.keys(cur).length === 0) removeKey(AMOUNT_KEY(tripId));
  else writeJson(AMOUNT_KEY(tripId), cur);
}

export function readChecksGrandLocal(tripId: string): LocalGrandTotal | null {
  const raw = readJson<{ value?: unknown } | null>(GRAND_KEY(tripId), null);
  if (!raw) return null;
  if (raw.value === null) return { value: null };
  return typeof raw.value === 'number' && Number.isFinite(raw.value) ? { value: raw.value } : null;
}

export function saveChecksGrandLocal(tripId: string, value: number | null): void {
  writeJson(GRAND_KEY(tripId), { value });
}

/** k1686: откат локальной общей суммы чека (очередь по ней снята). */
export function clearChecksGrandLocal(tripId: string): void {
  removeKey(GRAND_KEY(tripId));
}

/**
 * Серверные значения + ещё не досланные локальные правки (последние главнее).
 * Возвращает и набор pending-ключей, чтобы UI знал, что правка «в очереди».
 */
export async function hydrateAmountOverrides(
  tripId: string,
  server: Record<string, number>,
): Promise<{ values: Record<string, number>; pending: Set<string> }> {
  const pending = await pendingTripEditKeys(tripId);
  const values: Record<string, number> = { ...server };
  for (const [ingredientId, local] of Object.entries(readAmountOverridesLocal(tripId))) {
    if (!pending.has(`amountOverride:${tripId}/${ingredientId}`)) continue; // дослано — сервер прав
    if (local == null) delete values[ingredientId];
    else values[ingredientId] = local;
  }
  return { values, pending };
}

/** Та же гидрация для общей суммы чека: undefined-семантику заменяет `pending`. */
export async function hydrateChecksGrand(
  tripId: string,
  server: number | null,
): Promise<{ value: number | null; pending: boolean }> {
  const pending = await pendingTripEditKeys(tripId);
  if (!pending.has('checksGrand')) return { value: server, pending: false };
  const local = readChecksGrandLocal(tripId);
  return { value: local ? local.value : server, pending: local != null };
}
