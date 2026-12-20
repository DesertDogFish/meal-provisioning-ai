import { test } from 'vitest';
import assert from 'node:assert/strict';

import { compare, dropRecords, gatedBaseline, jacocoLines, measure, moduleLines, nextBaseline } from './coverage-gate.mjs';
import { expandFiles, isTestFile, linesThreshold, matchGlob, parseAffected, pathMatches, perFileLines, perFileProblems, scopeVitestArgs } from './lib/coverage.mjs';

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

test('glob: ** пересекает каталоги, * - только внутри сегмента', () => {
  assert.equal(matchGlob('src/**/*.ts', 'src/a.ts'), true);
  assert.equal(matchGlob('src/**/*.ts', 'src/x/y/b.ts'), true);
  assert.equal(matchGlob('src/*.ts', 'src/x/y/b.ts'), false);
  assert.equal(matchGlob('src/**/*.ts', 'src/x/y/b.tsx'), false);
  assert.equal(matchGlob('src\\utils\\*.ts', 'src/utils/a.ts'), true);
});

test('expandFiles: дубли схлопываются, ненайденный glob - ошибка', () => {
  const files = ['src/a.ts', 'src/b.ts', 'scripts/c.mjs'];
  assert.deepEqual(expandFiles(['src/*.ts', 'src/a.ts'], files), ['src/a.ts', 'src/b.ts']);
  assert.throws(() => expandFiles(['src/*.tsx'], files), /не совпал/);
});

test('isTestFile: тесты и спеки распознаются', () => {
  assert.equal(isTestFile('src/a.test.ts'), true);
  assert.equal(isTestFile('src/a.spec.tsx'), true);
  assert.equal(isTestFile('src/a.ts'), false);
});

test('linesThreshold: порог из конфига vitest, без порога - null', () => {
  assert.equal(linesThreshold('thresholds: {\n  lines: 80,\n  perFile: true,\n}'), 80);
  assert.equal(linesThreshold('thresholds: { perFile: true }'), null);
});

test('pathMatches: абсолютный путь отчёта и относительная цель', () => {
  assert.equal(pathMatches('D:/p/src/components/A.tsx', 'src/components/A.tsx'), true);
  assert.equal(pathMatches('D:\\p\\src\\components\\A.tsx', 'src/components/A.tsx'), true);
  assert.equal(pathMatches('D:/p/src/components/AB.tsx', 'src/components/A.tsx'), false);
});

test('perFileLines: процент по строкам, округление до 0.1', () => {
  assert.deepEqual(perFileLines({ total: {}, 'D:/p/a.ts': { lines: { covered: 2, total: 3 } } }), [
    { file: 'D:/p/a.ts', covered: 2, total: 3, pct: 66.7 },
  ]);
});

test('perFileProblems: ниже порога - красный, на пороге - зелёный, нет данных - красный', () => {
  const summary = {
    'D:/p/src/a.ts': { lines: { covered: 8, total: 10 } },
    'D:/p/src/b.ts': { lines: { covered: 4, total: 10 } },
  };
  assert.deepEqual(perFileProblems(summary, 80, ['src/a.ts']), []);
  assert.equal(perFileProblems(summary, 80, ['src/b.ts']).length, 1);
  assert.match(perFileProblems(summary, 80, ['src/c.ts'])[0], /нет данных/);
  assert.equal(perFileProblems({ 'D:/p/src/a.ts': { lines: { covered: 0, total: 0 } } }, 80, ['src/a.ts']).length, 1);
});

test('scopeVitestArgs: related + include на каждый файл + json-summary', () => {
  const args = scopeVitestArgs(['src/a.ts', 'src/b.ts'], 'coverage/scope');
  assert.deepEqual(args.slice(0, 4), ['related', 'src/a.ts', 'src/b.ts', '--coverage']);
  assert.ok(args.includes('--coverage.include=src/a.ts'));
  assert.ok(args.includes('--coverage.include=src/b.ts'));
  assert.ok(args.includes('--coverage.reporter=json-summary'));
  assert.ok(args.includes('--coverage.reportsDirectory=coverage/scope'));
  assert.ok(args.includes('--passWithNoTests'));
});

test('parseAffected: число связанных тестов из вывода vitest', () => {
  assert.deepEqual(parseAffected('Affected  65 of 315 test files (related to src/a.ts)'), { affected: 65, total: 315 });
  assert.equal(parseAffected('нет строки'), null);
});
