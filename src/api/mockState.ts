/**
 * Подзадача 25 аудита (2026-10-29): модуль выделен из `mockServer.ts` —
 * общее in-memory состояние мока (каталоги, правки, счётчики, пользователи) и сквозные помощники.
 * Код маршрутов сохранён дословно; общее состояние — в `mockState.ts`.
 */

import { mockIngredients, mockRecipes, mockTrips, mockProductCategories, mockPrices } from '../data/mockData';
import type { Ingredient, Recipe, Trip, ProductCategory, IngredientPrice } from '../types';
import { costOf } from '../utils/calculations';

// In-memory хранилище
/**
 * k1645: стартовое состояние — ГЛУБОКАЯ копия демо-сида, а не ссылки на объекты
 * `data/mockData`. Маршруты мока правят походы/продукты на месте, и при общем
 * объекте правка уезжала бы в сам сид: после reload «эталон» уже содержал бы
 * пользовательские данные, а сброс к демо ничего не сбрасывал.
 */
const cloneSeed = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const products: Ingredient[] = cloneSeed(mockIngredients);

export const categories: ProductCategory[] = cloneSeed(mockProductCategories);

export const recipes: Recipe[] = cloneSeed(mockRecipes);

export const trips: Trip[] = cloneSeed(mockTrips);

// CONTRACT-P1 (PLAN.md Backlog п.1): цены как in-memory хранилище для DUPLICATE_PRICE_DATE
export const prices: IngredientPrice[] = cloneSeed(mockPrices);

// Price overrides хранилище (tripId -> ingredientId -> override)
export const priceOverrides: Record<string, Record<string, { actualPrice: number; comment?: string }>> = {};

// Фаза 13 (п.5): soft-disable позиций закупки в рамках похода (не удаляя продукт)
export const shoppingExcluded: Record<string, string[]> = {};

// KB-15: серверные отметки «взято» чеклиста похода (tripId -> [{ingredientId, neededStamp}]).
// Клиентский ключ — '<ingredientId>@<neededStamp>' (utils/checklist.checklistRowKey),
// localStorage остаётся локальным кэшем/буфером офлайн-записи на клиенте.
export interface MockChecklistBoughtItem {
  /** id продукта: backend `ChecklistBoughtDtos.Item.ingredientId` — Long,
   * mock-каталог использует строковые id ('ing1'), поэтому принимаем оба. */
  ingredientId: string | number;
  /** neededStamp = needed * 1000 (клиентский ключ '<id>@<stamp>') */
  neededStamp: number;
}
export const checklistBought: Record<string, MockChecklistBoughtItem[]> = {};

// BL-27: серверный ФАКТИЧЕСКИЙ факт «сколько реально берём/взяли» по позиции
// чеклиста ({amount, unit}) — паритет backend trip_checklist_actual_qty (V37).
// Ключ агрегата — ingredientId (не штамп потребности): факт переживает пересчёт.
export interface MockChecklistActualQtyItem {
  ingredientId: string | number;
  amount: number;
  /** человеческая единица ввода: 'г' | 'кг' | 'мл' | 'л' | 'шт' | 'уп' */
  unit: string;
}
export const checklistActualQty: Record<string, MockChecklistActualQtyItem[]> = {};

// Фаза 13 (п.6): пер-походные замещения ингредиентов (TripIngredientSubstitution).
// Хранят дельту черновика состава блюда относительно каталога: from/to/ratio и
// добавленные вручную позиции (added=true). Закупка/дни/человек считают с ними.
export interface MockSubstitution {
  id: string;
  recipeId: string;
  fromIngredientId: string | null; // null = позиция добавлена руками
  toIngredientId: string | null;   // null = позиция мягко удалена из расчёта похода
  amountPerServing: number;        // количество на порцию (для расчёта закупки)
  ratio: number;
  added: boolean;
  removed?: boolean;               // true = мягкое удаление (рецепт в каталоге не тронут)
  comment?: string;
  /** FORM-meal-composition-spec: SCALED-правка хранится как «замена на себя» (from===to). */
  scale?: boolean;
  /** FORM-meal-composition-spec §3: EXTRA — АБСОЛЮТ на приём. Храним его напрямую
   * (absoluteAmount), чтобы пер-приёмные people не вносили дрейф округления при
   * round-trip per-serving↔абсолют (0,25/6×6 → 0,252 вместо 0,25). */
  absoluteAmount?: number;
  /** Composition-правки (§4) привязаны к приёму: PUT одного приёма не должен
   * снимать правки других приёмов того же рецепта (паритет с per-meal editSet). */
  mealId?: string;
}

