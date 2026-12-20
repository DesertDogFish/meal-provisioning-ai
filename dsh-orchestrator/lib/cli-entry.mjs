/**
 * k5977: признак прямого запуска модуля - один владелец вместо копии в каждом CLI.
 *
 * Рантайм бандла запускает свои команды файлами (node <модуль>), а не обёртками
 * продукта: модулю нужно самому решить, запускать ли CLI при импорте.
 */
import { pathToFileURL } from 'node:url';

/**
 * true, если модуль запущен напрямую (node <файл>), а не импортирован из кода или теста.
 *
 * @param {string} metaUrl `import.meta.url` вызывающего модуля (в чужой области его нет).
 * @param {string[]} [argv] аргументы процесса, по умолчанию текущие.
 * @returns {boolean}
 */
export function isCliEntry(metaUrl, argv = process.argv) {
  if (!metaUrl || !argv?.[1]) return false;
  try {
    return new URL(metaUrl).href === pathToFileURL(argv[1]).href;
  } catch {
    return false;
  }
}
