# Эпик: все тесты в 8 потоков, неподходящие - изолированно

Status: IN_PROGRESS
Created: 2026-12-14
Владелец, 14.12.2026: «сделать все тесты, где это применимо, особенно долгие, чтобы они шли в 8 потоков. та часть, которая не может работать в параллель должна идти без нее, изолированно. лучше штатными средствами фреймворков.»

## Цель
Каждый тестовый набор (backend JUnit, frontend vitest, Playwright E2E, Maven) идёт в 8 потоков там, где это безопасно; тесты с общим состоянием помечены штатными средствами фреймворка и идут изолированно/последовательно. Числа «до/после» записаны.

## Дети
1. Frontend vitest: 8 потоков.
2. Playwright E2E: 8 воркеров + изоляция непараллельных.
3. Backend JUnit: верификация 8 потоков и долгие интеграционные (k3198 - сделано).
4. Изоляция неподходящих тестов штатными средствами.
5. CI и замер до/после.

## Стартовое состояние (14.12.2026)
- backend: junit-platform.properties parallel 8 включён (k3198), 3 полных прогона 810 тестов 0 падений, 404-426 с против 470 с; surefire forkCount не задан.
- frontend vitest: в конфиге нет pool/maxWorkers - работают дефолты (pool `forks`, воркеров по числу CPU); 2416 тестов за ~23 с.
- Playwright: `fullyParallel: false`, `workers: 1` - главный кандидат на ускорение.
- Maven: surefire в трёх местах pom, `-DforkCount=0` используется агентами.

## Приёмка эпика
- Каждый набор запускается командой из `skills/testing.md` и показывает число потоков в отчёте.
- Для каждого набора записано время до и после (минимум 2 прогона после).
- Все пометки «не параллельно» сделаны штатным механизмом фреймворка с причиной в коде/файле задачи.
- CI зелёный на новых настройках.

## Итог приёмки (16.12.2026)

### Статусы детей

| Ребёнок | Карточка | Статус | Доказательство |
|---|---|---|---|
| 1. Frontend vitest | k3287 | **Done** (c4) | tasks/done/2026-12/tests-parallel-vitest.md (Status DONE); `vitest.config.ts` pool `vmThreads`, `isolate: true`, `maxWorkers: isCI ? 8 : undefined`; коммиты ed6d9721/04149b1b/8ca0eb98 |
| 2. Playwright E2E: 8 воркеров + stand-serial | k3289 | **Done** | tasks/done/2026-12/tests-parallel-e2e.md (Status DONE); карточка в архиве Done (board-archive-2026-12); коммит 9aaf0de4 |
| 2а. Playwright: изоляция стенда в конфиге, STAND_SPECS | k4071 | **Done** (c4, review-18 approve) | tasks/done/2026-12/tests-parallel-playwright.md; merge f57a3fbb (коммит 5bafdf50); в самом файле задачи осталось `Status: REVIEW` — расхождение подчистить при закрытии |
| 3. Backend JUnit: 8 потоков, forkCount, кэш контекстов | k3291 | **Done** (c4, review-5 approve) | tasks/done/2026-12/tests-parallel-backend.md (Status DONE); `backend/pom.xml`, `junit-platform.properties`, `spring.properties`; коммит 2ad38a48, merge fbd1e67f; стартовый срез k3198 — Done |
| 4. Изоляция неподходящих штатными средствами | k3293 | **Done** (c4, review-4 approve) | tasks/done/2026-12/tests-parallel-isolation.md (Status DONE); матрица изоляции; коммиты 50c06769, b9378b51 |
| 5. CI: 8 потоков, шардинг E2E, замер до/после | k3295 | **Done** | tasks/done/2026-12/tests-parallel-ci.md (Status DONE); карточка в архиве Done (board-archive-2026-12); коммит e0f1edaa, merge d6d56e96 |
| Срез 2: fast-профиль по @Tag integration | k4107 | **код влит, карточка открыта (Todo c1)** | c1c31676 (fix) + 89bd2a2d (тест) влиты в main merge 0bed251e (review-21 approve); `tasks/tests-parallel-fast-profile.md` остаётся активным (Status READY) — оркестратору закрыть карточку/перенести файл |

### Итоговая таблица по 4 наборам