export const substitutions: Record<string, MockSubstitution[]> = {};

let substitutionSeq = 1;

/** Фаза 13 (п.6): мягкое удаление позиции «в рамках похода» — то же замещение,
 * но с toIngredientId=null (продукт убирается из расчёта, рецепт в каталоге не меняется).
 * Legacy-хранилище removedItems объединяется с substitutions на чтении (GET/агрегация). */
export const removedItems: Record<string, MockSubstitution[]> = {};

let removedSeq = 1;

/**
 * U40 (список 26.10) / PLAN R3: ручные позиции закупки — продукты к дню или ко
 * всему походу ВНЕ блюд (антисептик, аптечка…). dayId=null → на весь поход.
 * Backend-задача R3: миграция `trip_manual_items` + контроллер с тем же контрактом.
 */
export interface MockManualItem {
  id: string;
  tripId: string;
  dayId: string | null;
  ingredientId: string;
  ingredientName: string;
  unit: string;
  amount: number;
  note?: string;
  createdAt: string;
  /** k3059: порядок перетаскивания внутри группы (день или весь поход). */
  position?: number;
}

export const manualItems: Record<string, MockManualItem[]> = {};

let manualSeq = 1;

/** Счётчик id блюд дня (k1691): пачка создаёт N блюд в одну миллисекунду. */
let mealSeq = 0;

/** Все пер-походные правки состава (замещения + удаления) одним списком. */
export function allTripEdits(tripId: string): MockSubstitution[] {
  return [...(substitutions[tripId] || []), ...(removedItems[tripId] || [])];
}

/** Строка сводки/закупки mock-сервера (unit + цены нужны для пересчёта при правках). */
export type TripEditRow = {
  ingredientId: string;
  catalogId?: string;
  ingredientName?: string;
  unit: string;
  totalAmount: number;
  plannedUnitPrice: number | null;
  actualUnitPrice: number | null;
  plannedCost: number | null;
  actualCost: number | null;
  overridden: boolean;
  hasPlannedPrice?: boolean;
};

/** Актуальная плановая цена продукта из in-memory прайса (последняя по effectiveFrom). */
export function priceOf(catalogId: string): number | null {
  const list = prices
    .filter(p => p.ingredientId === catalogId)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return list.length ? list[list.length - 1].pricePerUnit : null;
}

/** Применение пер-походных правок к строкам закупки: from→to × ratio,
 * ручные добавления (from=null), удаления (to=null → сумма не считается). */
