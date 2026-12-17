/* Точечный доступ к JSON-дереву по пути 'board.mode': общий для настроек панели
   и фейкового транспорта. Копия дерева - через structuredClone (не мутируем вход). */

import type { JsonObject, JsonValue } from './types';

export function getAtPath(root: JsonValue, path: string): JsonValue | undefined {
  let node: JsonValue = root;
  for (const segment of path.split('.').filter(Boolean)) {
    if (typeof node !== 'object' || node === null || Array.isArray(node)) return undefined;
    node = node[segment];
    if (node === undefined) return undefined;
  }
  return node;
}

export function setAtPath<T>(root: T, path: string, value: JsonValue): T {
  const segments = path.split('.').filter(Boolean);
  if (!segments.length) return root;
  const copy: unknown = JSON.parse(JSON.stringify(root));
  let node = copy as Record<string, unknown>;
  for (const segment of segments.slice(0, -1)) {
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
