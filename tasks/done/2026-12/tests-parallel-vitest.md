# Задача: k3287 - frontend vitest

Status: DONE
Closed: 2026-12-16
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

### 16.12.2026: повторный замер на 16 vCPU и проверка H79 (coder-9)

Вердикт по факту: `ed6d9721` (влит `04149b1b`) уже в HEAD, `vitest.config.ts:9,14-16`:
`pool: 'vmThreads'`, `isolate: true`, `maxWorkers: isCI ? 8 : undefined`. В этом заходе продуктовый
код не менялся: `vitest.config.ts` и `src/**` не тронуты, добавлена только эта заметка.

Замер (16 vCPU, Node v24.20.0, Vitest 5.1.2, 313 файлов / 2470 тестов; все прогоны rc=0,
313/313 файлов и 2470/2470 тестов passed):

| конфиг | wall, с | duration / environment |
|---|---:|---:|
| forks, default | 23.61 | 22.84 с / 48% |
| forks, `--maxWorkers=8` | 26.96 | 26.14 с / 47% |
| forks, `--maxWorkers=15` | 22.66 | 21.95 с / 51% |
| vmThreads, default | 7.26 / 6.83 | 6.14 / 5.74 с / 8-9% |
| vmThreads, `--maxWorkers=4` | 13.88 | 12.77 с / 3% |
| vmThreads, `--maxWorkers=8` | 8.67 / 8.57 | 7.68 / 7.50 с / 5% |
| vmThreads, `--maxWorkers=15` | 6.98 / 6.71 | 5.83 / 5.65 с / 9% |
| `CI=true npm test` (8 воркеров) | — | 7.50 с / 5% |

Проверка H79:
- для старого forks формулировка верна: environment 47-51% (~52%), 8 воркеров 26.14 с против
  15 воркеров 21.95 с (8 медленнее на ~19%);
- для текущего vmThreads не подтверждается: environment 5-9% вместо ~52%, 8 воркеров 7.50/7.68 с
  против 15 воркеров 5.65/5.83 с и default 5.74/6.14 с - 8 медленнее на 28-33% (не в пределах ±10%);
  масштабирование 4 -> 8 -> 15 монотонное (12.77 -> 7.68/7.50 -> 5.83/5.65 с), узкое место
  сместилось с environment на tests/import/setup (в vmThreads-8: tests 55-56%, import 17%, setup 12-13%).

Вывод: `maxWorkers: isCI ? 8 : undefined` оставляем как есть - локально авто по ядрам, 8 только в CI.
CI-раннер (4 vCPU) локально не проверялся. `typecheck:all`/`eslint` не применимы: продуктовый код и
`.ts`-файлы не менялись.

