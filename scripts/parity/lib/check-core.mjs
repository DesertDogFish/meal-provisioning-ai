/**
 * k1688: чистые функции структурной сверки модалки для check.mjs.
 *
 * Без браузера и файлов: на вход подписи DOM, собранные страницей, на выходе
 * нормализация и сравнение наборов/порядка.
 * Тесты: node --test scripts/parity/lib/check-core.test.mjs
 */

/** Канонические подписи четырёх типов приёма в порядке макета (#m-type). */
export const MEAL_TYPES = ['Завтрак', 'Обед', 'Ужин', 'Перекус'];

/** Разность множеств с сохранением порядка: что есть только в макете и что только в приложении. */
export function setDiff(mock = [], app = []) {
  const A = new Set(mock);
  const B = new Set(app);
  return { onlyA: [...A].filter((x) => !B.has(x)), onlyB: [...B].filter((x) => !A.has(x)) };
}

/**
 * Ключ поля для сверки: видимый placeholder важнее aria-label/id.
 * Иначе одинаковый placeholder («Найти блюдо в каталоге…») выглядит расхождением
 * только потому, что в приложении к нему добавлен aria-label.
 */
export function fieldKey(field = {}) {
  const label = field.placeholder || field.ariaLabel || field.id || '';
  return (field.tag || 'input') + (label ? ':' + label : '');
}

/** Типы приёма: ровно четыре канонических в порядке макета, без дублей и лишних. */
export function checkMealTypes(mock = [], app = []) {
  const expected = MEAL_TYPES;
  const canonical = (list) => list.length === expected.length && list.every((x, i) => x === expected[i]);
  return { ok: canonical(mock) && canonical(app), expected, mock, app };
}
