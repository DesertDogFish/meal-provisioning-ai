/**
 * k5805: минимальный vitest-совместимый expect для перенесённых guard-тестов.
 * Только матчеры, которые реально используются: toBe, toEqual, toMatch, toContain,
 * toContainEqual, toBeGreaterThan, toBeTruthy и их отрицания через .not.
 * Это тестовая поддержка: прод не зависит от неё.
 */
import assert from 'node:assert/strict';

function fail(message) {
  assert.fail(message);
}

/** Асимметричный матчер vitest: объект содержит хотя бы эти поля (лишние не мешают). */
export function objectContaining(subset) {
  return { __asymmetric: 'objectContaining', subset };
}

const isAsymmetric = (value) => Boolean(value && typeof value === 'object' && value.__asymmetric === 'objectContaining');
const hasAsymmetric = (value) => {
  if (isAsymmetric(value)) return true;
  if (Array.isArray(value)) return value.some(hasAsymmetric);
  if (!value || typeof value !== 'object') return false;
  return Object.values(value).some(hasAsymmetric);
};

/** Подмножество с асимметричными матчерами: обычные значения сравниваются строго на своём уровне. */
function subsetOf(value, wanted) {
  if (isAsymmetric(wanted)) return subsetOf(value, wanted.subset);
  if (wanted === null || typeof wanted !== 'object') return Object.is(value, wanted);
  if (Array.isArray(wanted)) return Array.isArray(value) && value.length === wanted.length && wanted.every((item, i) => subsetOf(value[i], item));
  if (value === null || typeof value !== 'object') return false;
  return Object.keys(wanted).every((key) => subsetOf(value[key], wanted[key]));
}

function matchers(actual, negate = false) {
  const expectTrue = (condition, message) => {
    if (negate ? condition : !condition) fail((negate ? 'НЕ ожидалось: ' : '') + message);
  };
  return {
    toBe: (expected) => expectTrue(Object.is(actual, expected), `${String(actual)} === ${String(expected)}`),
    toEqual: (expected) => {
      if (hasAsymmetric(expected)) { expectTrue(subsetOf(actual, expected), 'совпадает с ' + JSON.stringify(expected)); return; }
      try { assert.deepEqual(actual, expected); } catch (error) { if (!negate) throw error; return; }
      if (negate) fail('значения совпали, а не должны были: ' + JSON.stringify(expected));
    },
    toMatch: (pattern) => {
      const ok = typeof pattern === 'string' ? String(actual).includes(pattern) : pattern.test(String(actual));
      expectTrue(ok, `${JSON.stringify(actual)} соответствует ${pattern}`);
    },
    toContain: (item) => expectTrue(actual.includes(item), `${JSON.stringify(actual)} содержит ${String(item)}`),
    toContainEqual: (item) => {
      const found = (actual ?? []).some((entry) => {
        try { assert.deepEqual(entry, item); return true; } catch { return false; }
      });
      expectTrue(found, 'массив содержит ' + JSON.stringify(item));
    },
    toBeNull: () => expectTrue(actual === null, `${String(actual)} === null`),
    toHaveLength: (expected) => expectTrue(actual?.length === expected, `длина ${actual?.length} === ${expected}`),
    toMatchObject: (expected) => expectTrue(subsetOf(actual, expected), 'подмножество ' + JSON.stringify(expected)),
    toBeGreaterThan: (expected) => expectTrue(actual > expected, `${actual} > ${expected}`),
    toBeGreaterThanOrEqual: (expected) => expectTrue(actual >= expected, `${actual} >= ${expected}`),
    toBeLessThan: (expected) => expectTrue(actual < expected, `${actual} < ${expected}`),
    toBeLessThanOrEqual: (expected) => expectTrue(actual <= expected, `${actual} <= ${expected}`),
    toThrow: (pattern) => {
      let thrown = null;
      try { actual(); } catch (error) { thrown = error; }
      const ok = thrown !== null && (pattern === undefined
        || (typeof pattern === 'string' ? String(thrown.message).includes(pattern) : pattern.test(String(thrown.message))));
      expectTrue(ok, 'функция бросила ' + (thrown ? thrown.message : 'ничего'));
    },
    toBeTruthy: () => expectTrue(Boolean(actual), `${String(actual)} истинно`),
  };
}

/** vitest-совместимый expect(actual).toBe(...) / .not.toMatch(...). */
export function expect(actual) {
  return { ...matchers(actual), not: matchers(actual, true) };
}

// Асимметричные матчеры вызываются как expect.objectContaining(...), как в vitest.
expect.objectContaining = objectContaining;
