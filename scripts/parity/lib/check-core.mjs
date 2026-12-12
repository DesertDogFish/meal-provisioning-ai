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

/* --------------------------------------------------------- вид, маршрут, цель */

export const WEB_WIDTH = 1440;
export const MOBILE_WIDTH = 390;

/** Ширина по виду: явная --width важнее, иначе mobile 390 / web 1440. */
export function resolveWidth(view = 'web', width) {
  const n = Number(width);
  if (Number.isFinite(n) && n > 0) return n;
  return view === 'mobile' ? MOBILE_WIDTH : WEB_WIDTH;
}

/** Нужен ли поход для маршрута: в шаблоне есть :id. */
export function routeNeedsTrip(route = '') {
  return /:id\b/.test(String(route));
}

/** Маршрут приложения с подставленным id похода: :id -> 37; без id шаблон не трогаем. */
export function fillTripId(route = '', tripId) {
  if (tripId == null || tripId === '') return route;
  return String(route).replace(/:id\b/g, String(tripId));
}

/**
 * Файл макета из --mock: имя без слэшей ищется в design-lab, путь со слэшами -
 * от корня проекта, абсолютный остаётся как есть.
 */
export function resolveMockFile(mock = '', designDir = 'provisions/design-lab') {
  const raw = String(mock || '').trim();
  if (!raw) return '';
  const slashed = raw.replace(/\\/g, '/');
  if (/^([A-Za-z]:\/|\/)/.test(slashed)) return slashed;
  if (slashed.includes('/')) return slashed;
  return designDir.replace(/\/+$/, '') + '/' + slashed;
}

/**
 * Экран из --screen или разовый из --mock + --path.
 * Возвращает { screenName, mock, appPath, cfg } либо { error }.
 */
export function resolveScreen({ screen = '', mock = '', appPath = '', screens = {} } = {}) {
  if (screen && !screens[screen]) {
    return { error: 'Неизвестный экран: ' + screen + '. Доступны: ' + Object.keys(screens).join(', ') };
  }
  const base = screens[screen] || {};
  const mockFile = mock || base.mock;
  const route = appPath || base.appPath;
  if (!mockFile || !route) return { error: 'Нужны --mock и --path (или известный --screen).' };
  const cfg = { gate: { heads: true, tabs: true, buttons: true }, ...base, mock: mockFile, appPath: route };
  return { screenName: screen || 'custom', mock: mockFile, appPath: route, cfg };
}

