import { test } from 'vitest';
import assert from 'node:assert/strict';

import { onlyIterationDebt, problemRules } from '../../dsh-orchestrator/lib/process/guard-verdict.mjs';

// Реальные форматы вывода guard (не придуманные).
const REAL_ONE = `Проблемы: 1 штука [итерации 1].
• Done-карточек без итерации: k1, k2
  Правило: итерации`;

const REAL_MIXED = `Проблемы: 2 штуки [итерации 1 · доска 1].
• Done-карточек без итерации: k1
  Правило: итерации
• completedAt у карточек не в Done: k9
  Правило: доска`;

test('реальная сводка [итерации 1] + Правило: итерации - закрывать можно', () => {
  assert.equal(onlyIterationDebt(REAL_ONE), true);
});

test('реальная сводка [итерации 1 · доска 1] - закрывать нельзя', () => {
  assert.equal(onlyIterationDebt(REAL_MIXED), false);
});

test('классы из сводки разбираются', () => {
  assert.deepEqual(problemRules(REAL_MIXED), ['итерации', 'доска']);
});

test('только строка Правило без сводки - можно', () => {
  assert.equal(onlyIterationDebt('• что-то\n  Правило: итерации'), true);
});

test('пустой вывод - не повод закрывать', () => {
  assert.equal(onlyIterationDebt(''), false);
});
