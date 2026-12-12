/**
 * k1672: тип события «поход / дом». Пока бэкенд поле не отдаёт, отсутствие kind
 * читается как HIKE - обычные походы не меняются.
 */
import type { TripKind } from '../types';

export const DEFAULT_TRIP_KIND: TripKind = 'HIKE';

/** kind похода с обратной совместимостью: нет поля = HIKE. */
export function tripKind(trip: { kind?: TripKind } | null | undefined): TripKind {
  return trip?.kind ?? DEFAULT_TRIP_KIND;
}

export function isHomeTrip(trip: { kind?: TripKind } | null | undefined): boolean {
  return tripKind(trip) === 'HOME';
}
