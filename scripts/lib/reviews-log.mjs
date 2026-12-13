/**
 * k2501: автосбор полей ревью из tasks/reviews.jsonl по карточке.
 *
 * Что можно честно взять из журнала вердиктов:
 *  - rounds  - число записей карточки (каждый вердикт = раунд ревью);
 *  - t-review - сумму явных minutes/tReview, если ревьюер их пишет; иначе размах
 *    от первого до последнего вердикта (сколько шло ревью от первого до финала).
 * Один вердикт без минут - длительность неизвестна: возвращаем null, а не 0.
 */

/** Записи журнала: по строке JSON; битая строка пропускается. */
export function parseReviewLog(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
}

/** Авто-поля ревью карточки: { reviews, rounds, tReview } (строки или null). */
export function reviewAutoForCard(records, card) {
  const mine = (records ?? []).filter((r) => r && r.card === card);
  const minutes = mine.map((r) => Number(r.minutes ?? r.tReview)).filter((n) => Number.isFinite(n));
  let tReview = null;
  if (minutes.length) {
    tReview = String(minutes.reduce((a, b) => a + b, 0));
  } else if (mine.length >= 2) {
    const times = mine.map((r) => Date.parse(r.at)).filter(Number.isFinite);
    if (times.length >= 2) tReview = String(Math.round((Math.max(...times) - Math.min(...times)) / 60000));
  }
  return { reviews: mine.length, rounds: mine.length ? String(mine.length) : null, tReview };
}