| Набор | Команда | Потоков | До | После (мин. 2 прогона) | Тесты / падения |
|---|---|---|---|---|---|
| Frontend vitest | `npm test` (локально), в CI `npm test -- --maxWorkers="$VITEST_MAX_WORKERS"` | локально `maxWorkers` auto по ядрам (16 на машине замеров); в CI 8 (`VITEST_MAX_WORKERS=8`); pool `vmThreads`, `isolate: true` | forks/default: 24.93 / 22.68 с (309 файлов / 2416 тестов); 16.12: forks default 22.84 с, forks 8 воркеров 26.14 с; environment 47–51% | vmThreads default: 5.77 / 6.06 / 6.21 с; 16.12: 5.74 / 6.14 с; `CI=true` (8 воркеров): 6.16 / 7.50 с; свежий `npm test` 16.12: 6.54 с (wall 8 с, exit 0); coverage 9.43 с против 23.98 с | 313 файлов / 2470 тестов passed, 0 failed; lines coverage 95.54% (не ниже forks) |
| E2E Playwright | `npm run test:e2e`; стенд — `npm run test:e2e:stand` (`playwright.stand.config.ts`); в CI — `--workers=4 --shard=N/2` × 2 + отдельный `e2e-stand` | основной конфиг: `fullyParallel: true`, `workers: 8`; стенд: `workers: 1`, `fullyParallel: false`; CI: 2 шарда × 4 = 8 + stand 1 | `workers: 1`, `fullyParallel: false`: 116 тестов, 225.9 с (99 passed / 3 failed / 14 skipped — env-долг) | k3289 (8 воркеров): 102 passed / 0 failed / 14 skipped, 50.2 и 53.3 с (4.4×); k4071 (стенд вынесен в конфиг): основной конфиг 115 тестов — 106 passed / 9 skipped / 0 failed, 67.2 и 59.8 с (chromium-only: 74 / 5 / 0, 40.7 и 39.8 с), стенд 34 теста в 8 файлах в 1 воркер; `--list` 16.12: 115 тестов / 18 файлов + 34 / 8 = 149 / 26 | 0 failed в обоих прогонах основного конфига; живой стендовый прогон после k4071 не гонялся (нет .env/занят стенд) — проверены конфиг-тест 7/7 и `--list` 34/8 |
| Backend JUnit | `mvn -B -ntp test` (полный); `mvn -B -o -P mock test`; `mvn -B -o -P fast test` (PR-гейт) | JUnit Jupiter `fixed.parallelism=8`; surefire `forkCount=1`, `reuseForks=true`; 66 конкретных интеграционных классов `@ContainerSuite` = `@Tag("integration") @Isolated @Execution(SAME_THREAD)` идут по одному; Spring TestContext cache `maxSize=16` | полный 819 тестов 7:44, 0 падений (470 с в стартовом состоянии, 404–426 с в k3198 на 810 тестах); fast: 581 тест, 02:38 (wall 160 с), 25 интеграционных классов / 96 тестов | полный 7:40, 819 / 0 failed / 0 errors / 1 skipped (соединения к PostgreSQL peak 101→54); mock 485 / 0 / 0 / 1 за 12.3 с (k3291), 3 прогона k3293; fast 485 / 0 / 0 / 1 за 11.7–12.5 с (wall 13–14 с, 2 прогона), 0 из 66 интеграционных классов, паритет с mock; свежий fast 16.12: 13.522 с (wall 16 с, exit 0) | 0 падений; ArchitectureBoundariesTest 12/12; `scripts/backend-fast-profile.test.mjs` 3/3, RED→GREEN |
| CI (GitHub Actions) | `.github/workflows/ci.yml` (backend summary JUnit 8, `VITEST_MAX_WORKERS=8`, e2e матрица 2×4, `e2e-stand` 1 воркер); `.github/workflows/e2e-nightly.yml` (2×4 + `e2e-stand` + `e2e-real --workers=1`) | backend JUnit 8; vitest 8; e2e 2 шарда × 4 = 8; stand-serial 1 | один job без шардинга, без `VITEST_MAX_WORKERS`, без отдельного стендового job | `--list`: 134 parallel (68+66) + 5 stand (замер k3295); после k4071 — 115 + 34 = 149; nightly 129 (65+64); реальный прогон Actions не замерялся | **CI-вердикт: не проверял** (см. ниже) — нет GH_TOKEN/GITHUB_TOKEN |

### Принятое отклонение vitest (k3287)

8 воркеров заданы только в CI (`VITEST_MAX_WORKERS=8` + `--maxWorkers`), локально
`maxWorkers: isCI ? 8 : undefined` — auto по ядрам. На 16-ядерной машине 8 воркеров медленнее
дефолта: forks 26.14 с против 22.84 с; vmThreads 7.50–7.68 с против 5.74–6.14 с (на 28–33%).
Причина — узкое место сместилось с environment (было 47–51%, стало 5–9%) на tests/import/setup.
CI-раннер (4 vCPU) локально не замерялся; при регрессе снять `maxWorkers` — одна строка.

### CI-вердикт (честно)

- `node scripts/ci-status.mjs`: exit 2 — «нет GH_TOKEN/GITHUB_TOKEN — статус CI не записан
  (локальный гейт остаётся мягким)». Токена в окружении нет, свежий статус GitHub Actions не получен.
- `tmp/ci-status.json` устарел: `sha=95f5b89d` (15.12 21:37), красный, jobs Frontend Tests /
  Security Scans / Process Guard; к HEAD `0bed251e` и новым настройкам отношения не имеет.
- Поэтому критерий «CI зелёный на новых настройках» **не проверял**; нужно оркестратору прогнать
  `node scripts/ci-status.mjs` с GH_TOKEN после пуша HEAD и записать sha/вывод. В CI-workflow
  локально проверены только `--list`-числа и YAML (k3295).

### Проверки приёмки (16.12.2026, HEAD `0bed251e`, worktree `wt-coder-16`)

- `npm test` — 313 файлов / 2470 тестов passed, 0 failed, 6.54 с (wall 8 с), exit 0.
- `npx playwright test --list` — 115 тестов в 18 файлах; `npx playwright test --config=playwright.stand.config.ts --list` — 34 теста в 8 файлах (сумма 149 в 26 файлах).
- `mvn -B -o -P fast test` (Docker 29.10.1, env из `.env`) — 485 тестов, 0 failed / 0 errors / 1 skipped, BUILD SUCCESS, 13.522 с (wall 16 с), exit 0.
- Числа k3287/k3289/k3291/k3293/k3295/k4071/k3285-slice2 взяты из файлов задач/отчётов
  (`tasks/done/2026-12/tests-parallel-*.md`, `tmp/report-k3285.md`, `tmp/report-k3285-tests.md`).
- Не проверял: полный `mvn test` 819 тестов (7:40 — число k3291), полный `npm run test:scripts`
  (долгий, чужие падения `brief.test.mjs`), живой стендовый Playwright-прогон, GitHub Actions (нет токена).

## Файлы среза
файлы: tasks/tests-parallel-epic.md backend/pom.xml backend/README.md tasks/tests-parallel-fast-profile.md scripts/backend-fast-profile.test.mjs
