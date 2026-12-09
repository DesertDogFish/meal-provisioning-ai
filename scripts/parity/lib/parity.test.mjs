/**
 * Самотесты чистых функций гейта (k1317): `node --test scripts/parity/lib/parity.test.mjs`.
 * Браузер не нужен — сравнитель принимает массивы записей.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PROPS,
  checkFormats,
  compareEntry,
  compareRecords,
  findOverlaps,
  isNested,
  isNoise,
  normBgImage,
  normColor,
  rectOverlap,
} from './parity.mjs';

/** Запись «собранного» элемента; поля по умолчанию — эталонная кнопка. */
function entry(over = {}) {
  return {
    role: 'submit',
    idx: 1,
    ancestors: [],
    text: 'Войти',
    w: 200,
    h: 44,
    fontSize: '14px',
    fontWeight: '600',
    ls: 'normal',
    textW: 40,
    pad: [0, 16, 0, 16],
    radius: 12,
    color: 'rgb(255, 255, 255)',
    bg: 'rgb(20, 30, 40)',
    border: 'rgba(0, 0, 0, 0)',
    bgImage: 'none',
    opacity: '1',
    maxWidth: 'none',
    placeholder: '',
    ...over,
  };
}

const ROLE = { role: 'submit', props: DEFAULT_PROPS };

test('normColor: rgba-запись, прозрачность и регистр сводятся к одному виду', () => {
  assert.equal(normColor('rgba(10, 20, 30, 0.5)'), 'rgba(10,20,30,0.5)');
  assert.equal(normColor('rgba(10,20,30,.5)'), 'rgba(10,20,30,0.5)');
  assert.equal(normColor('transparent'), normColor('rgba(0,0,0,0)'));
  assert.equal(normColor('rgb(255, 0, 0)'), 'rgba(255,0,0,1)');
});

test('normBgImage: путь url() сводится к имени файла, градиент нормализуется', () => {
  assert.equal(
    normBgImage('url("http://localhost:5173/src/assets/atmosphere/sea-login.webp")'),
    'url(sea-login.webp)',
  );
  assert.equal(
    normBgImage("url('file:///D:/repo/provisions/design-lab/assets/sea-login.webp')"),
    'url(sea-login.webp)',
  );
  assert.equal(normBgImage('none'), 'none');
  const a = normBgImage('linear-gradient(180deg, rgba(0, 0, 0, 0.48), rgba(0, 0, 0, 0.9))');
  const b = normBgImage('linear-gradient(180deg,rgba(0,0,0,0.48),rgba(0,0,0,0.9))');
  assert.equal(a, b);
});

test('compareEntry: совпадающие записи не дают расхождений', () => {
  assert.deepEqual(compareEntry(entry(), entry(), DEFAULT_PROPS), []);
});

test('compareEntry: расхождения box/font/pad/radius/color ловятся по допуску 1px', () => {
  const app = entry({ w: 260, h: 48, fontSize: '17px', fontWeight: '700', pad: [4, 8, 4, 8], radius: 20, color: 'rgb(0, 0, 0)' });
  const diffs = compareEntry(entry(), app, DEFAULT_PROPS);
  assert.ok(diffs.some((d) => d.startsWith('w 200→260')));
  assert.ok(diffs.some((d) => d.startsWith('h 44→48')));
  assert.ok(diffs.some((d) => d.startsWith('font 14px→17px')));
  assert.ok(diffs.some((d) => d.startsWith('weight 600→700')));
  assert.ok(diffs.some((d) => d.startsWith('pad')));
  assert.ok(diffs.some((d) => d.startsWith('radius 12→20')));
  assert.ok(diffs.some((d) => d.startsWith('color')));
});

test('compareEntry: ширина в пределах метрики шрифта (2px) и data-driven текст — не расхождение', () => {
  assert.deepEqual(compareEntry(entry(), entry({ w: 202 }), ['box']), []);
  assert.deepEqual(
    compareEntry(entry({ w: 131, textW: 115.7 }), entry({ w: 143, textW: 115.7 }), ['box']),
    [],
  );
});

