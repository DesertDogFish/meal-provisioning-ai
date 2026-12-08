/**
 * k388: пометка «состав похода офлайн» в очереди синка. Вынесено из
 * `SyncManager.ts` (k757) без изменения поведения.
 */

/**
 * k388: у типа composition в очереди два смысла, и оба — «самый свежий снимок».
 *
 *  - элемент с payload.items — правка состава приёма, которую надо дослать;
 *  - элемент с payload.offline — пометка «этот состав держит ещё не досланные
 *    правки других приёмов того же похода». Досылать нечего (тело пустое),
 *    но пока пометка стоит, офлайн-ответ GET composition не больше чем набор
 *    локальных правок: сервер ещё не знает о правке соседнего приёма, и его
 *    снимок тихо откатил бы её в UI.
 */
/** Индекс, под которым пометка похода лежит в запомненном снимке состава. */
export const COMPOSITION_OFFLINE_MEAL = '*';

export function compositionOfflineEntityId(tripId: string): string {
  return `${tripId}/${COMPOSITION_OFFLINE_MEAL}`;
}

/** k388: элемент очереди — не правка состава, а пометка «состав этого похода офлайн». */
export function isCompositionTripMark(item: { entityType: string; entityId: string }): boolean {
  return item.entityType === 'composition' && item.entityId.endsWith(`/${COMPOSITION_OFFLINE_MEAL}`);
}
