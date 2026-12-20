// Общие фикстуры тестов: рантайм пакета во временном каталоге (k5922, k5981).
//
// k5981: тесты бандла не читают продуктовый репозиторий. Источник фикстуры - сам пакет
// (@local/dsh-orchestrator): lib, bin и package.json копируются в каталог фикстуры, а
// продуктовые обёртки scripts/<имя>.mjs заменяются шимами на модуль пакета. ROOT - корень
// пакета (testlib/..), а не репозитория продукта: изолированный прогон (копия без продукта)
// и прогон в checkout ведут себя одинаково.
//
// k5922: вместо всего dsh-orchestrator и всех подкаталогов scripts копируется только рантайм.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openStore } from '../lib/store/index.mjs';
import { openFixtureSlot } from './fixture-dir.mjs';

// Тест живёт в пакете: корень пакета - на уровень выше testlib.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

/** Все файлы рантайма пакета (lib, bin) без тестов: индекс на процесс. */
let packageIndex = null;
function packageFiles() {
  if (packageIndex) return packageIndex;
  packageIndex = [];
  for (const sub of ['lib', 'bin']) {
    const dir = path.join(ROOT, sub);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || isTestFile(entry.name)) continue;
      packageIndex.push(path.join(entry.parentPath, entry.name));
    }
  }
  return packageIndex;
}

/**
 * Старое имя scripts/<имя>.mjs -> модуль пакета.
 * Явная запись нужна, когда basename неоднозначен или обёртка делала больше импорта;
 * остальные имена находятся по уникальному basename.
 */
const SCRIPT_MODULES = {
  'guard.mjs': { module: 'lib/guard/cli.mjs' },
  'hypotheses.mjs': { module: 'lib/cli/hypotheses.mjs' },
  'worktree.mjs': { module: 'lib/services/worktree.mjs' },
  'worktree-lease.mjs': { module: 'lib/cli/worktree-lease.mjs' },
  'dispatch.mjs': { module: 'lib/services/dispatch.mjs' },
  'ci-status.mjs': { module: 'lib/cli/ci-status.mjs' },
  'practices.mjs': { module: 'lib/cli/practices.mjs' },
  'theories.mjs': { module: 'lib/cli/theories.mjs' },
  'rotate-journal.mjs': { module: 'lib/services/journal-rotation.mjs' },
  // Установщик хуков - инструмент пакета, отдельного CLI у него нет.
  'install-hooks.mjs': { module: 'lib/tools/hooks.mjs', run: 'entry.createHookTools({ root: process.cwd() }).hookInstall();' },
};

/** Запись шима для старого имени scripts/<имя>.mjs ({ module, run? }) или null. */
function moduleFor(name) {
  if (SCRIPT_MODULES[name]) return SCRIPT_MODULES[name];
  const hits = packageFiles().filter((file) => path.basename(file) === name)
    .map((file) => path.relative(ROOT, file).split(path.sep).join('/'));
  return hits.length === 1 ? { module: hits[0] } : null;
}

/** Путь модуля пакета для старого имени или null: продуктовой команды может не быть в бандле. */
export function bundleEntryOrNull(name) {
  const entry = moduleFor(name);
  return entry ? path.join(ROOT, entry.module) : null;
}

/** Абсолютный путь модуля пакета для старого имени (для тестов, зовущих CLI напрямую). */
export function bundleEntry(name) {
  const entry = bundleEntryOrNull(name);
  if (!entry) throw new Error('нет модуля пакета для scripts/' + name);
  return entry;
}

/**
 * Шим вместо продуктовой обёртки: делает модуль пакета точкой входа (process.argv[1]),
 * чтобы сработал его собственный isCliEntry-запуск, или выполняет явный run.
 */
function shim({ module: rel, run }) {
  const lines = ['// Сгенерировано testlib/fixtures.mjs (k5981): замена продуктовой обёртки scripts/.'];
  if (run) {
    lines.push("import * as entry from '../dsh-orchestrator/" + rel + "';", run, '');
  } else {
    lines.push(
      "import { fileURLToPath } from 'node:url';",
      "const target = new URL('../dsh-orchestrator/" + rel + "', import.meta.url);",
      'process.argv[1] = fileURLToPath(target);',
      'await import(target.href);',
      '',
    );
  }
  return lines.join('\n');
}

/**
 * Копирует рантайм пакета (lib, bin, package.json) в каталог фикстуры и кладёт вместо
 * запрошенных scripts/<имя>.mjs шимы на модули пакета. Файлы, которых нет в рантайме
 * (продуктовые данные), пропускаются - рантайм читает их как отсутствующие.
 */
export function copyScriptsFixture(dir, files = []) {
  const target = path.join(dir, 'scripts');
  fs.mkdirSync(target, { recursive: true });

  const pkgTarget = path.join(dir, 'dsh-orchestrator');
  copyTree(path.join(ROOT, 'lib'), path.join(pkgTarget, 'lib'));
  copyTree(path.join(ROOT, 'bin'), path.join(pkgTarget, 'bin'));
  fs.mkdirSync(pkgTarget, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'package.json'), path.join(pkgTarget, 'package.json'));

  for (const f of files) {
    const entry = moduleFor(f);
    const dst = path.join(target, f);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (entry) {
      fs.writeFileSync(dst, shim(entry), 'utf8');
      continue;
    }
    // Продуктовые данные (бюджеты, allowlist) заменяются стабом теста, если он объявлен.
    const stub = path.join(ROOT, 'testlib', 'stubs', f);
    if (fs.existsSync(stub)) fs.copyFileSync(stub, dst);
  }
}

/**
 * Переиспользуемая фикстура scripts-проекта: один каталог на тест-файл/процесс в project tmp.
 * reset(key, build) копирует рантайм пакета (files) и снимает базу в RAM; повторный
 * вызов возвращает каталог к базе diff-reset-ом. build(dir) - дополнительные файлы/каталоги базы.
 */
export function scriptsProjectFixture({ root = ROOT, id = import.meta.url, files = [], build = null } = {}) {
  const slot = openFixtureSlot({ root, id });
  return {
    dir: slot.dir,
    reset(key = 'base', populate = build) {
      return slot.reset(key, (dir) => {
        copyScriptsFixture(dir, files);
        if (populate) populate(dir);
      });
    },
    cleanup: slot.cleanup,
  };
}

/**
 * k5980: раскладка продукта для legacy-фикстур guard. После переноса путей в product.*
 * проект объявляет её настройками store, а не литералами бандла; фикстура делает то же.
 */
export const FIXTURE_PRODUCT_SETTINGS = Object.freeze({
  'product.sourcePrefixes': ['src/', 'backend/', 'e2e/'],
  'product.moneyPaths': ['src/utils/itogModel.ts', 'src/utils/tripDerived.ts', 'scripts/review/itog-money.mjs'],
  'product.rulePaths': ['scripts/lib/cycle-guard.mjs', 'scripts/lib/review-policy.mjs', 'scripts/process-config.json'],
  'product.migrationPath': 'backend/src/main/resources/db/migration/',
});

/**
 * Записать раскладку продукта в store тестового проекта (после migrate-to-store).
 * Store ещё не создан - false: guard работает на пустых дефолтах, и это видно в тесте.
 */
export function seedProductLayout(dir, values = FIXTURE_PRODUCT_SETTINGS) {
  const file = path.join(dir, '.dsh', 'orchestrator.db');
  if (!fs.existsSync(file)) return false;
  let store;
  try { store = openStore({ file }); } catch { return false; }
  try {
    for (const [key, value] of Object.entries(values)) store.settings.set(key, value);
    return true;
  } finally {
    store.close();
  }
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
