/**
 * Общие фикстуры тестов scripts/: копия скриптов во временный каталог.
 *
 * Почему не фиксированный список файлов: тесты копировали по 2-10 скриптов, и после
 * выноса кода в scripts/lib/*.mjs фикстура отставала от импорт-графа (ERR_MODULE_NOT_FOUND
 * в guard.test, iteration-close.test, flow.test, а затем в hypotheses/agent-timer/...).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

/**
 * Копирует запрошенные скрипты + ВСЕ подкаталоги scripts/ (lib, parity, ...) в <dir>/scripts.
 * Так импорт-граф не отстаёт: новый модуль в lib подхватывается без правки каждого теста.
 */
export function copyScriptsFixture(dir, files = []) {
  const scripts = path.join(dir, 'scripts');
  fs.mkdirSync(scripts, { recursive: true });
  for (const f of files) {
    const src = path.join(ROOT, 'scripts', f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(scripts, f));
  }
  for (const entry of fs.readdirSync(path.join(ROOT, 'scripts'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    fs.cpSync(path.join(ROOT, 'scripts', entry.name), path.join(scripts, entry.name), { recursive: true });
  }
}
