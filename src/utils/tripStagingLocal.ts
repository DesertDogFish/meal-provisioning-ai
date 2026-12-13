/**
 * k1687 (R8): локальный слой стейджа похода (цены, исключения, замены) - вынесено из tripStaging.ts.
 *
 * Синхронный localStorage-кэш + событие смены этапа; «взято»/факт живут в Dexie (ChecklistStore).
 */
export interface ActualPriceDraft {
  price: number;
  total: number;
  qty?: number | null;
  neededAt?: number | null;
}
export interface TripSubstitution {
  recipeId: string;
  fromIngredientId: string;
  toIngredientId: string;
  amountPerServing: number; // количество замещаемого ингредиента на порцию
  ratio: number;            // коэффициент пересчёта количества (кол-во to = from * ratio)
  comment?: string;
}
export const PRICES_KEY = (tripId: string) => `trip-actual-prices-${tripId}`;
export const EXCLUDED_KEY = (tripId: string) => `trip-shopping-excluded-${tripId}`;
export const SUBST_KEY = (tripId: string) => `trip-substitutions-${tripId}`;
/**
 * k1718: событие смены этапа похода. Экспортируется, чтобы счётчик «ждёт» и
 * экран синхронизации могли подписаться без нового кода в этом файле (R8:
 * tripStaging на пределе 500 строк).
 */
export const STAGE_EVENT = 'provision-trip-stage-changed';
type StageKind = 'prices' | 'excluded' | 'subs' | 'bought' | 'qty';
function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}
export function notify(tripId: string, kind: StageKind) {
  window.dispatchEvent(new CustomEvent(STAGE_EVENT, { detail: { tripId, kind } }));
}
export function loadActualPrices(tripId: string): Record<string, ActualPriceDraft> {
  const raw = readJson<Record<string, ActualPriceDraft>>(PRICES_KEY(tripId), {});
  return typeof raw === 'object' && raw !== null ? raw : {};
}
export function saveActualPrice(tripId: string, ingredientId: string, draft: ActualPriceDraft | null) {
  const cur = loadActualPrices(tripId);
  if (draft == null) delete cur[ingredientId];
  else cur[ingredientId] = draft;
  writeJson(PRICES_KEY(tripId), cur);
  notify(tripId, 'prices');
}
export function loadExcluded(tripId: string): Set<string> {
  const raw = readJson<unknown>(EXCLUDED_KEY(tripId), []);
  return Array.isArray(raw)
    ? new Set(raw.filter((x): x is string => typeof x === 'string'))
    : new Set();
}
export function setExcluded(tripId: string, next: Set<string>) {
  writeJson(EXCLUDED_KEY(tripId), [...next]);
  notify(tripId, 'excluded');
}
export function loadSubstitutions(tripId: string): TripSubstitution[] {
  const raw = readJson<unknown>(SUBST_KEY(tripId), []);
  return Array.isArray(raw) ? (raw as TripSubstitution[]) : [];
}
export function saveRecipeSubstitutions(tripId: string, recipeId: string, subs: TripSubstitution[]) {
  const cur = loadSubstitutions(tripId).filter(s => s.recipeId !== recipeId);
  writeJson(SUBST_KEY(tripId), [...cur, ...subs]);
  notify(tripId, 'subs');
}