test('compareEntry: bg не сравнивается, если с любой стороны есть background-image', () => {
  const mock = entry({ bgImage: 'url(art.webp)', bg: 'transparent' });
  const app = entry({ bgImage: 'url(art.webp)', bg: 'rgba(0, 0, 0, 0.2)' });
  assert.deepEqual(compareEntry(mock, app, ['bg']), []);
  assert.deepEqual(compareEntry(entry(), entry(), ['bgImage']), []);
  assert.deepEqual(compareEntry(entry({ bgImage: 'url(a.webp)' }), entry({ bgImage: 'url(b.webp)' }), ['bgImage']), [
    'bgImage url(a.webp)→url(b.webp)',
  ]);
});

test('compareEntry: props ограничивают набор сверяемых свойств', () => {
  const app = entry({ fontSize: '20px', color: 'rgb(1, 2, 3)' });
  assert.deepEqual(compareEntry(entry(), app, ['pad', 'radius']), []);
});

test('compareRecords: элемент карты, которого нет в приложении, — провал', () => {
  const res = compareRecords([ROLE], [entry()], []);
  assert.equal(res.missing, 1);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].kind, 'missing-app');
  assert.match(res.rows[0].diffs[0], /НЕТ В ПРИЛОЖЕНИИ/);
});

test('compareRecords: элемент карты, которого нет в макете, — тоже провал', () => {
  const res = compareRecords([ROLE], [], [entry()]);
  assert.equal(res.missing, 1);
  assert.equal(res.rows[0].kind, 'missing-mock');
});

test('compareRecords: сломанный элемент в фикстуре — расхождение', () => {
  const broken = entry({ h: 90 });
  const res = compareRecords([ROLE], [entry()], [broken]);
  assert.equal(res.missing, 0);
  assert.equal(res.diffCount, 1);
  assert.ok(res.rows[0].diffs.some((d) => d.startsWith('h 44→90')));
});

test('rectOverlap/isNested: площадь пересечения и вложенность', () => {
  const a = { x: 0, y: 0, w: 100, h: 50 };
  const b = { x: 50, y: 25, w: 100, h: 50 };
  assert.equal(rectOverlap(a, b), 1250);
  assert.equal(rectOverlap(a, { x: 100, y: 0, w: 10, h: 10 }), 0);
  assert.equal(isNested({ ancestors: [7] }, { idx: 7 }), true);
  assert.equal(isNested({ ancestors: [] }, { idx: 7 }), false);
});

test('findOverlaps: пересечение элементов одной группы — FAIL, вложенность и разные группы — нет', () => {
  const a = entry({ role: 'h1', idx: 1, overlapGroup: 'head', rect: { x: 0, y: 0, w: 200, h: 40 } });
  const b = entry({ role: 'sub', idx: 2, overlapGroup: 'head', rect: { x: 0, y: 30, w: 200, h: 20 } });
  const overlaps = findOverlaps([a, b], 1);
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].area, 2000);

  const child = entry({ role: 'sub', idx: 2, ancestors: [1], overlapGroup: 'head', rect: { x: 0, y: 30, w: 200, h: 20 } });
  assert.deepEqual(findOverlaps([a, child], 1), []);

  const other = entry({ role: 'sub', idx: 3, overlapGroup: 'foot', rect: { x: 0, y: 30, w: 200, h: 20 } });
  assert.deepEqual(findOverlaps([a, other], 1), []);

  const tiny = entry({ role: 'sub', idx: 4, overlapGroup: 'head', rect: { x: 0, y: 39.8, w: 200, h: 20 } });
  assert.deepEqual(findOverlaps([a, tiny], 50), []);
});

