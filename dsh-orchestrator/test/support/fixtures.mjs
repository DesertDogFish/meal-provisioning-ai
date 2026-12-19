/**
 * Общие фикстуры тестов scripts/: копия скриптов во временный каталог.
 *
 * Почему не фиксированный список файлов: тесты копировали по 2-10 скриптов, и после
 * выноса кода в scripts/lib/*.mjs фикстура отставала от импорт-графа (ERR_MODULE_NOT_FOUND
 * в guard.test, iteration-close.test, flow.test, а затем в hypotheses/agent-timer/...).
 *
 * k4694: импорт-граф идёт ТРАНЗИТИВНО - запрошенный guard.mjs тянет tmp-clean.mjs, а тот
 * свои зависимости. Ручной список в каждом тесте отставал от кода: 30 падений test:scripts
 * на ERR_MODULE_NOT_FOUND.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Тест живёт в пакете: корень репозитория - на 3 уровня выше test/support.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCRIPTS = path.join(ROOT, 'scripts');

/** Расширения, в которых имеет смысл искать импорты (бинарь/данные не парсим). */
const SOURCE_EXT = new Set(['.mjs', '.js', '.cjs', '.mts', '.cts', '.ts', '.tsx', '.jsx']);

/** Относительные спецификаторы: import/export from, import '…', import('…'), require('…'). */
function importSpecifiers(source) {
  const specs = [];
  const re = /\b(?:from\s*|import\s*\(?\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(source))) specs.push(m[1]);
  return specs;
}

/** Файл, на который указывает относительный спецификатор (с учётом расширения и index), или null. */
function resolveImport(fromDir, spec) {
  const base = path.resolve(fromDir, spec);
  const candidates = [base, base + '.mjs', base + '.js', base + '.json', path.join(base, 'index.mjs'), path.join(base, 'index.js')];
  return candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) ?? null;
}

/**
 * Копирует запрошенные скрипты + их транзитивные относительные импорты + ВСЕ подкаталоги
 * scripts/ (lib, parity, ...) в <dir>/scripts.
 * Подкаталоги - целиком: часть данных читается по пути (rules/*.md, data/*), а не через import.
 */
export function copyScriptsFixture(dir, files = []) {
  const target = path.join(dir, 'scripts');
  fs.mkdirSync(target, { recursive: true });
  const copied = new Set();

  const copyWithImports = (abs) => {
    const file = path.resolve(abs);
    if (copied.has(file)) return;
    copied.add(file);
    const rel = path.relative(SCRIPTS, file);
    if (rel.startsWith('..') || path.isAbsolute(rel)) return;
    const dst = path.join(target, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(file, dst);
    if (!SOURCE_EXT.has(path.extname(file))) return;
    for (const spec of importSpecifiers(fs.readFileSync(file, 'utf8'))) {
      if (!spec.startsWith('.')) continue;
      const resolved = resolveImport(path.dirname(file), spec);
      if (resolved) copyWithImports(resolved);
    }
  };

  for (const f of files) {
    const abs = path.join(SCRIPTS, f);
    if (fs.existsSync(abs)) copyWithImports(abs);
  }
  for (const entry of fs.readdirSync(SCRIPTS, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    fs.cpSync(path.join(SCRIPTS, entry.name), path.join(target, entry.name), { recursive: true });
  }
  // k5672: ядро процесса живёт в пакете dsh-orchestrator/lib, а scripts/lib - тонкие
  // реэкспорты. Копия scripts/ без пакета падает на первом импорте ядра.
  fs.cpSync(path.join(ROOT, 'dsh-orchestrator'), path.join(dir, 'dsh-orchestrator'), { recursive: true });
}
