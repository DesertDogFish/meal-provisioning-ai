// k5980: продуктовые префиксы - настройка проекта; пустой список отключает продуктовые проверки.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isProductPath, normalizeSourcePrefixes, stagedScopeProblems } from './staged-scope.mjs';

describe('staged-scope: product.sourcePrefixes', () => {
  it('префиксы нормализуются: обратные слэши, ./ и лишние слэши', () => {
    assert.deepEqual(normalizeSourcePrefixes(['src', './backend/', 'e2e\\']), ['src/', 'backend/', 'e2e/']);
    assert.deepEqual(normalizeSourcePrefixes(['src/', 'src/']), ['src/']);
    assert.deepEqual(normalizeSourcePrefixes([null, '', '  ']), []);
  });

  it('путь продукта - под префиксом; пустой список не считает продуктом ничего', () => {
    const sourcePrefixes = ['src/', 'backend/'];
    assert.equal(isProductPath('src/app.ts', { sourcePrefixes }), true);
    assert.equal(isProductPath('backend\\src\\App.java', { sourcePrefixes }), true);
    assert.equal(isProductPath('scripts/guard.mjs', { sourcePrefixes }), false);
    assert.equal(isProductPath('src/app.ts', { sourcePrefixes: [] }), false);
  });

  it('граница префикса: srcx/ не продукт при src/', () => {
    assert.equal(isProductPath('srcx/app.ts', { sourcePrefixes: ['src/'] }), false);
  });

  it('staged: продуктовые вне файлов карточки блокируются, процессные проходят', () => {
    const scope = stagedScopeProblems({
      staged: ['src/app.ts', 'src/allowed.ts', 'scripts/guard.mjs', 'tasks/a.md'],
      allowedPatterns: ['src/allowed.ts'],
      sourcePrefixes: ['src/', 'backend/'],
    });
    assert.deepEqual(scope.blocked, ['src/app.ts']);
    assert.equal(scope.override, null);
  });

  it('staged: другой набор префиксов меняет решение (0/1/N)', () => {
    const staged = ['src/app.ts', 'backend/App.java', 'e2e/spec.ts'];
    assert.deepEqual(stagedScopeProblems({ staged, allowedPatterns: [], sourcePrefixes: [] }).blocked, []);
    assert.deepEqual(stagedScopeProblems({ staged, allowedPatterns: [], sourcePrefixes: ['backend/'] }).blocked, ['backend/App.java']);
    assert.deepEqual(stagedScopeProblems({ staged, allowedPatterns: [], sourcePrefixes: ['src/', 'backend/', 'e2e/'] }).blocked, staged);
  });

  it('override владельца снимает блокировку, но требует непустую причину', () => {
    const args = { staged: ['src/app.ts'], allowedPatterns: [], sourcePrefixes: ['src/'] };
    assert.equal(stagedScopeProblems({ ...args, overrideReason: '  ' }).blocked.length, 1);
    assert.deepEqual(stagedScopeProblems({ ...args, overrideReason: 'осознанный коммит' }), { blocked: [], override: 'осознанный коммит' });
  });
});
