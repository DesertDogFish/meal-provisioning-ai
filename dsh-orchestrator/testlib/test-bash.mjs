// k5050: единый bash-хелпер для scripts-тестов.
// На Windows `bash` из PATH может быть WSL-заглушкой, а не Git-bash: POSIX-команды в тестах
// падают по окружению, а не по коду. Тесты, которым нужен bash, берут путь здесь и
// пропускаются с причиной, когда bash нет.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { findGitBash } from '../../scripts/git-bash-path.mjs';

/** Причина пропуска - одна на все тесты: в отчёте видно, почему тесты не гонялись. */
export const BASH_SKIP_REASON = 'нет Git-bash в PATH (нужен для git-тестов)';

/**
 * Путь к bash для POSIX-команд тестов или null.
 * Windows: только Git-bash (WSL-заглушка не годится); остальные ОС: исполняемый bash из PATH.
 */
export function bashPath({ platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  if (platform === 'win32') {
    const dir = findGitBash({ platform, env, exists });
    return dir ? path.win32.join(dir, 'bash.exe') : null;
  }
  const dirs = String(env.PATH ?? '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const file = path.join(dir, 'bash');
    if (!exists(file)) continue;
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch {
      // не исполняемый - ищем дальше
    }
  }
  return null;
}

/** Имя сюиты/теста с причиной пропуска: без bash отчёт сам объясняет, почему пропущено. */
export function bashLabel(name, bash = bashPath()) {
  return bash ? name : `${name} [skip: ${BASH_SKIP_REASON}]`;
}

/** describe, который без bash пропускается (с причиной в имени), а с bash идёт как обычно. */
export function describeBash(name, fn) {
  return describe(bashLabel(name), { skip: !bashPath() && BASH_SKIP_REASON }, fn);
}

/** it, который без bash пропускается (с причиной в имени), а с bash идёт как обычно. */
export function itBash(name, fn) {
  return it(bashLabel(name), { skip: !bashPath() && BASH_SKIP_REASON }, fn);
}
