/**
 * Патч «UX-список 26.10» (U40) / PLAN R3: ручные позиции закупки
 * (продукты к дню или ко всему походу, вне блюд).
 *
 * Контракт (mock-реализация в `mockServer.ts`; backend-задача R3 — миграция
 * `trip_manual_items` + контроллер с теми же путями/полями):
 *   GET    /trips/{id}/manual-items            → TripManualItem[]
 *   POST   /trips/{id}/manual-items            → TripManualItem (201)
 *   DELETE /trips/{id}/manual-items/{itemId}   → 204
 */
import type { UnitOfMeasure } from '../types';

import { api } from './client';

export interface TripManualItem {
  id: string;
  tripId: string;
  /** null = позиция на весь поход; иначе — id дня (всегда строка, см. normalizeManualItem) */
  dayId: string | null;
  ingredientId: string;
  ingredientName: string;
  unit: UnitOfMeasure;
  /** абсолютное количество (базовые единицы: кг/л/шт/уп) — НЕ на порцию */
  amount: number;
  note?: string;
  /** k3059 (§7а): явный порядок перетаскивания; null = не переставляли. */
  position?: number | null;
}

export interface ManualItemInput {
  dayId?: string | null;
  ingredientId: string;
  amount: number;
  note?: string;
}

/**
 * C4 (#7): бэкенд отдаёт `ManualItemResponse` с числовыми `Long id/tripId/dayId`
 * (Java), а мок — строки. Фронт сравнивает dayId через фильтры (`manualForDay`,
 * `manualForTrip`) и держит их в state как `string`, поэтому числовой dayId
 * ломал фильтрацию: позиция дня не находилась (день показывал пустой список —
 * «добавил, а не видно, видно только после переоткрытия»), а день-независимая
 * позиция (dayId = null) с number-днями попадала в «на весь поход».
 *
 * Нормализуем на границе API: любые числовые идентификаторы → строки,
 * '' и undefined → null. Экспортируется — есть тест на паритет с моком.
 */
export function normalizeManualItem(raw: unknown): TripManualItem {
  const r = (raw ?? {}) as Record<string, unknown>;
  const asId = (v: unknown): string => (v == null ? '' : String(v));
  const dayIdRaw = r.dayId;
  const dayId = dayIdRaw == null || dayIdRaw === '' ? null : String(dayIdRaw);
  return {
    id: asId(r.id),
    tripId: asId(r.tripId),
    dayId,
    ingredientId: asId(r.ingredientId),
    ingredientName: r.ingredientName == null ? '' : String(r.ingredientName),
    unit: (r.unit ?? 'PCS') as UnitOfMeasure,
    amount: Number(r.amount),
    note: r.note == null ? undefined : String(r.note),
    position: r.position == null ? null : Number(r.position),
  };
}

/**
 * Порядок отображения ручных позиций (k3059, §7а): position перетаскивания,
 * затем id (старые строки без position). Один компаратор на фронт.
 */
export function compareManualItems(a: TripManualItem, b: TripManualItem): number {
  const ap = a.position ?? Number.MAX_SAFE_INTEGER;
  const bp = b.position ?? Number.MAX_SAFE_INTEGER;
  if (ap !== bp) return ap - bp;
  return String(a.id).localeCompare(String(b.id), 'ru', { numeric: true });
}

export async function getManualItems(tripId: string): Promise<TripManualItem[]> {
  const data = await api.get<unknown[]>(`/trips/${tripId}/manual-items`);
  // Сортировка на загрузке: порядок меню не должен зависеть от порядка строк в ответе.
  return Array.isArray(data) ? data.map(normalizeManualItem).sort(compareManualItems) : [];
}

export async function addManualItem(tripId: string, input: ManualItemInput): Promise<TripManualItem> {
  const raw = await api.post<unknown>(`/trips/${tripId}/manual-items`, {
    dayId: input.dayId ?? null,
    ingredientId: input.ingredientId,
    amount: input.amount,
    note: input.note || undefined,
  });
  return normalizeManualItem(raw);
}

export async function deleteManualItem(tripId: string, itemId: string): Promise<void> {
  await api.del(`/trips/${tripId}/manual-items/${itemId}`);
}
