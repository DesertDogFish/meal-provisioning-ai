// k5050: единый bash-хелпер для scripts-тестов.
// На Windows `bash` из PATH может быть WSL-заглушкой, а не Git-bash: POSIX-команды в тестах
// падают по окружению, а не по коду. Тесты, которым нужен bash, берут путь здесь и
// пропускаются с причиной, когда bash нет.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

/** Причина пропуска - одна на все тесты: в отчёте видно, почему тесты не гонялись. */
export const BASH_SKIP_REASON = 'нет Git-bash в PATH (нужен для git-тестов)';

/**
 * Каталог Git-bash (<Git>/bin с bash.exe) или null: не Windows либо Git не установлен.
 * Своя копия в тестовом хелпере: тесты бандла не читают продуктовые scripts/ (k5981).
 * Источники по очереди: GIT_BASH, git.exe из PATH, стандартные каталоги установки Git.
 */
function findGitBash({ platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  if (platform !== 'win32') return null;
  const p = path.win32;
  const candidates = [];
  if (env.GIT_BASH) candidates.push(env.GIT_BASH);
  const pathKey = Object.keys(env).find((k) => /^path$/i.test(k)) || 'PATH';
  const gitExe = String(env[pathKey] ?? '')
    .split(p.delimiter)
    .filter(Boolean)
    .map((dir) => p.join(dir, 'git.exe'))
    .find((exe) => exists(exe));
  // Git для Windows: <Git>/cmd/git.exe рядом с <Git>/bin/bash.exe.
  if (gitExe) candidates.push(p.join(p.dirname(gitExe), '..', 'bin'));
  for (const base of [
    env.ProgramFiles,
    env['ProgramFiles(x86)'],
    env.LOCALAPPDATA && p.join(env.LOCALAPPDATA, 'Programs'),
    env.USERPROFILE,
  ]) {
    if (base) candidates.push(p.join(base, 'Git', 'bin'));
  }
  for (const dir of candidates) {
    const resolved = p.resolve(dir);
    if (exists(p.join(resolved, 'bash.exe'))) return resolved;
  }
  return null;
}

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
