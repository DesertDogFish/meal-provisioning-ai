/**
 * Хвост закрытия итерации и условие галочки дашборда (k2244).
 *
 * Вынесено из scripts/iteration-close.mjs и scripts/guard.mjs, чтобы порядок
 * «дашборд → guard» и отсутствие ложной галочки проверялись тестом, а не глазами.
 */

/**
 * Пересобрать дашборд, затем прогнать guard. Порядок важен: на первой итерации
 * нового дня dashboard-stale валит guard, и пересборка после него не выполнилась бы.
 * Ошибка пересборки дашборда не отменяет guard; ошибка guard возвращается в результате.
 */
export function runIterationTail({ rebuildDashboard, runGuard } = {}) {
  const order = [];
  let dashboardError = null;
  try {
    order.push('dashboard');
    rebuildDashboard?.();
  } catch (e) {
    dashboardError = e;
  }
  let guardError = null;
  try {
    order.push('guard');
    runGuard?.();
  } catch (e) {
    guardError = e;
  }
  return { order, dashboardError, guardError };
}

/** Имена контракта k2244: хвост закрытия итерации и галочка дашборда. */
export const finishIteration = runIterationTail;

/**
 * Галочка дашборда в guard: пушится ТОЛЬКО когда проблем нет - иначе в выводе
 * одновременно и проблема, и «✓ дашборд».
 * Возвращает true, если галочка добавлена.
 */
export function dashboardOkLine(problems, push) {
  if ((problems ?? []).length > 0) return false;
  push('дашборд: маркер, свежесть и содержимое');
  return true;
}

export const dashboardOk = dashboardOkLine;

/**
 * k2294: выдержка из вывода красного guard для сообщения об ошибке.
 *
 * Печатался хвост последних 2000 символов, а в нём чаще всего ✓-строки - на экране
 * выходило «✓ guard», хотя итерация не закрыта и записи откатаны. Оставляем замечания.
 */
export function guardFailureExcerpt(out, max = 2000) {
  const kept = String(out ?? '').split('\n').filter((line) => !/^\s*✓/.test(line)).join('\n').trim();
  return kept.length > max ? kept.slice(-max) : kept;
}
