# Задача: k3287 - frontend vitest

Status: IN_PROGRESS
Created: 2026-12-14
Родитель: tasks/tests-parallel-epic.md

Явно задать pool/maxWorkers/isolate в vitest.config.ts и замерить npm test до/после. Факт coder-1u: до 24.4/21.1 с, 8 воркеров 32.5/32.0 с, контроль 15 воркеров 24.0 с - на простое 8 медленнее; isolate: true оставлен. Остаток: решить режим (8 только в CI) и разобрать environment 51% времени.

## Файлы среза
файлы: src vitest.config.ts tasks/tests-parallel-vitest.md

## Заметки

### 15.12.2026: pool/maxWorkers/isolate заданы явно, environment разобран (coder-2d)

Вердикт по факту: в этом дереве (wt-coder-2d, b326e592) конфиг был без `pool`/`maxWorkers`/`isolate` -
не сделано, хотя замеры coder-1u уже были в карточке, а coder-2x оставил незакоммиченную копию в
wt-coder-2x (доска m3420). После среза - сделано, кроме замера на CI-раннере (локально недоступен).

Конфиг (`vitest.config.ts:4-21`):
- `pool: 'vmThreads'` - happy-dom один раз на воркер, изоляция файла остаётся через VM-контекст;
- `isolate: true` - явно; `--no-isolate` нельзя (общий happy-dom валит сотни файлов);
- `maxWorkers: isCI ? 8 : undefined` - локально дефолт по ядрам, 8 только в CI (потолок эпика).

Замеры (16 ядер, 309 файлов / 2416 тестов, `npm test`):

| конфиг | duration |
|---|---|
| было: forks, дефолт | 24.93 / 22.68 с |
| стало: vmThreads, дефолт | 5.77 / 6.06 / 6.21 с |
| vmThreads, CI=true (8 воркеров) | 6.16 с |

Environment: было 49-50% (happy-dom создан 309 раз, 131-141 с суммарно) -> стало 8-9%
(один environment на воркер). Это и был главный остаток: не тюнинг воркеров, а пересоздание environment.

Режим: 8 - только в CI. На 16 ядрах 8 воркеров медленнее дефолта, поэтому локально не ограничиваем;
CI-раннер локально не замерен, при регрессе снять `maxWorkers` - одна строка.

Побочная находка: под vmThreads `new File([ArrayBuffer])` теряет содержимое (cross-realm),
`productImportFile.test.ts` падал "Doesn't look like an .xlsx file". Фикстура переведена на
`new Uint8Array(buffer)` (`src/utils/productImportFile.test.ts:45`).

Покрытие (`test:coverage`, exit 0, perFile-порог): forks 95.54/93.12/83.85/93.87 (lines/statements/
branches/functions, 23.98 с) против vmThreads 95.54/93.14/83.87/93.94 (9.43 с) - lines идентичны,
остальное не ниже.

Проверки: `node scripts/typecheck-scope.mjs` exit 0 (0 ошибок в своих файлах),
`npx eslint vitest.config.ts src/utils/productImportFile.test.ts` exit 0.

Дифф: 2 файла, +12/-1 (`vitest.config.ts` +11, `productImportFile.test.ts` +2/-1).

[BOARD] Карточка k3287 на диске в Todo (c1), хотя dispatch пришёл с "IN_PROGRESS" - расхождение доски и брифа.

