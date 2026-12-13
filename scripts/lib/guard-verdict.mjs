/**
 * k2230: замкнутый круг долга итераций.
 * guard --strict красный из-за Done-карточек без итерации, а iteration-close откатывает
 * итерацию при красном guard. Закрытие разрешаем, ТОЛЬКО если все замечания - класса «итерации».
 *
 * Реальный формат вывода guard:
 *   Проблемы: 1 штука [итерации 1].
 *   • Done-карточек без итерации: k1, k2
 *     Правило: итерации
 * Сводка перечисляет классы через «·»: [итерации 1 · доска 1].
 */
export function problemRules(output = '') {
  const text = String(output);
  const rules = new Set();
  // сводка: [итерации 1] / [итерации 1 · доска 1]
  for (const m of text.matchAll(/Проблемы:\s*\d+\s*штук[аи]?\s*\[([^\]]+)\]/g)) {
    for (const part of m[1].split('·')) {
      const name = part.trim().match(/^(.+?)\s+\d+$/);
      if (name) rules.add(name[1].trim());
    }
  }
  // детали: «Правило: итерации»
  for (const m of text.matchAll(/Правило:\s*([а-яё][а-яё-]*)/gi)) rules.add(m[1].trim());
  return [...rules];
}

export function onlyIterationDebt(output = '') {
  const rules = problemRules(output);
  if (!rules.length) return false;
  return rules.every((r) => r === 'итерации');
}
