#!/usr/bin/env node
/**
 * typecheck:no-any — защитный гейт мок-слоя (src/api/**).
 *
 * Что делает: рекурсивно читает все *.ts/*.tsx в `src/api` и падает (exit 1),
 * если находит ЯВНЫЙ `any` — `: any` или `as any` — в файле, которого нет в
 * allowlist ниже. Ничего не устанавливает: только fs/path из stdlib.
 *
 * Почему allowlist, а не «жёсткий ноль по всему src/api»: типизация мок-слоя
 * идёт карточками (см. tasks/frontend-mock-typing.md), к моменту включения гейта
 * часть модулей ещё на `any`. Allowlist фиксирует ЭТОТ известный долг с
 * причиной по каждому файлу: новый `any` в любом не перечисленном файле (и любой
 * новый файл) сразу валит сборку. Запись из allowlist удаляется вместе с
 * последним `any` в файле — скрипт подсказывает такие «лишние» записи.
 *
 * Что НЕ ловит (сознательно): `unknown`, generic-параметры, `any` внутри строк и
 * комментариев не отделяется от кода — гейт смотрит только на две формы записи
 * `: any` / `as any`, поэтому легитимные `unknown`/generics его не валят.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SCAN_DIR = 'src/api';

/** Явный `any` в типе (`: any`, `: any[]`) или в приведении (`as any`). */
const ANY_RE = /(?::\s*any\b|\bas\s+any\b)/;

/**
 * Тестовые файлы — фикстуры и ассерты контракт-тестов. Они типизируются
 * отдельными карточками вместе с DTO, которые проверяют; гейт закрывает
 * продовый код мок-слоя, а не тестовые данные.
 */
const TEST_FILE_SUFFIX = '.test.ts';

/**
 * Известный долг: файл → почему `any` там пока терпится.
 * Ключ — путь от корня репозитория, слэши прямые.
 */
const ALLOWLIST = new Map([
  // --- мок-обработчики: остаток типизации по tasks/frontend-mock-typing.md ---
  // Типизированы 03.12.2026 (мок-слой целиком): mockCatalog, mockComposition,
  // mockTrips*, mockTripProgress, mockServer — этих записей больше нет.
  ['src/api/mockSync.ts', 'синк-роуты интеграций на any до карточки типизации mockSync'],
  ['src/api/mockStaging.ts', 'стагинг импорта каталога на any до карточки типизации mockStaging'],
  ['src/api/mockPrices.ts', 'ценовые роуты на any до карточки типизации mockPrices'],
  ['src/api/mockEmis.ts', 'роуты ЕМИСС на any до карточки типизации mockEmis'],
  ['src/api/mockAuth.ts', 'авторизация в моке на any до карточки типизации mockAuth'],
  ['src/api/mockState.ts', 'in-memory состояние мока: типы строк задаются вместе с обработчиками'],
  // --- клиентский API-слой: вне области карточки мок-слоя ---
  ['src/api/client.ts', 'ApiClient вне области карточки; типизируется отдельной карточкой'],
  ['src/api/products.ts', 'клиент продуктов вне области карточки мок-слоя'],
  ['src/api/trips.ts', 'клиент походов вне области карточки мок-слоя'],
  ['src/api/tripDetail.ts', 'клиент деталей похода вне области карточки мок-слоя'],
  ['src/api/recipeEditor.ts', 'клиент редактора рецептов вне области карточки мок-слоя'],
  ['src/api/meals.ts', 'клиент приёмов пищи вне области карточки мок-слоя'],
  ['src/api/syncLogs.ts', 'клиент журнала синка вне области карточки мок-слоя'],
  ['src/api/integrations.ts', 'клиент интеграций вне области карточки мок-слоя'],
  ['src/api/freeProduct.ts', 'клиент свободного продукта вне области карточки мок-слоя'],
  ['src/api/catalog.ts', 'клиент каталога вне области карточки мок-слоя'],
  ['src/api/catalogImport.ts', 'клиент импорта каталога вне области карточки мок-слоя'],
  ['src/api/mode.ts', 'MODE-сьют вне области карточки мок-слоя'],
  ['src/api/modeResolver.ts', 'резолвер режима вне области карточки мок-слоя'],
]);

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && /\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function toRelPath(file) {
  return relative(process.cwd(), file).split('\\').join('/');
}

/**
 * Строчный `any` только в КОДЕ: комментарии (`//`, `/* … *\/`, `/** … *\/`)
 * пропускаются целиком, поэтому примеры «было `throw {...} as any`» в
 * документации не считаются долгом. Блочные комментарии отслеживаются между
 * строками (состояние inBlock), чтобы не считать хвост многострочного JSDoc.
 */
function findAny(file) {
  const hits = [];
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  let inBlock = false;
  lines.forEach((rawLine, idx) => {
    let line = rawLine;
    if (inBlock) {
      const end = line.indexOf('*/');
      if (end === -1) return;
      line = line.slice(end + 2);
      inBlock = false;
    }
    const blockStart = line.indexOf('/*');
    const lineComment = line.indexOf('//');
    if (blockStart !== -1 && (lineComment === -1 || blockStart < lineComment)) {
      const blockEnd = line.indexOf('*/', blockStart + 2);
      if (blockEnd === -1) {
        inBlock = true;
        line = line.slice(0, blockStart);
      } else {
        line = line.slice(0, blockStart) + line.slice(blockEnd + 2);
      }
    } else if (lineComment !== -1) {
      line = line.slice(0, lineComment);
    }
    if (ANY_RE.test(line)) hits.push({ line: idx + 1, text: rawLine.trim() });
  });
  return hits;
}

const files = walk(SCAN_DIR).sort();
const violations = [];
const staleAllowlist = [];
let allowlistedFiles = 0;
let testFiles = 0;

for (const file of files) {
  const rel = toRelPath(file);
  const hits = findAny(file);

  if (rel.endsWith(TEST_FILE_SUFFIX)) {
    testFiles += 1;
    continue;
  }
  if (ALLOWLIST.has(rel)) {
    allowlistedFiles += 1;
    if (hits.length === 0) staleAllowlist.push(rel);
    continue;
  }
  if (hits.length > 0) violations.push({ rel, hits });
}

for (const rel of ALLOWLIST.keys()) {
  if (!files.some((f) => toRelPath(f) === rel)) violations.push({ rel, hits: null });
}

if (violations.length > 0) {
  console.error('::error::typecheck:no-any — явный `any` в мок-слое вне allowlist:');
  for (const v of violations) {
    if (v.hits === null) {
      console.error(`  ${v.rel} — запись allowlist ссылается на несуществующий файл (удалить или поправить путь)`);
      continue;
    }
    for (const hit of v.hits) {
      console.error(`  ${v.rel}:${hit.line}: ${hit.text}`);
    }
  }
  console.error('');
  console.error('Запрещены `: any` / `as any` в src/api/**. Если тип действительно неизвестен —');
  console.error('использовать `unknown` и сузить его на месте. Расширять allowlist в');
  console.error('scripts/check-no-any.mjs можно только с причиной в комментарии.');
  process.exit(1);
}

if (staleAllowlist.length > 0) {
  console.warn('::warning::typecheck:no-any — в allowlist файлы без `any`, запись можно удалить:');
  for (const rel of staleAllowlist) console.warn(`  ${rel}`);
}

console.log(
  `OK: явного any в мок-слое нет (проверено ${files.length} файлов: ` +
    `${allowlistedFiles} в allowlist, ${testFiles} тестовых, остальные чистые).`,
);
