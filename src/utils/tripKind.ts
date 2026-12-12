/**
 * k1672: тип события «поход / дом». Пока бэкенд поле не отдаёт, отсутствие kind
 * читается как HIKE - обычные походы не меняются.
 */
import type { TripKind } from '../types';

export const DEFAULT_TRIP_KIND: TripKind = 'HIKE';

/**
 * kind похода с обратной совместимостью: нет поля = HIKE.
 * Граница принимает unknown (Trip, DTO, null), внутри сужается до kind -
 * так чужие типы не обязаны структурно совпадать с локальным weak-type.
 */
export function tripKind(trip: unknown): TripKind {
  const kind = (trip as { kind?: TripKind | null } | null | undefined)?.kind;
  return kind === 'HOME' ? 'HOME' : DEFAULT_TRIP_KIND;
}

export function isHomeTrip(trip: unknown): boolean {
  return tripKind(trip) === 'HOME';
}
