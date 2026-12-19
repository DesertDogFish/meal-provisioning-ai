// Общие фикстуры тестов: копия только рантайм-подмножества проекта во временный каталог
// и переиспользование каталога между тестами (k5922).
//
// Почему не фиксированный список файлов: тесты копировали по 2-10 скриптов, и после
// выноса кода в scripts/lib/*.mjs фикстура отставала от импорт-графа (ERR_MODULE_NOT_FOUND
// в guard.test, iteration-close.test, flow.test, а затем в hypotheses/agent-timer/...).
//
// k4694: импорт-граф идёт ТРАНЗИТИВНО - запрошенный guard.mjs тянет tmp-clean.mjs, а тот
// свои зависимости. Ручной список в каждом тесте отставал от кода: 30 падений test:scripts
// на ERR_MODULE_NOT_FOUND.
//
// k5922: вместо всего dsh-orchestrator и всех подкаталогов scripts копируется только рантайм:
// scripts/lib + scripts/rules (без тестов), запрошенные скрипты с транзитивными импортами и
// dsh-orchestrator/lib + bin + package.json (без client.js/client-src/тестов/доков).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openFixtureSlot } from './fixture-dir.mjs';

// Тест живёт в пакете: корень репозитория - на 2 уровня выше testlib.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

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

const isTestFile = (name) => /\.test\.(mjs|js|cjs|mts|cts|ts|tsx|jsx)$/.test(name) || name === 'test-fixtures.mjs';

/** Рекурсивно скопировать каталог, пропуская тесты/служебные файлы. */
function copyTree(srcDir, dstDir, skip = isTestFile) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyTree(src, dst, skip);
    } else if (entry.isFile()) {
      if (skip(entry.name, src)) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
  }
}

/**
 * Копирует запрошенные скрипты + их транзитивные относительные импорты + рантайм-подкаталоги
 * scripts/lib и scripts/rules + рантайм пакета dsh-orchestrator (lib, bin, package.json).
 * root позволяет scripts-тестам использовать process.cwd() вместо пути пакета.
 */
export function copyScriptsFixture(dir, files = [], { root = ROOT } = {}) {
  const scriptsRoot = path.join(root, 'scripts');
  const target = path.join(dir, 'scripts');
  fs.mkdirSync(target, { recursive: true });
  const copied = new Set();

  const copyWithImports = (abs) => {
    const file = path.resolve(abs);
    if (copied.has(file)) return;
    copied.add(file);
    const rel = path.relative(scriptsRoot, file);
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
    const abs = path.join(scriptsRoot, f);
    if (fs.existsSync(abs)) copyWithImports(abs);
  }
  // scripts/lib и scripts/rules - рантайм-подкаталоги; остальные (data/dish-library/review/
  // parity/android/mock-digest/tests/triage) в фикстурах скриптов не читаются по пути.
  copyTree(path.join(scriptsRoot, 'lib'), path.join(target, 'lib'));
  copyTree(path.join(scriptsRoot, 'rules'), path.join(target, 'rules'));

  // k5672: ядро процесса живёт в пакете dsh-orchestrator/lib, а scripts/lib - тонкие
  // реэкспорты. Копия без пакета падает на первом импорте ядра.
  // k5922: только рантайм пакета - lib + bin + package.json, без client.js/client-src/тестов/доков.
  const pkgRoot = path.join(root, 'dsh-orchestrator');
  const pkgTarget = path.join(dir, 'dsh-orchestrator');
  copyTree(path.join(pkgRoot, 'lib'), path.join(pkgTarget, 'lib'));
  copyTree(path.join(pkgRoot, 'bin'), path.join(pkgTarget, 'bin'));
  fs.mkdirSync(pkgTarget, { recursive: true });
  for (const f of ['package.json']) {
    if (fs.existsSync(path.join(pkgRoot, f))) fs.copyFileSync(path.join(pkgRoot, f), path.join(pkgTarget, f));
  }
}

/**
 * Переиспользуемая фикстура scripts-проекта: один каталог на тест-файл/процесс в project tmp.
 * reset(key, build) копирует рантайм-подмножество (files) и снимает базу в RAM; повторный
 * вызов возвращает каталог к базе diff-reset-ом. build(dir) - дополнительные файлы/каталоги базы.
 */
export function scriptsProjectFixture({ root = ROOT, id = import.meta.url, files = [], build = null } = {}) {
  const slot = openFixtureSlot({ root, id });
  return {
    dir: slot.dir,
    reset(key = 'base', populate = build) {
      return slot.reset(key, (dir) => {
        copyScriptsFixture(dir, files, { root });
        if (populate) populate(dir);
      });
    },
    cleanup: slot.cleanup,
  };
}

/** Переиспользуемая фикстура с произвольной сборкой базы (git-репозиторий и т.п.). */
export function projectFixture({ root = ROOT, id = import.meta.url } = {}) {
  const slot = openFixtureSlot({ root, id });
  return {
    dir: slot.dir,
    reset(key, build) {
      return slot.reset(key, build);
    },
    cleanup: slot.cleanup,
  };
}

export { ROOT };