export function applyTripEditsToRows<T extends TripEditRow>(
  tripId: string,
  rows: T[],
  scaleAmount: (amountPerServing: number) => number,
): T[] {
  const edits = allTripEdits(tripId);
  if (!edits.length) return rows;
  const idOf = (r: T) => String(r.catalogId ?? r.ingredientId);
  const out: T[] = rows.map(r => ({ ...r }));
  /** Пересчёт стоимостей строки через costOf (базовые единицы × цена за базовую единицу). */
  const recalc = (r: T) => {
    const u = r.unit || 'KG';
    r.plannedCost = r.plannedUnitPrice != null ? costOf(r.totalAmount, u, r.plannedUnitPrice) : null;
    r.actualCost = r.actualUnitPrice != null ? costOf(r.totalAmount, u, r.actualUnitPrice) : null;
  };
  for (const e of edits) {
    const srcIdx = e.fromIngredientId == null ? -1 : out.findIndex(r => idOf(r) === String(e.fromIngredientId));
    if (e.toIngredientId == null) {
      // мягкое удаление позиции в рамках похода
      if (srcIdx >= 0) {
        const row = out[srcIdx];
        row.plannedCost = null;
        row.actualCost = null;
        row.overridden = false;
        row.actualUnitPrice = null;
      }
      continue;
    }
    if (srcIdx >= 0) {
      // замена from→to: количество переносим на 'to' с коэффициентом ratio
      const src = out[srcIdx];
      const amount = src.totalAmount * (e.ratio || 1);
      src.plannedCost = null;
      src.actualCost = null;
      src.overridden = false;
      src.actualUnitPrice = null;
      const dstIdx = out.findIndex(r => idOf(r) === String(e.toIngredientId));
      if (dstIdx >= 0) {
        const dst = out[dstIdx];
        dst.totalAmount = dst.totalAmount + amount;
        recalc(dst);
      } else {
        const product = products.find(pr => pr.id === String(e.toIngredientId));
        const p = priceOf(String(e.toIngredientId)) ?? src.plannedUnitPrice;
        const o = ovFor(tripId, String(e.toIngredientId));
        const addedRow: T = {
          ...src,
          ingredientId: String(e.toIngredientId),
          catalogId: String(e.toIngredientId),
          ingredientName: product?.name ?? 'Замещённый продукт',
          unit: product?.unit ?? src.unit,
          totalAmount: amount,
          plannedUnitPrice: p,
          actualUnitPrice: o?.actualPrice ?? p,
          overridden: !!o,
          hasPlannedPrice: p != null,
        };
        recalc(addedRow);
        out.push(addedRow);
      }
    } else {
      // позиция добавлена руками (from=null либо 'from' отсутствует в базовых строках)
      if (out.some(r => idOf(r) === String(e.toIngredientId))) continue;
      // §3/V21: EXTRA — абсолют на приём (absoluteAmount); scaleAmount-фолбэк — для
      // legacy-правок без абсолютного значения.
      const amount = e.absoluteAmount ?? scaleAmount(e.amountPerServing || 0);
      const product = products.find(pr => pr.id === String(e.toIngredientId));
      const p = priceOf(String(e.toIngredientId));
      const o = ovFor(tripId, String(e.toIngredientId));
      const manualRow: TripEditRow = {
        ingredientId: String(e.toIngredientId),
        catalogId: String(e.toIngredientId),
        ingredientName: product?.name ?? 'Новый продукт',
        unit: product?.unit ?? 'KG',
        totalAmount: amount,
        plannedUnitPrice: p,
        actualUnitPrice: o?.actualPrice ?? p,
        plannedCost: null,
        actualCost: null,
        overridden: !!o,
        hasPlannedPrice: p != null,
      };
      recalc(manualRow as unknown as T);
      out.push(manualRow as unknown as T);
    }
  }
  return out;
}

export function ovFor(tripId: string, rowIngredientId: string) {
  const key = String(rowIngredientId).replace(/^ing/, '');
  return priceOverrides[tripId]?.[key];
}

/** Фаза 13 (п.1): mock работает в jsdom-тестах — клиентский стейдж (tripStaging,
 * localStorage) виден и здесь. Читаем массив id по префиксу ключа вкладки браузера. */
export function loadClientStage(prefix: string, tripId: string): Record<string, true> {
  try {
    const raw = (globalThis as any).localStorage?.getItem(`${prefix}-${tripId}`);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    const out: Record<string, true> = {};
    if (Array.isArray(arr)) for (const x of arr) if (typeof x === 'string') out[x] = true;
    return out;
  } catch {
    return {};
  }
}

// Auth хранилище
export interface MockUser {
  id: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role: 'USER' | 'ADMIN';
  createdAt: string;
}

/**
 * Демо-пользователи (эталон сида). Отдельная константа — k1645: миграция
 * персистентного состояния (v1 → v2) собирает скелет документа из ЭТАЛОНА, а не из
 * живых массивов (к моменту миграции они могут быть уже изменены).
 */
export const SEED_USERS: MockUser[] = [
  {
    id: '1',
    email: 'admin@provision.app',
    password: 'password123',
    firstName: 'Admin',
    lastName: 'User',
    role: 'ADMIN',
    createdAt: '2024-01-01'
  },
  {
    id: '2',
    email: 'user@provision.app',
    password: 'password123',
    firstName: 'John',
    lastName: 'Doe',
    role: 'USER',
    createdAt: '2024-01-15'
  }
];

