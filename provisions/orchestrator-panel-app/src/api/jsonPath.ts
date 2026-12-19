/* Точечный доступ к JSON-дереву по пути 'board.mode': общий для настроек панели
   и фейкового транспорта. Копия дерева - через structuredClone (не мутируем вход). */

import type { JsonObject, JsonValue } from './types';

/** Сегменты, через которые путь достаёт до прототипа: такой путь не читаем и не пишем. */
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

function pathSegments(path: string): string[] | null {
  const segments = path.split('.').filter(Boolean);
  return segments.some((segment) => FORBIDDEN_SEGMENTS.has(segment)) ? null : segments;
}

export function getAtPath(root: JsonValue, path: string): JsonValue | undefined {
  const segments = pathSegments(path);
  if (!segments) return undefined;
  let node: JsonValue = root;
  for (const segment of segments) {
    if (typeof node !== 'object' || node === null || Array.isArray(node)) return undefined;
    if (!Object.hasOwn(node, segment)) return undefined;
    node = Reflect.get(node, segment) as JsonValue;
    if (node === undefined) return undefined;
  }
  return node;
}

export function setAtPath<T>(root: T, path: string, value: JsonValue): T {
  const segments = pathSegments(path);
  if (!segments || !segments.length) return root;
  const copy: unknown = JSON.parse(JSON.stringify(root));
  let node = copy as Record<string, unknown>;
  for (const segment of segments.slice(0, -1)) {
    if (!Object.hasOwn(node, segment)) return root;
    const child = node[segment];
    if (typeof child !== 'object' || child === null) return root;
    node = child as Record<string, unknown>;
  }
  node[segments[segments.length - 1]] = value;
  return copy as T;
}

export function asJsonObject(value: JsonValue): JsonObject | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;
}
