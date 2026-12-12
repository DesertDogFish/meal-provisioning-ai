/**
 * k2040 (совет #10): тест-заглушка = тест не импортирует модуль, который якобы покрывает.
 *
 * Покрытие считает только ИСПОЛНЕННЫЙ код: если тест не импортирует модуль (или импортирует
 * type-only, что стирается при компиляции), строки модуля не попадают в отчёт, а «зелёный
 * тест» создаёт ложное ощущение покрытия. Правило guard: у каждого <Модуль>.*.test.ts(x)
 * должен быть хотя бы один локальный (не type-only) импорт модуля с тем же именем.
 *
 * Здесь только чистые функции; обход файлов и CLI - внизу под проверкой запуска.
 */
import fs from 'node:fs';
import path from 'node:path';

const TEST_RE = /\.(test|spec)\.(ts|tsx|js|mjs|cjs)$/;

/** База модуля из имени теста: AddMealModal.parity.test.tsx -> AddMealModal. */
export function testModuleBase(file) {
  const name = String(file).split(/[\\/]/).pop() || '';
  return name.replace(TEST_RE, '').split('.')[0];
}

/** Импорты исходника: [{ spec, typeOnly }] для import/export-from, require и dynamic import. */
export function importsOf(source) {
  const s = String(source);
  const out = [];
  // import ... from '...' может занимать несколько строк: идём до from, не переходя
  // в следующий import (иначе один многострочный импорт «съел» бы соседние).
  for (const m of s.matchAll(/^\s*import\s+(type\s+)?(?:(?!\bimport\b)[\s\S])*?\bfrom\s+['"]([^'"]+)['"]/gm)) {
    out.push({ spec: m[2], typeOnly: Boolean(m[1]) });
  }
  // import './side-effect'
  for (const m of s.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) out.push({ spec: m[1], typeOnly: false });
  for (const m of s.matchAll(/^\s*export\s+(type\s+)?(?:(?!\bexport\b)[\s\S])*?\bfrom\s+['"]([^'"]+)['"]/gm)) {
    out.push({ spec: m[2], typeOnly: Boolean(m[1]) });
  }
  for (const m of s.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push({ spec: m[1], typeOnly: false });
  for (const m of s.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push({ spec: m[1], typeOnly: false });
  return out;
}

/** Локальный ли импорт: относительный путь, абсолютный или алиас проекта. */
export function isLocalSpec(spec) {
  return /^(\.|\/|src\/|@\/)/.test(String(spec));
}

/** Имя модуля из спецификатора: ../components/AddMealModal.tsx -> AddMealModal. */
export function specBase(spec) {
  return String(spec).split(/[\\/]/).pop().replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/, '');
}

/**
 * Классификация одного теста:
 *  - stub    — ни одного локального (не type-only) импорта: тест ничего из проекта не грузит;
 *  - suspect — локальные импорты есть, но модуля с именем теста среди них нет;
 *  - ok      — модуль по имени импортируется (coverage может его посчитать).
 * allowed (Set путей) понижает stub/suspect до allowed: осознанные исключения с причиной.
 */
export function classifyTest({ file, source, allowed = new Set() } = {}) {
  const base = testModuleBase(file);
  const local = importsOf(source).filter((i) => isLocalSpec(i.spec) && !i.typeOnly);
  const matched = local.filter((i) => specBase(i.spec) === base);
  let kind = local.length === 0 ? 'stub' : matched.length ? 'ok' : 'suspect';
  if (kind !== 'ok' && allowed.has(String(file).replace(/\\/g, '/'))) kind = 'allowed';
  return { file, base, kind, local: local.map((i) => i.spec), matched: matched.map((i) => i.spec) };
}

/** Все не-ok тесты из [{ file, source }]. */
export function findStubTests(files = [], allowed = new Set()) {
  return files.map((f) => classifyTest({ ...f, allowed })).filter((r) => r.kind !== 'ok');
}

/** Строки allowlist-файла: путь до # (комментарий) и пустые строки игнорируются. */
export function parseAllowlist(text) {
  return new Set(String(text).split(/\r?\n/).map((l) => l.split('#')[0].trim()).filter(Boolean));
}

/** Все тестовые файлы под src (пути от корня проекта, через /). */
export function collectTestFiles(root = 'src') {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (TEST_RE.test(e.name)) out.push(full.replace(/\\/g, '/'));
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out.sort();
}

/** Отчёт для guard.mjs и CLI: { stubs, suspects, allowed } (только имена файлов). */
export function stubReport({ root = 'src', allowText = '' } = {}) {
  const allowed = parseAllowlist(allowText);
  const files = collectTestFiles(root);
  const rows = findStubTests(files.map((file) => ({ file, source: fs.readFileSync(file, 'utf8') })), allowed);
  return {
    checked: files.length,
    stubs: rows.filter((r) => r.kind === 'stub'),
    suspects: rows.filter((r) => r.kind === 'suspect'),
    allowed: rows.filter((r) => r.kind === 'allowed'),
  };
}

if (process.argv[1] && /guard-test-stub\.mjs$/.test(process.argv[1].replace(/\\/g, '/'))) {
  const allowPath = 'scripts/guard-test-stub-legacy.txt';
  const rep = stubReport({ allowText: fs.existsSync(allowPath) ? fs.readFileSync(allowPath, 'utf8') : '' });
  for (const r of rep.stubs) console.error('СТУБ  ' + r.file + ' (база ' + r.base + ', локальных импортов ' + r.local.length + ')');
  for (const r of rep.suspects) console.log('подозрение ' + r.file + ' (база ' + r.base + ', импорты: ' + r.local.slice(0, 4).join(', ') + ')');
  console.log('проверено: ' + rep.checked + ' · стубов: ' + rep.stubs.length + ' · подозрений: ' + rep.suspects.length + ' · в allowlist: ' + rep.allowed.length);
  process.exit(rep.stubs.length ? 1 : 0);
}