/** Живые пользователи мока: сид + зарегистрированные в демо-сессии. */
export const users: MockUser[] = SEED_USERS.map(u => ({ ...u }));

// Утилиты
export const normalize = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

export const UNIT_LABELS: Record<string, string> = {
  KG: 'кг',
  L: 'л',
  PCS: 'шт',
  PACK: 'уп'
};

// Обработчик запросов
/** FORM-meal-composition-spec §3: scale 3 HALF_UP (эталон Java setScale(3, HALF_UP)). */
export const r3 = (x: number) => Math.round((x + Number.EPSILON) * 1000) / 1000;

export const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Ключ recipe'а правки: допускает и каталожный id ('rec1'), и trip-scoped копию ('rec1::ttrip1'). */
export function editRecipeKey(recipeId: string | null | undefined): string {
  const rid = String(recipeId ?? '');
  return rid.includes('::t') ? rid.split('::t')[0] : rid;
}

/** Ключ ингредиента правки: каталожный 'ingN' или trip-scoped снепшот 'ingN::ttripX'. */
export function editIngredientKey(ingredientId: string | null | undefined): string {
  const iid = String(ingredientId ?? '');
  return iid.includes('::t') ? iid.split('::t')[0] : iid;
}


// Мутаторы счётчиков: ES-импорт — live binding только для чтения, `++` у
// импортёра не сработал бы, поэтому инкремент живёт в модуле-владельце.
export function nextSubstitutionSeq(): number {
  substitutionSeq += 1;
  return substitutionSeq;
}

export function nextRemovedSeq(): number {
  removedSeq += 1;
  return removedSeq;
}

export function nextManualSeq(): number {
  manualSeq += 1;
  return manualSeq;
}

/**
 * k1691 (хвост среза 4): id нового блюда дня.
 *
 * Раньше блюдо получало `m-${Date.now()}` — два блюда, созданные в одну
 * миллисекунду (пачка `meals:batch` — ровно этот случай), сливались в один id.
 * Счётчик уникален в пределах сессии и монотонно растёт, а момент времени в
 * суффиксе сохраняет прежний вид id (`m-<ts>-<n>`).
 */
let mockIdSeq = 0;

/** Уникальный id мока: `<prefix>_<ms>_<n>` — два создания в одну миллисекунду не слипаются (k2040, #27). */
export function nextMockId(prefix: string): string {
  mockIdSeq += 1;
  return prefix + '_' + Date.now() + '_' + mockIdSeq;
}

export function nextMealId(): string {
  mealSeq += 1;
  return `m-${Date.now()}-${mealSeq}`;
}

/** Счётчики id правок состава (k1645: персистятся вместе с самими правками). */
export interface MockSequences {
  substitution: number;
  removed: number;
  manual: number;
}

/** Текущие счётчики — для снимка персистентного состояния. */
export function snapshotMockSequences(): MockSequences {
  return { substitution: substitutionSeq, removed: removedSeq, manual: manualSeq };
}

/**
 * Восстановление счётчиков после reload.
 *
 * Берём максимум из сохранённого и уже текущего значения: счётчик только растёт.
 * Вызывающий (mockStateSnapshot) поднимает значения до максимального id в
 * восстановленных строках (`sub-N`, `rmv-N`, `mi-N`) — иначе новый id после reload
 * совпал бы с существующим, и правки «склеились» бы.
 */
export function restoreMockSequences(seq: Partial<MockSequences> | null | undefined): void {
  const take = (current: number, next: unknown): number => {
    const n = Number(next);
    return Number.isFinite(n) && n > current ? Math.floor(n) : current;
  };
  substitutionSeq = take(substitutionSeq, seq?.substitution);
  removedSeq = take(removedSeq, seq?.removed);
  manualSeq = take(manualSeq, seq?.manual);
}

