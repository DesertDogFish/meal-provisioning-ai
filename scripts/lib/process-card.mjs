/**
 * process-14.12 (P1-3): один критерий «карточка чинит процессный контур».
 * Используют spawn-guard (обход блокировки долгом итераций) и дашборд
 * (метрика process/product) — чтобы правило не расползлось по двум копиям.
 */
export function isProcessCard(card) {
  const text = [card?.title, card?.note, card?.label].join(' ');
  return /process[- ]?guard|процесс|гипотез|журнал|guard|\bci\b|борд|доск/i.test(text)
    || /tasks\/(process|guard|hypothesis|ci|board|improve)/i.test(String(card?.note || ''));
}

/** Соотношение процессных и продуктовых карточек в снимке доски. */
export function processProductSplit(cards) {
  const list = Array.isArray(cards) ? cards : [];
  const process = list.filter(isProcessCard).length;
  return { process, product: list.length - process, total: list.length };
}

/**
 * P1-3: WIP-лимит на процессный долг. По умолчанию 1 — контур не должен
 * съедать оба слота кодеров; поднимается осознанно в tmp/worker-settings.json.
 */
export function processWipIssue(cards, settings = {}, { exceptId = null, columnId = 'c2' } = {}) {
  const limit = Math.max(1, Number(settings?.processWipLimit) || 1);
  const active = (Array.isArray(cards) ? cards : [])
    .filter((c) => c.columnId === columnId && c.id !== exceptId && isProcessCard(c));
  return active.length >= limit ? { count: active.length, limit, ids: active.map((c) => c.id) } : null;
}
