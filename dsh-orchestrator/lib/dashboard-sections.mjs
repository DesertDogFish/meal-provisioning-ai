/**
 * Порт scripts/lib/dashboard-sections.mjs в пакет: пока только помощники, нужные
 * тик-отчёту. Полные сборщики секций дашборда остаются в scripts/lib/.
 */

/** Заголовок карточки не длиннее max: хвост заменяется многоточием. */
export function shortTitle(title, max = 70) {
  const t = String(title ?? '').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}