/**
 * KB-34 (план plans/done/2026-10-31-ux-audit-visual-inspection.md, подзадача 11):
 * mock-паритет ownership (AGENTS R3).
 *
 * Бэкенд резолвит поход ТОЛЬКО вместе с владельцем —
 * `tripRepository.findByIdWithDaysAndMeals(tripId, userId)` (TripService): чужой
 * поход неотличим от несуществующего (404 TRIP_NOT_FOUND) для обеих ролей, а
 * `GET /trips` — это `findByUserId`. Mock искал одним `trips.find(t => t.id)`,
 * поэтому прямой URL чужого похода открывал и позволял править чужие данные.
 *
 * Владелец берётся из токена сессии — тот же канал, что `/auth/me`
 * (`mock-access-token-<id>`). Если токена нет или он не резолвится в
 * пользователя, сессия считается неопределённой и mock остаётся пермиссивным
 * (прежний дефолт, см. mockTripsUpdate.test.ts «без токена — владелец users[0]»;
 * реальный API на запрос без токена отвечает 401, а не данными).
 */
export function sessionUserId(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const token = localStorage.getItem('accessToken') || '';
    const m = token.match(/mock-access-token-(\d+)$/);
    if (!m) return null;
    return users.some(u => u.id === m[1]) ? m[1] : null;
  } catch {
    return null;
  }
}

/** Поход текущей сессии; undefined — чужой (неотличим от несуществующего). */
export function findOwnTrip(tripId: string): Trip | undefined {
  const uid = sessionUserId();
  return trips.find(t => t.id === tripId && (uid == null || String(t.userId) === uid));
}

/** Поход текущей сессии либо 404 в той же форме, что и прочие not-found мока. */
export function ownTripOr404(tripId: string): Trip {
  const trip = findOwnTrip(tripId);
  if (!trip) {
    throw { status: 404, message: 'Not found', detail: `Trip ${tripId} not found` };
  }
  return trip;
}

/** Список походов текущей сессии (паритет `TripRepository.findByUserId`). */
export function visibleTrips(): Trip[] {
  const uid = sessionUserId();
  return uid == null ? trips : trips.filter(t => String(t.userId) === uid);
}

// ===================== BL-41: инъекция конфликта оптимистичной блокировки =====================
/**
 * Mock-паритет 409 CONCURRENT_MODIFICATION (R3).
 *
 * Настоящую гонку in-memory мок воспроизвести не может: клиент не передаёт
 * версию агрегата (на бэкенде её проверяет JPA `@Version`), поэтому «устаревшую»
 * запись нечем отличить. Для контракт-/e2e-сценариев диалога «данные изменились»
 * конфликт ВНЕДРЯЕТСЯ явно:
 *   - из теста — `armConcurrentConflict(tripId)`;
 *   - вручную в браузере — `localStorage.setItem('mock-concurrent-conflict', '<tripId>')`.
 * Следующая НЕ-GET мутация этого похода отдаёт 409 в той же форме, что backend
 * (`{status: 409, title: 'Conflict', detail: 'CONCURRENT_MODIFICATION: ...'}`),
 * после чего инъекция снимается — одна мутация, один конфликт.
 */
const concurrentConflictsOnce = new Map<string, number>();

export function armConcurrentConflict(tripId: string, times = 1): void {
  concurrentConflictsOnce.set(String(tripId), Math.max(1, times));
}

/** Снять инъекцию без срабатывания (изоляция тестов). */
export function clearConcurrentConflict(tripId?: string): void {
  if (tripId == null) concurrentConflictsOnce.clear();
  else concurrentConflictsOnce.delete(String(tripId));
}

/** Забрать инъекцию конфликта для похода, если она заряжена. */
export function takeConcurrentConflict(tripId: string): boolean {
  const key = String(tripId);
  const left = concurrentConflictsOnce.get(key);
  if (left != null) {
    if (left <= 1) concurrentConflictsOnce.delete(key);
    else concurrentConflictsOnce.set(key, left - 1);
    return true;
  }
  // ручной флаг для демо/отладки в браузере
  try {
    if (typeof localStorage === 'undefined') return false;
    if (localStorage.getItem('mock-concurrent-conflict') === key) {
      localStorage.removeItem('mock-concurrent-conflict');
      return true;
    }
  } catch {
    /* приватный режим/нет storage — инъекции нет */
  }
  return false;
}
