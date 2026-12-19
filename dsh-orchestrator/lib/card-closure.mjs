// k5946: закрытая карточка - единая точка правды о "Done/Archive".
//
// До этого правила были размазаны копиями в live-status/spawn/agent-live, и каждая
// проверяла только id колонки. Карточка закрыта, если стоит done_at, статус done или
// она лежит в колонке Done/Archive (id или заголовок). Для бюджета ошибок нужен ещё
// момент закрытия: red-событие после него к работе карточки уже не относится.

/** Семантические id закрытых колонок (§6.2). */
export const CLOSED_COLUMN_IDS = Object.freeze(['done', 'archive']);

const CLOSED_COLUMN_TITLES = new Set(CLOSED_COLUMN_IDS);
const DEFAULT_CLOSED_IDS = new Set(CLOSED_COLUMN_IDS);

const titleOf = (column) => String(column?.title ?? '').trim().toLowerCase();

/**
 * id колонок, означающих закрытие: семантические done/archive плюс колонки с этими
 * заголовками (легаси-доски и тесты живут на c1..c4).
 */
export function closedColumnIds(store) {
  const ids = new Set(CLOSED_COLUMN_IDS);
  for (const column of store?.columns?.list?.() ?? []) {
    if (CLOSED_COLUMN_TITLES.has(titleOf(column))) ids.add(column.id);
  }
  return ids;
}

/** Карточка закрыта: done_at, статус done или колонка Done/Archive. null - не закрыта. */
export function isClosedCard(card, closedIds = DEFAULT_CLOSED_IDS) {
  if (!card) return false;
  if (card.doneAt) return true;
  if (card.status === 'done') return true;
  return closedIds.has(card.columnId);
}

/**
 * Момент закрытия карточки в мс: done_at, иначе позднейшее событие done или вход в
 * закрытую колонку. null - карточка открыта или момент закрытия неизвестен (легаси).
 */
export function cardClosedAt(card, events = [], closedIds = DEFAULT_CLOSED_IDS) {
  if (!isClosedCard(card, closedIds)) return null;
  const own = Date.parse(String(card.doneAt ?? ''));
  if (Number.isFinite(own)) return own;
  let best = null;
  for (const event of events ?? []) {
    const hit = event?.kind === 'done'
      || (event?.kind === 'column_enter' && closedIds.has(event?.payload?.to));
    if (!hit) continue;
    const ms = Date.parse(String(event?.ts ?? ''));
    if (Number.isFinite(ms) && (best === null || ms > best)) best = ms;
  }
  return best;
}
