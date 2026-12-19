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

function matchers(actual, negate = false) {
  const expectTrue = (condition, message) => {
    if (negate ? condition : !condition) fail((negate ? 'НЕ ожидалось: ' : '') + message);
  };
  return {
    toBe: (expected) => expectTrue(Object.is(actual, expected), `${String(actual)} === ${String(expected)}`),
    toEqual: (expected) => {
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
    toMatchObject: (expected) => {
      const subset = (value, wanted) => {
        if (wanted === null || typeof wanted !== 'object') return Object.is(value, wanted);
        if (Array.isArray(wanted)) return Array.isArray(value) && value.length === wanted.length && wanted.every((item, i) => subset(value[i], item));
        if (value === null || typeof value !== 'object') return false;
        return Object.keys(wanted).every((key) => subset(value[key], wanted[key]));
      };
      expectTrue(subset(actual, expected), 'подмножество ' + JSON.stringify(expected));
    },
    toBeGreaterThan: (expected) => expectTrue(actual > expected, `${actual} > ${expected}`),
    toBeTruthy: () => expectTrue(Boolean(actual), `${String(actual)} истинно`),
  };
}

/** vitest-совместимый expect(actual).toBe(...) / .not.toMatch(...). */
export function expect(actual) {
  return { ...matchers(actual), not: matchers(actual, true) };
}
