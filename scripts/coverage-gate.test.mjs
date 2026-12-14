import { test } from 'vitest';
import assert from 'node:assert/strict';

import { compare, dropRecords, gatedBaseline, jacocoLines, measure, moduleLines, nextBaseline } from './coverage-gate.mjs';

const SUMMARY = {
  total: { lines: { covered: 1, total: 2 } },
  'D:/p/src/components/A.tsx': { lines: { covered: 8, total: 10 } },
  'D:/p/src/components/B.tsx': { lines: { covered: 2, total: 10 } },
  'D:/p/src/pages/C.tsx': { lines: { covered: 5, total: 10 } },
};

test('покрытие модуля - взвешенно по строкам', () => {
  assert.equal(moduleLines(SUMMARY, 'src/components'), 50);
  assert.equal(moduleLines(SUMMARY, 'src/pages'), 50);
});

test('модуль без файлов - null', () => {
  assert.equal(moduleLines(SUMMARY, 'src/mobile'), null);
});

test('measure по модулям', () => {
  assert.deepEqual(measure(SUMMARY), { components: 50, pages: 50 });
});

test('падение ниже baseline - красный', () => {
  assert.equal(compare({ components: 49 }, { components: 60 }).length, 1);
});

test('в пределах baseline - зелёный', () => {
  assert.deepEqual(compare({ components: 60 }, { components: 60 }), []);
});

test('нет данных при baseline - красный', () => {
  assert.equal(compare({}, { components: 40 }).length, 1);
});

test('рост поднимает baseline', () => {
  assert.deepEqual(nextBaseline({ components: 70 }, { components: 60 }), { components: 70 });
});

test('падение без разрешения не меняет baseline', () => {
  assert.deepEqual(nextBaseline({ components: 50 }, { components: 60 }), { components: 60 });
});

test('падение с разрешением опускает baseline', () => {
  assert.deepEqual(nextBaseline({ components: 50 }, { components: 60 }, { allowDrop: 'рефакторинг' }), { components: 50 });
});

test('JaCoCo: берётся итоговый LINE-счётчик', () => {
  const xml = [
    '<report name="backend">',
    '<package name="com/provision/service"><counter type="LINE" missed="10" covered="30"/></package>',
    '<counter type="LINE" missed="40" covered="160"/>',
    '</report>',
  ].join('\n');
  assert.equal(jacocoLines(xml), 80);
});

test('JaCoCo: пустой отчёт - null', () => {
  assert.equal(jacocoLines('<report></report>'), null);
});

test('k2896: без JaCoCo-отчёта backend не гейтится', () => {
  assert.deepEqual(gatedBaseline({ components: 50, backend: 82.8 }, false), { components: 50 });
});

test('k2896: с JaCoCo-отчётом backend в гейте', () => {
  assert.deepEqual(gatedBaseline({ components: 50, backend: 82.8 }, true), { components: 50, backend: 82.8 });
});

test('k2896: с отчётом, но без baseline backend - null (гейт по факту)', () => {
  assert.deepEqual(gatedBaseline({ components: 50 }, true), { components: 50, backend: null });
});

test('падение с причиной - запись с причиной сохраняется', () => {
  const drops = dropRecords({ components: 50 }, { components: 60 }, 'рефакторинг', '2026-12-13T00:00:00.000Z');
  assert.deepEqual(drops, [{ at: '2026-12-13T00:00:00.000Z', module: 'components', from: 60, to: 50, reason: 'рефакторинг' }]);
});

test('без причины - записей нет', () => {
  assert.deepEqual(dropRecords({ components: 50 }, { components: 60 }, ''), []);
});
