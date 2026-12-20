// k5977: рантайм бандла не вызывает scripts/*.mjs продукта без явной настройки.
//
// Проверяется не текст подсказок, а команды: литерал scripts/<имя>.mjs рядом с
// exec/spawn/run - это вызов продуктовой обёртки, а не модуля бандла. Настроенные
// продуктовые команды идут через productScript()/productPrePush() (runtime-paths).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const BUNDLE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => fs.readFileSync(path.join(BUNDLE, rel), 'utf8');

/** Файлы рантайма: модули lib и bin без тестов рядом с ними. */
function runtimeFiles(dir = path.join(BUNDLE, 'lib'), acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) runtimeFiles(full, acc);
    else if (entry.name.endsWith('.mjs') && !entry.name.includes('.test.')) acc.push(full);
  }
  return acc;
}

/** Команда продукта литералом: ["scripts/x.mjs"] или "node scripts/x.mjs" внутри exec/spawn/run. */
const FORBIDDEN = [
  ['exec-массив', /(?:execFileSync|execSync|spawnSync|runNode|\bnode)\(\s*(?:process\.execPath\s*,\s*)?\[\s*['"]scripts[\/\\]/],
  ['exec-строка', /(?:execFileSync|execSync)\(\s*[`'"][^`'"]*\bnode scripts[\/\\]/],
  ['run-строка', /\brun\(\s*[`'"]node scripts[\/\\]/],
  ['join-команда', /\bjoin\([^)]*['"]scripts['"][^)]*\.mjs/],
  ['resolve-команда', /path\.resolve\(\s*['"]scripts['"]\s*,\s*['"][^'"]+\.mjs/],
];

/**
 * Чтение продукта литералом: путь scripts/<...> прямо в fs/read-обёртке.
 * Файлы продукта резолвятся через productFile/productRel (runtime-paths), а не хардкодом.
 */
const FORBIDDEN_READS = [
  ['fs-чтение', /(?:readFileSync|existsSync|openSync)\(\s*['"`]scripts[\/\\]/],
  ['json-чтение', /\b(?:readJson|readJsonRel|readText|readIf|readRel)\(\s*['"`]scripts[\/\\]/],
  ['resolve-путь', /path\.resolve\([^)]*['"]scripts['"]/],
];

test('рантайм бандла не читает scripts/* продукта литералом', () => {
  const problems = [];
  for (const file of [...runtimeFiles(), ...runtimeFiles(path.join(BUNDLE, 'bin'))]) {
    const text = fs.readFileSync(file, 'utf8');
    for (const [id, re] of FORBIDDEN_READS) {
      const match = re.exec(text);
      if (match) problems.push(path.relative(BUNDLE, file) + ' [' + id + ']: ' + match[0].replace(/\s+/g, ' '));
    }
  }
  assert.deepEqual(problems, []);
});

test('рантайм бандла не запускает scripts/*.mjs продукта литералом', () => {
  const problems = [];
  for (const file of [...runtimeFiles(), ...runtimeFiles(path.join(BUNDLE, 'bin'))]) {
    const text = fs.readFileSync(file, 'utf8');
    for (const [id, re] of FORBIDDEN) {
      const match = re.exec(text);
      if (match) problems.push(path.relative(BUNDLE, file) + ' [' + id + ']: ' + match[0].replace(/\s+/g, ' '));
    }
  }
  assert.deepEqual(problems, []);
});

test('pre-push: продуктовые проверки - из product.prePush, имён в коде нет', () => {
  const text = read('bin/cli.mjs');
  assert.match(text, /productPrePush\(\)/);
  assert.match(text, /productScript\(name\)/);
  assert.doesNotMatch(text, /check-coverage-include|ci-local/);
});
