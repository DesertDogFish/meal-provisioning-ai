import test from 'node:test';
import assert from 'node:assert/strict';

import { onlyIterationDebt } from './guard-verdict.mjs';

test('только долг итераций - закрывать можно', () => {
  assert.equal(onlyIterationDebt('[итерации] Done-карточек без итерации: k1, k2\n[итерации] ещё строка'), true);
});

test('есть другое замечание - закрывать нельзя', () => {
  assert.equal(onlyIterationDebt('[итерации] Done-карточек без итерации: k1\n[доска] что-то не так'), false);
});

test('пустой вывод - не повод закрывать', () => {
  assert.equal(onlyIterationDebt(''), false);
});
