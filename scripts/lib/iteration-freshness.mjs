/**
 * k2230: свежесть журналов итерации подтверждается ЗАПИСЬЮ итерации, а не mtime против коммита.
 *
 * Круг: коммит закрытия делал журналы «старше последнего коммита кода», spawn-guard
 * блокировал следующий старт, а iteration-close требовал отсутствия открытых замеров.
 * Правило: если последний коммит кода несёт k-id и этот k-id уже есть в журнале метрик,
 * итерация записана - mtime больше ничего не решает. Иначе работает прежняя проверка mtime.
 */

/** k-id из сообщения последнего коммита (или пустая строка). */
export function lastCommitCard(message = '') {
  return (String(message).match(/k\d+/) || [])[0] || '';
}

/** Есть ли запись итерации в журнале метрик: id целиком, k20 не совпадает с k200. */
export function iterationRecorded(metricsText = '', card = '') {
  if (!card) return false;
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- card - id карточки
  return new RegExp('\\b' + String(card) + '\\b').test(String(metricsText ?? ''));
}

/**
 * Замечания по свежести журналов.
 * files - { путь: mtimeMs }: так функция остаётся чистой и тестируется без файловой системы.
 */
export function freshnessProblems({ metricsText = '', lastCommitMessage = '', lastCommitMs = 0, files = {} } = {}) {
  const card = lastCommitCard(lastCommitMessage);
  if (card && iterationRecorded(metricsText, card)) return [];
  return Object.entries(files)
    .filter(([, mtime]) => lastCommitMs && Number(mtime) < Number(lastCommitMs))
    .map(([f]) => `${f} старше последнего коммита кода${card ? ' (' + card + ')' : ''} - итерация не закрыта (node scripts/iteration-close.mjs ...)`);
}
