// Реестр гипотез ↔ инжект: одно правило для drift, guard и iteration-close.
import { describe, it } from 'node:test';
import { expect } from '../../../testlib/expect.mjs';

import { confirmedHypothesisIds, declaredHypothesisIds, injectRevision, injectSyncReport, listedHypothesisIds, missingFromInject, ruleHypothesisIds } from '../../../lib/guard/rules/inject-sync.mjs';

const ROWS = [
  { id: 'H1', status: 'подтверждена: n=4' },
  { id: 'H2', status: 'проверяется' },
  { id: 'H3', status: 'будет подтверждена' },
];

describe('inject-sync: подтверждённые и объявленные', () => {
  it('подтверждённая - по статусу, а не по слову в тексте', () => {
    expect(confirmedHypothesisIds({ rows: ROWS })).toEqual(['H1']);
  });

  it('архивная подтверждённая H тоже правило', () => {
    const archive = '| H9 | 01.01 | г | п | подтверждена |\n';
    expect(confirmedHypothesisIds({ rows: ROWS, archiveText: archive }).sort()).toEqual(['H1', 'H9']);
  });

  it('missing уважает и текст инжекта, и реестр правил', () => {
    expect(missingFromInject(['H1', 'H9'], 'Гипотезы в инжекте: H1\n')).toEqual(['H9']);
    expect(missingFromInject(['H1', 'H9'], 'Гипотезы в инжекте: H1\n', new Set(['H9']))).toEqual([]);
  });

  it('объявленные - весь текст, список - только строка «Гипотезы в инжекте:»', () => {
    const inject = 'Гипотезы в инжекте: H1, H2\nправило H7 в блоке\n';
    expect([...declaredHypothesisIds(inject)].sort()).toEqual(['H1', 'H2', 'H7']);
    expect([...listedHypothesisIds(inject)].sort()).toEqual(['H1', 'H2']);
  });

  it('ревизия и сводка', () => {
    expect(injectRevision('Ревизия инжекта после итерации: 42\n')).toBe(42);
    expect(injectRevision('без строки')).toBe(0);
    const report = injectSyncReport({ rows: ROWS, injectText: 'Гипотезы в инжекте: H1, H2\nРевизия инжекта после итерации: 7\n' });
    expect(report).toMatchObject({ confirmed: 1, missing: [], rev: 7, listed: 2 });
  });

  it('битый реестр правил - пусто, а не падение', () => {
    expect(ruleHypothesisIds('{ битый').size).toBe(0);
    expect(ruleHypothesisIds('{"rules":[{"id":"H9"}]}').has('H9')).toBe(true);
  });
});
