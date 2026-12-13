/**
 * k2159: режим карточки для flow.mjs.
 *
 * micro - правка 1-2 файлов без миграций: план и апрув не нужны, но файл задачи,
 * замер, строка ретро, тесты и guard сохраняются. 3+ файла или миграция - отказ (full).
 */
export const MIGRATION_RE = /миграц|flyway|v\d{3}__|db\/migration|migration/i;

/** Уникальные файлы, упомянутые в тексте карточки (пути вида dir/...ext). */
export function mentionedFiles(text) {
  const files = new Set();
  for (const m of String(text ?? '').matchAll(/(?:src|scripts|backend|e2e|docs|tasks|provisions|public)\/[\w./-]+\.[a-z]+/gi)) {
    files.add(m[0].toLowerCase());
  }
  return [...files];
}

/** Режим по карточке: lite | quick | micro | full. */
export function modeOfCard(card) {
  const text = ((card?.title || '') + ' ' + (card?.note || '')).toLowerCase();
  const label = String(card?.label || '').toLowerCase();
  const files = mentionedFiles(text);
  const big = /миграц|деньг|чек|цен[аы]|поход владельц|несколько экранов|гейт паритет|перенос|макет|реплей|слиян|полигон|авторизац|auth/.test(text)
    || label.includes('mock-port');
  if (big || MIGRATION_RE.test(text)) return 'full';
  if (/радиус|отступ|формат|margin|padding|цвет|шрифт|название теста|переименова/.test(text)) return 'lite';
  if (label.includes('bug') || /баг|дефект|не работает|теряется|врёт/.test(text)) return 'quick';
  // k2215/k2159: micro - ТОЛЬКО явно: пометка в карточке или флаг --mode micro,
  // не по числу упомянутых файлов (эвристика молча уводила обычные карточки в micro).
  if (/\[micro\]|режим[:\s]+micro|mode[:\s]+micro/.test(text)) return 'micro';
  if (files.length >= 1 && files.length <= 2) return 'full';
  return 'full';
}
