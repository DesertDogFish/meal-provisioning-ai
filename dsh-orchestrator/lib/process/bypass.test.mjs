// k5949: ручка «без обходов» - правила отказа, учёт маркеров и реестр маршрутов.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BYPASS_ERROR_CODE,
  BYPASS_ROUTES,
  BypassForbiddenError,
  FORBID_BYPASS_SETTING,
  assertBypassAllowed,
  bypassGuardProblem,
  bypassMarkerHits,
  bypassRoute,
  forbidBypassOf,
  importBypassRoute,
} from './bypass.mjs';

/** Отчёт bypass-count нужной формы: только поля, которые читает guard. */
const report = ({ hits = [], iterations = [6, 7, 8, 9, 10] } = {}) => ({
  threshold: { iterations, hits, failed: hits.length > 0 },
});

describe('реестр маршрутов обхода', () => {
  it('id уникальны, у каждого есть штатный путь, enforceable - честный флаг', () => {
    const ids = BYPASS_ROUTES.map((route) => route.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const route of BYPASS_ROUTES) {
      assert.ok(route.id && route.title && route.official, route.id);
      assert.equal(typeof route.enforceable, 'boolean', route.id);
    }
    // Флаг --no-verify и прямой SQL кодом не перекрыть: только учёт.
    assert.equal(bypassRoute('no-verify').enforceable, false);
    assert.equal(bypassRoute('store-sql').enforceable, false);
    assert.equal(bypassRoute('reviews-import').enforceable, true);
    assert.equal(bypassRoute('nope'), null);
  });
});

describe('forbidBypassOf: store, снимок и пустой источник', () => {
  it('нет источника или ключа - ручка выключена', () => {
    assert.equal(forbidBypassOf(null), false);
    assert.equal(forbidBypassOf({}), false);
    assert.equal(forbidBypassOf({ get: () => undefined }), false);
  });

  it('снимок и репозиторий settings читаются одинаково', () => {
    assert.equal(forbidBypassOf({ [FORBID_BYPASS_SETTING]: true }), true);
    assert.equal(forbidBypassOf({ get: (key) => (key === FORBID_BYPASS_SETTING ? true : undefined) }), true);
    assert.equal(forbidBypassOf({ [FORBID_BYPASS_SETTING]: false }), false);
  });
});

describe('отказ в обходе', () => {
  it('при выключенной ручке ничего не бросает', () => {
    assert.doesNotThrow(() => assertBypassAllowed({ source: {}, route: 'reviews-import' }));
  });

  it('при включённой - код BYPASS_FORBIDDEN и штатный путь в сообщении', () => {
    assert.throws(
      () => assertBypassAllowed({ source: { [FORBID_BYPASS_SETTING]: true }, route: 'reviews-import', detail: 'импорт файла' }),
      (error) => {
        assert.ok(error instanceof BypassForbiddenError);
        assert.equal(error.code, BYPASS_ERROR_CODE);
        assert.equal(error.route, 'reviews-import');
        assert.match(error.message, /gates\.forbidBypass=true/);
        assert.match(error.message, /Штатный путь: .*review_verdict/);
        assert.match(error.message, /импорт файла/);
        return true;
      },
    );
  });

  it('неизвестный маршрут не ломает отказ: общее сообщение и код', () => {
    assert.throws(
      () => assertBypassAllowed({ source: { [FORBID_BYPASS_SETTING]: true }, route: 'unknown-route' }),
      (error) => error.code === BYPASS_ERROR_CODE && /штатный инструмент/.test(error.message),
    );
  });
});

describe('учёт обходов для guard', () => {
  it('чистый отчёт - проблемы нет', () => {
    assert.deepEqual(bypassMarkerHits(report()), []);
    assert.equal(bypassGuardProblem(report()), null);
    assert.equal(bypassGuardProblem(null), null);
  });

  it('попадание в пороговое окно - проблема с маркером, итерацией и командой', () => {
    const hits = [{ marker: 'no-verify', iteration: 10 }, { marker: 'owner-ok', iteration: 9 }];
    assert.deepEqual(bypassMarkerHits(report({ hits })), hits);
    const problem = bypassGuardProblem(report({ hits }));
    assert.match(problem.text, /gates\.forbidBypass=true/);
    assert.match(problem.text, /6–10/);
    assert.match(problem.text, /no-verify@10/);
    assert.match(problem.text, /owner-ok@9/);
    assert.match(problem.fix, /bypass-count\.mjs/);
  });
});

describe('маршрут импорта CLI', () => {
  it('импорт хвоста - обход, остальные подкоманды и команды - нет', () => {
    assert.equal(importBypassRoute('reviews', 'import'), 'reviews-import');
    assert.equal(importBypassRoute('journals', 'import'), 'journals-import');
    assert.equal(importBypassRoute('theories', 'import'), 'theories-import');
    assert.equal(importBypassRoute('ci-status', 'import'), 'ci-status-import');
    assert.equal(importBypassRoute('reviews', 'render'), null);
    assert.equal(importBypassRoute('hook', 'import'), null);
    assert.equal(importBypassRoute('unknown', 'import'), null);
  });
});
