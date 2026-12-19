// k5968: слой инструмента finalize_slice - права и отчёт без git.
// Сам срез (commit/tests/merge) покрыт services/finalize-slice.test.mjs на temp-репо.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createFinalizeTools, finalizeReport } from './finalize.mjs';

const storeStub = () => ({
  cards: { get: (id) => (id === 'k1' ? { id: 'k1', columnId: 'c2' } : null) },
  columns: { get: () => ({ id: 'c2', title: 'In Progress' }) },
});

describe('finalize_slice: права и отчёт', () => {
  it('агент не финализирует свой срез - FORBIDDEN без git', () => {
    const tools = createFinalizeTools({ store: storeStub(), root: process.cwd(), actor: 'agent', agent: 'coder-1' });
    const result = tools.finalizeSlice({ card: 'k1' });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'FORBIDDEN');
    assert.match(result.message, /самоприёмка/);
  });

  it('пустой card - INVALID_ARGUMENT', () => {
    const tools = createFinalizeTools({ store: storeStub(), root: process.cwd(), actor: 'lead' });
    const result = tools.finalizeSlice({ card: '  ' });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'INVALID_ARGUMENT');
  });

  it('отчёт: успех с числами, отказ с кодом, noop', () => {
    assert.match(finalizeReport({
      ok: true, card: 'k1', commit: { sha: 'abcdef1234' }, tests: { passed: 4, failed: 0 },
      merge: { commitRef: 'fedcba9876' }, cardOutcome: 'review',
    }), /^✓ авто-финализация k1: commit abcdef1234 · тесты 4\/0 · merge fedcba9876 · карточка → review$/);
    assert.match(finalizeReport({ ok: false, card: 'k1', code: 'TESTS', message: 'красные' }), /^✗ авто-финализация k1: TESTS - красные$/);
    assert.match(finalizeReport({ ok: true, noop: true, card: 'k1', message: 'уже сделано' }), /^= авто-финализация k1: уже сделано$/);
  });
});
