/**
 * k1687 (R8): trip-level mock-роуты похода - вынесено из mockTripsPart1.ts.
 *
 * Только ветки, которые целиком отвечают сами (возвращают результат или бросают 404).
 */
import { findOwnTrip } from './mockState';

/** PUT /trips/:id/days/:dayId - смена числа людей по дню (peopleOverride). */
export function handleDayPeoplePut(parts: string[], body: { peopleOverride?: unknown } | undefined) {
  const tripId = parts[1];
  const dayId = parts[3];
  const trip = findOwnTrip(tripId);
  if (!trip) {
    throw { status: 404, message: 'Not found', detail: `Trip ${tripId} not found` };
  }
  const day = (trip.days || []).find(d => d.id === dayId);
  if (!day) {
    throw { status: 404, message: 'Not found', detail: `Trip day ${dayId} not found` };
  }
  const raw = body?.peopleOverride;
  const before = day.peopleOverride;
  day.peopleOverride = raw == null || String(raw) === '' ? undefined : Number(raw);
  // k1702: повтор того же числа (реплей) не правка — флаги не трогаем.
  if (day.peopleOverride !== before) {
    // B2: пересчёт порций по дню снимает утверждение меню (как в бэкенде).
    trip.menuApproved = false;
    // k1681: изменение состава/меню снимает и утверждение закупки
    trip.shoppingApproved = false;
  }
  return day;
}
