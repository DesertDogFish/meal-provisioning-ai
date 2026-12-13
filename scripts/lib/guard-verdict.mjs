/**
 * k2230: замкнутый круг долга итераций.
 * guard --strict красный из-за Done-карточек без итерации, а iteration-close откатывает
 * итерацию при красном guard. Разрешаем закрытие, ТОЛЬКО если все замечания - класса «итерации».
 */
export function onlyIterationDebt(output = '') {
  const problems = String(output)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('['));
  if (!problems.length) return false;
  return problems.every((l) => l.startsWith('[итерации]'));
}