test('compareRecords: наложение в приложении попадает в отчёт', () => {
  const roles = [
    { role: 'h1', props: ['box'], overlapGroup: 'head' },
    { role: 'sub', props: ['box'], overlapGroup: 'head' },
  ];
  const mock = [
    entry({ role: 'h1', idx: 1, overlapGroup: 'head', rect: { x: 0, y: 0, w: 200, h: 40 } }),
    entry({ role: 'sub', idx: 2, overlapGroup: 'head', rect: { x: 0, y: 50, w: 200, h: 20 } }),
  ];
  const app = [
    entry({ role: 'h1', idx: 1, overlapGroup: 'head', rect: { x: 0, y: 0, w: 200, h: 40 } }),
    entry({ role: 'sub', idx: 2, overlapGroup: 'head', rect: { x: 0, y: 20, w: 200, h: 20 } }),
  ];
  const res = compareRecords(roles, mock, app);
  assert.equal(res.overlaps.length, 1);
  assert.equal(res.overlaps[0].side, 'app');
});

test('checkFormats: дата в родительном падеже, родительный вместо именительного', () => {
  assert.deepEqual(checkFormats('День 1 · 14 ноября, сб', ['date']), []);
  assert.deepEqual(checkFormats('1 мая — 4 мая', ['date']), []);
  assert.deepEqual(checkFormats('14 нояб.', ['date']), []);
  const bad = checkFormats('День 1 · 14 Ноябрь', ['date']);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /именительном/);
});

test('checkFormats: диапазон дат с разделителем и без', () => {
  assert.deepEqual(checkFormats('14 ноября — 20 ноября', ['range']), []);
  assert.deepEqual(checkFormats('1–4 мая', ['range']), []);
  assert.deepEqual(checkFormats('14 ноября - 20 ноября', ['range']), []);
  const bad = checkFormats('14 ноября 20 ноября', ['range']);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /разделителя/);
});

test('checkFormats: склонения счётных существительных', () => {
  assert.deepEqual(checkFormats('7 дней · 44 блюда', ['count']), []);
  assert.deepEqual(checkFormats('3 дня · 31 блюдо', ['count']), []);
  assert.deepEqual(checkFormats('1 день · 1 блюдо', ['count']), []);
  assert.deepEqual(checkFormats('5 дней · 2 человека', ['count']), []);
  assert.deepEqual(checkFormats('2 блюда', ['count']), []);
  const bad = checkFormats('3 день · 2 блюда', ['count']);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /3 дня/);
  // словоформа, отличная от леммы, тоже распознаётся (иначе «4 дней» проходил)
  const declined = checkFormats('4 дней · 9 блюд', ['count']);
  assert.equal(declined.length, 1);
  assert.match(declined[0], /4 дня/);
});

test('checkFormats: неокруглённые дробные числа в тексте', () => {
  assert.deepEqual(checkFormats('14 ноября — 20 ноября · 6 человек', ['number']), []);
  const bad = checkFormats('· 5.714285714285714 человек', ['number']);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /неокруглённое/);
});

test('checkFormats: сумма без копеек и процент', () => {
  assert.deepEqual(checkFormats('≈ 16 076 ₽', ['money']), []);
  assert.equal(checkFormats('307,54 ₽', ['money']).length, 1);
  assert.match(checkFormats('307,54 ₽', ['money'])[0], /копейками/);
  assert.deepEqual(checkFormats('куплено 60%', ['percent']), []);
});

test('compareRecords: проверка формата идёт по обеим сторонам и помечается стороной', () => {
  const roles = [{ role: 'stat', props: ['font'], format: ['count'] }];
  const mock = [entry({ role: 'stat', text: '3 дня', fontSize: '13px' })];
  const app = [entry({ role: 'stat', text: '3 день', fontSize: '13px' })];
  const res = compareRecords(roles, mock, app);
  assert.equal(res.diffCount, 1);
  assert.ok(res.rows[0].diffs.some((d) => d.startsWith('приложение «stat»')));
});

test('isNoise: отсев демо-данных по паттерну', () => {
  assert.equal(isNoise({ text: 'Картофель 45 ₽', cls: 'ptable-row' }, ['картоф']), true);
  assert.equal(isNoise({ text: 'Морковь', cls: 'ptable-row' }, ['^картоф']), false);
  assert.equal(isNoise({ text: 'x' }, ['[invalid']), false);
});

