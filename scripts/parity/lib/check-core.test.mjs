/**
 * Самотесты чистых функций check.mjs: node --test scripts/parity/lib/check-core.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MEAL_TYPES, checkMealTypes, fieldKey, fillTripId, resolveMockFile, resolveScreen, resolveWidth, routeNeedsTrip, setDiff,
} from './check-core.mjs';

test('setDiff: только в макете / только в приложении, дубли схлопываются', () => {
  assert.deepEqual(setDiff(['✕', 'Отмена', 'Добавить'], ['✕', 'Отмена', 'Добавить']), { onlyA: [], onlyB: [] });
  assert.deepEqual(setDiff(['✕', 'Все категории'], ['✕', 'Все категории10']), {
    onlyA: ['Все категории'],
    onlyB: ['Все категории10'],
  });
  assert.deepEqual(setDiff(['a', 'a', 'b'], ['b']), { onlyA: ['a'], onlyB: [] });
});

test('fieldKey: placeholder важнее aria-label, иначе модалка сравнивает не то', () => {
  const mock = { tag: 'input', placeholder: 'Найти блюдо в каталоге…', ariaLabel: '', id: 'm-q' };
  const app = { tag: 'input', placeholder: 'Найти блюдо в каталоге…', ariaLabel: 'Найти блюдо', id: 'm-rec' };
  assert.equal(fieldKey(mock), 'input:Найти блюдо в каталоге…');
  assert.equal(fieldKey(app), 'input:Найти блюдо в каталоге…');
  assert.equal(fieldKey({ tag: 'select', ariaLabel: 'Все категории' }), 'select:Все категории');
  assert.equal(fieldKey({ tag: 'input' }), 'input');
});

test('checkMealTypes: ровно четыре канонических в порядке макета', () => {
  assert.equal(checkMealTypes(MEAL_TYPES, MEAL_TYPES).ok, true);
  const swapped = [...MEAL_TYPES];
  [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
  assert.equal(checkMealTypes(MEAL_TYPES, swapped).ok, false, 'порядок важен');
  assert.equal(checkMealTypes(MEAL_TYPES, MEAL_TYPES.slice(0, 3)).ok, false, 'трёх мало');
  assert.equal(checkMealTypes(MEAL_TYPES, [...MEAL_TYPES, 'Поздний ужин']).ok, false, 'лишний тип');
  assert.equal(checkMealTypes([], MEAL_TYPES).ok, false, 'пустой макет не считается совпадением');
});
test('resolveWidth: mobile 390, web 1440, явная ширина важнее', () => {
  assert.equal(resolveWidth('mobile'), 390);
  assert.equal(resolveWidth('web'), 1440);
  assert.equal(resolveWidth('mobile', 375), 375);
  assert.equal(resolveWidth('web', '390'), 390);
  assert.equal(resolveWidth('mobile', 'abc'), 390);
});

test('routeNeedsTrip/fillTripId: :id подставляется, готовый маршрут не трогаем', () => {
  assert.equal(routeNeedsTrip('/trips/:id?stage=menu'), true);
  assert.equal(routeNeedsTrip('/products'), false);
  assert.equal(fillTripId('/trips/:id?stage=menu', 37), '/trips/37?stage=menu');
  assert.equal(fillTripId('/trips/:id', 0), '/trips/0');
  assert.equal(fillTripId('/trips/:id', null), '/trips/:id');
  assert.equal(fillTripId('/products', 37), '/products');
});

test('resolveMockFile: имя из design-lab, путь от корня, абсолютный', () => {
  assert.equal(resolveMockFile('m-trips.html'), 'provisions/design-lab/m-trips.html');
  assert.equal(resolveMockFile('provisions/design-lab/trip2.html'), 'provisions/design-lab/trip2.html');
  assert.equal(resolveMockFile('D:/x/y.html'), 'D:/x/y.html');
  assert.equal(resolveMockFile(''), '');
});

test('resolveScreen: известный экран, ad-hoc --mock/--path, ошибки', () => {
  const screens = { trip: { mock: 'trip-web.html', appPath: '/trips/:id?stage=menu', gate: { heads: true } } };
  const known = resolveScreen({ screen: 'trip', screens });
  assert.equal(known.screenName, 'trip');
  assert.equal(known.cfg.gate.heads, true);
  const adhoc = resolveScreen({ mock: 'm-trips.html', appPath: '/trips', screens });
  assert.equal(adhoc.screenName, 'custom');
  assert.equal(adhoc.cfg.gate.buttons, true, 'ad-hoc получает гейт по умолчанию');
  assert.match(resolveScreen({ screen: 'nope', screens }).error, /Неизвестный экран/);
  assert.match(resolveScreen({ mock: 'x.html', screens }).error, /--mock и --path/);
});

