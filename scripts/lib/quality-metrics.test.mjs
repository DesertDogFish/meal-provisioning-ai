import { test } from 'vitest';
import assert from 'node:assert/strict';

import { fileStats, formatSection, trend, worstFiles } from '../../dsh-orchestrator/lib/process/quality-metrics.mjs';

const E = [
  { path: 'src/big.tsx', lines: 640, text: 'const a: any = 1; // TODO: k1 поправить' },
  { path: 'src/small.ts', lines: 120, text: 'const b = 2;' },
  { path: 'src/mid.ts', lines: 501, text: 'let c = 3 as any;' },
];

test('счётчики: файлы >500, any, TODO', () => {
  assert.deepEqual(fileStats(E), { files: 3, bigFiles: 2, any: 2, todo: 1 });
});

test('пустой список - нули', () => {
  assert.deepEqual(fileStats([]), { files: 0, bigFiles: 0, any: 0, todo: 0 });
});

test('топ худших файлов по длине', () => {
  assert.deepEqual(worstFiles(E, 2).map((w) => w.path), ['src/big.tsx', 'src/mid.ts']);
});

test('тренд между снимками', () => {
  assert.deepEqual(trend({ bigFiles: 5, any: 2, todo: 3 }, { bigFiles: 4, any: 2, todo: 5 }), { bigFiles: -1, any: 0, todo: 2 });
});

test('первый снимок - тренда нет', () => {
  assert.equal(trend(null, { bigFiles: 1, any: 0, todo: 0 }), null);
});

test('секция содержит числа и топ', () => {
  const lines = formatSection({ stats: fileStats(E), worst: worstFiles(E, 2), delta: { bigFiles: -1, any: 0, todo: 1 }, coverage: { components: 95.8, pages: 100 } });
  assert.match(lines[0], /any 2/);
  assert.match(lines[2], /тренд/);
  assert.equal(lines.filter((l) => l.startsWith('  ')).length, 2);
});
