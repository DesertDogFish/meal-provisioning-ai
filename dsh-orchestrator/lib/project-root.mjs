/**
 * k5877: текущий корень проекта - один владелец для guard и настроек процесса.
 *
 * Guard синхронный, поэтому модульная переменная безопасна: withProjectRoot
 * выполняется до конца без await и в finally возвращает прежний корень.
 * Настройки процесса читают store от этого корня, а не от cwd процесса:
 * инструмент плагина и CLI в одном проекте видят одну БД.
 */
import path from 'node:path';

let current = null;

/** Текущий корень проекта: явно установленный или cwd процесса. */
export function currentProjectRoot(fallback = process.cwd()) {
  return current ?? fallback;
}

/** Выполнить fn с корнем проекта rootDir; прежний корень восстанавливается в finally. */
export function withProjectRoot(rootDir, fn) {
  const previous = current;
  current = path.resolve(rootDir || process.cwd());
  try {
    return fn();
  } finally {
    current = previous;
  }
}
