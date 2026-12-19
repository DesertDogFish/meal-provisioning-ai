// k5879: дорогая часть тяжёлых фикстур - не копирование файлов, а git init/add/commit
// (~600 файлов на тест, 3-4 с на Windows). Поэтому базовый репозиторий фикстуры
// готовится один раз на процесс, а тест получает его копию: mtime сохраняется,
// и git не перехэширует уже закоммиченные файлы заново.
//
// Порядок для теста: copyBaseRepo → дописать свои файлы → commitRepo.
// История остаётся в один коммит: commitRepo делает --amend, а не второй коммит.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { tempDir } from './temp.mjs';

const templates = new Map();

function git(cwd, args) {
  return execFileSync('git', args, { cwd, stdio: 'ignore' });
}

/**
 * Копирует в dir готовый базовый репозиторий (один коммит).
 * populate(tpl) наполняет шаблон при первом вызове с этим key - один раз на процесс.
 * key должен различать разные наборы файлов: при совпадении key шаблон переиспользуется.
 */
export function copyBaseRepo(dir, key, populate) {
  let tpl = templates.get(key);
  if (!tpl) {
    tpl = tempDir('repo-fixture-');
    try {
      populate(tpl);
      git(tpl, ['init', '-q']);
      git(tpl, ['config', 'user.email', 't@t']);
      git(tpl, ['config', 'user.name', 't']);
      git(tpl, ['config', 'commit.gpgsign', 'false']);
      git(tpl, ['add', '-A']);
      git(tpl, ['commit', '-q', '-m', 'base']);
    } catch (e) {
      fs.rmSync(tpl, { recursive: true, force: true });
      throw e;
    }
    templates.set(key, tpl);
    // k5921: шаблон удаляет общий учёт (testlib/temp.mjs) на exit/afterAll — свой exit-слушатель не нужен.
  }
  fs.cpSync(tpl, dir, { recursive: true, preserveTimestamps: true });
}

/** Фиксирует дописанное после copyBaseRepo в тот же единственный коммит. */
export function commitRepo(dir, message = 'base') {
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '--amend', '-m', message]);
}
/** Создаёт базовый репозиторий из уже положенных файлов: один коммит base. */
export function initRepo(dir, message = 'base') {
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.email', 't@t']);
  git(dir, ['config', 'user.name', 't']);
  git(dir, ['config', 'commit.gpgsign', 'false']);
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', message]);
}
