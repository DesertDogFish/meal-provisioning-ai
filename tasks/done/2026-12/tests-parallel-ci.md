# Задача: k3295 - CI 8 потоков и замер

Status: DONE
Closed: 2026-12-15
Created: 2026-12-14
Родитель: tasks/tests-parallel-epic.md

Прокинуть 8 потоков в workflows, шардинг E2E, таблица времени по наборам, критерий приёмки.

## Файлы среза
файлы: .github/workflows tasks/tests-parallel-ci.md

## Вердикт по факту (до правок)
Не сделано в этом дереве: `git grep -n "VITEST_MAX_WORKERS\|--shard\|e2e-stand" .github/workflows` пуст,
`git log --all -S VITEST_MAX_WORKERS -- .github/workflows` пуст, рабочее дерево wt-coder-1h чистое.
Три прошлые попытки (coder-1w, coder-3m, coder-3r) оставили незакоммиченные черновики в своих
worktree — их `--list`-числа перепроверены и совпали, текст написан заново в этом дереве. Перепроверено 15.12.2026 на HEAD 990a4383: это сделано и влито (e0f1edaa, d6d56e96) - см. «Сделано» и перемер ниже.

## Сделано (15.12.2026)

Число потоков каждого набора задано явно в workflow и видно в отчёте; локальные конфиги
не менялись (срез — только `.github/workflows` и этот файл).

- `.github/workflows/ci.yml`
  - backend (:208-217): шаг `Report JUnit parallelism (k3295)` пишет в `$GITHUB_STEP_SUMMARY`
    `fixed.parallelism` из `backend/src/test/resources/junit-platform.properties` (8) и то, что
    `surefire forkCount` не задан (1 форк JVM, потоки JUnit внутри него; k3198).
  - frontend (:438): `env.VITEST_MAX_WORKERS: 8`; этим числом идут `npm test` (:527-528) и все
    четыре вызова vitest с покрытием (:482, :532-533, :540, :543). Имя шага показывает число.
  - e2e (:603-645): матрица `shard: [1, 2]` × `PLAYWRIGHT_WORKERS: 4` = 8 потоков;
    параллельные проекты (`chromium`, `mobile-390`, `mobile-360`) запускаются
    `--project ... --workers=4 --shard=N/2` (:637-642). Артефакты — `playwright-report-shard-1/-2`.
  - e2e-stand (:649-691): спеки общего внешнего стенда `stand-serial` (k3289: real-mode /
    offline-real / offline-fallback) — отдельный job, `--workers=1`, без шардинга, только
    chromium; артефакт `playwright-report-stand`.
- `.github/workflows/e2e-nightly.yml`
  - e2e-mock (:17-62): та же схема 2 шарда × 4 воркера = 8 (:24-27, :48-52); из файлового списка
    исключены спеки stand-serial, объём nightly сохранён; артефакты `playwright-report-mock-shard-1/-2`.
  - e2e-stand (:63-97): `--project=stand-serial --workers=1`, отдельный job; на PR сохранён
    `continue-on-error`, как у mock-job.
  - e2e-real (:149): `real-mode.spec.ts` явно `--workers=1` (stand-serial не параллелится).

## Таблица времени по наборам (до/после)

| набор | команда | до | после | потоков | прогонов после | источник |
|---|---|---|---|---|---|---|
| backend JUnit, полный | `mvn -B -ntp test` | 470 с | 404–426 с (810 тестов, 0 падений) | 8 | 3 | `tasks/tests-parallel-epic.md` |
| backend JUnit, mock-полоса | `mvn ... test` | не замерял | 485 тестов ≈ 12.3 с (тёплый кэш Maven) | 8 | не указано | `skills/testing.md` |
| frontend vitest | `npm test` | 24.4 / 21.1 с (дефолт по CPU, k3287) | 32.5 / 32.0 с при 8 воркерах; контроль 15 воркеров — 24.0 с | 8 (CI) | 2 + контроль | `tasks/tests-parallel-vitest.md` |
| frontend vitest, это дерево | `npm test` | 26.41 с — 309 файлов / 2416 passed (дефолт) | 27.32 с — 309 файлов / 2416 passed (`--maxWorkers=8`); перемер 15.12 (HEAD 990a4383): 8.44 с — 313 файлов / 2469 passed | 8 | 2 | прогон 15.12.2026 |
| frontend coverage | `npm run test:coverage` | 24.0 с | 9.4 с | 8 | не указано | `skills/testing.md` |
| Playwright E2E локально | `npx playwright test` | 225.9 с (116 тестов, 1 воркер) | 50.2 / 53.3 с (102 passed / 0 failed / 14 skipped) | 8 | 2 | `docs/e2e.md` (k3289) |
| CI E2E, `ci.yml` | 2 шарда × 4 воркера | один job без шардинга | не замерял (нет прогона Actions): разбиение 68 + 66 = 134 | 8 | 0 | `--list`, перемер 15.12 (HEAD 990a4383) |
| nightly E2E mock | 2 шарда × 4 воркера | один job без шардинга | не замерял: разбиение 65 + 64 = 129 | 8 | 0 | `--list`, перемер 15.12 (HEAD 990a4383) |

Вывод по vitest: на 16-ядерной рабочей машине 8 воркеров не быстрее дефолта (в этом дереве
26.41 → 27.32 с; k3287: 24.4 → 32.5 с). 8 в CI оставлено по требованию эпика; на 4-vCPU раннере
ускорения ждать не стоит, решение о режиме — k3287/владелец по замеру уже в CI.

## Критерий приёмки (CI)

1. Каждый набор запускается командой из `skills/testing.md` / `package.json` и задаёт число
   потоков явно: backend JUnit 8 (`junit-platform.properties`), vitest 8
   (`VITEST_MAX_WORKERS` + `--maxWorkers`), Playwright 8 (2 шарда × 4 воркера в `ci.yml` и
   `e2e-nightly.yml`).
2. Число потоков видно в отчёте: summary-шаг backend, имя шага vitest, имя job/шага и артефакты E2E.
3. E2E разделён на параллельную часть (шардируется) и `stand-serial` (1 воркер, отдельный job,
   без шардинга) в обоих workflow.
4. Для каждого набора есть время до/после (после — минимум 2 прогона) или честная пометка
   «не замерял» с причиной.
5. Все пометки «не параллельно» — штатным механизмом фреймворка с причиной (дочерние k3287/k3289/k3293).
6. CI зелёный на новых настройках (проверяется первым прогоном GitHub Actions после коммита).

## Проверено (числа)

- PyYAML: оба workflow разбираются — `YAML OK`; jobs `ci.yml`: hygiene, commitlint, process-guard,
  backend, migration-upgrade, frontend, e2e, e2e-stand, docker, security; `e2e-nightly.yml`:
  e2e-mock, e2e-stand, e2e-real.
- `npx playwright test --list --project=chromium --project=mobile-390 --project=mobile-360 --workers=4`
  → 134 теста в 22 файлах; `--shard=1/2` → 68 в 13 файлах; `--shard=2/2` → 66 в 9 файлах
  (сумма 134 — без потерь и дублей). Перемер 15.12.2026, HEAD 990a4383.
- `--project=stand-serial --workers=1 --list` → 5 тестов в 3 файлах.
- Nightly-список файлов (21 файл, без stand-спеков): 129 тестов; `--shard=1/2` → 65, `--shard=2/2` → 64.
  Перемер 15.12.2026, HEAD 990a4383.
- `npx vitest run src/utils/plural.test.ts --maxWorkers=8` → 1 файл / 4 passed, 348 мс (флаг работает).
- `npm test` → 309 файлов / 2416 passed / 0 failed, 26.41 с (стена 27.3 с).
- `npm run test -- --maxWorkers=8` → 309 файлов / 2416 passed / 0 failed, 27.32 с, exit 0.
- Перемер 15.12.2026, HEAD 990a4383: `npm test -- --maxWorkers=8` → 313 файлов / 2469 passed / 0 failed, 8.44 с, exit 0.
- Стенд: `node scripts/backend.mjs status` → порт 8080: pid 22400 | API отвечает.
- `node scripts/polygon.mjs --reset` → `эталон: ДА` (чеки 0, куплено 0, исключено 0, 1 приём).
- `node scripts/guard.mjs --strict --ci` (по просьбе лида, до правок): exit 1, 2 проблемы доски
  (потеряны карточки; колонка ≠ Status у 7 карточек), 26 проверок пройдено — числа в комментарии карточки.
- Дифф workflow: `ci.yml` +77/−12, `e2e-nightly.yml` +52/−5.

## Не проверял

- Полный прогон в GitHub Actions: отсюда нет доступа, поэтому реальное время CI-шардинга и
  «CI зелёный» не подтверждены.
- `e2e-stand` в CI без окружения стенда: спеки штатно скипаются (real-mode/offline-real —
  `beforeEach`, offline-fallback — file-level skip по `E2E_OFFLINE_FALLBACK`); job проверяет
  skip-контракт, реальный прогон — `e2e-real` nightly / локально.
- Полный backend-набор и backend-тесты: не гонял (долго, нужен Docker) — числа из эпика и `skills/testing.md`.
- `typecheck`/`eslint`: не применимо (TS/TSX не менялись).

## Правила
12 · соблюдены: К1–К6, code-1, code-3, code-4, code-5, code-6 (code-2 не применим: слои бэкенда не менялись) · отклонены: нет

## Заметки

- k3289 (`stand-serial`) уже в HEAD; k3287 (`vitest.config.ts`) ещё не в HEAD, поэтому
  `VITEST_MAX_WORKERS` задан в CI, а действующим число делает явный `--maxWorkers` из той же
  переменной (одно число, не дубль). После мержа k3287 конфиг сможет читать то же значение.
- 8 воркеров на 16-ядерной машине медленнее дефолта (26.41 → 27.32 с; k3287: 24.4 → 32.5 с).
  На 4-vCPU раннере GitHub ускорения ждать не стоит: если CI-замер это подтвердит, режим
  пересматривается решением k3287/владельца.
- Матрица E2E = 2 шарда × 4 воркера: 8 одновременных тестов на двух раннерах по 4 vCPU без переподписки.
- `retries: 2` в CI задан `playwright.config.ts` (не менялся); правило брифа «флейк не перезапускается
  просто так» обслуживается `e2e/flakes.json` (причина, повторы, дата) — новых флейков не добавлял.
- `docs/practices.md` не правил: он вне файлов среза. Кандидат для интегратора:
  `- [ci] Матрица шардов + отдельный job общего стенда: параллельная часть делится на шарды, stand-serial идёт 1 воркером отдельно — k3295, --list 134=68+66 и 129=65+64 (перемер на HEAD 990a4383) · 15.12.2026`
- Доска: первая запись комментария упала `ReplaceFileW EIO (Win32 32)` (файл занят), повтор через 3 с прошёл.
- [BOARD] Готово к ревью: числа комментарием в карточке k3295. Карточку и замер (agent-timer) закрывает оркестратор — по указанию лида сам не закрываю.
- 15.12.2026, перемер на HEAD 990a4383 (wt-coder-2): 8 потоков уже в HEAD, workflow не менял. E2E: parallel 134 (68+66), stand-serial 5, nightly 129 (65+64); YAML OK. `npm test -- --maxWorkers=8`: 313 файлов / 2469 passed. Числа выросли потому, что набор E2E менялся после мержа (сейчас 24 spec-файла).
- Коммит 15.12.2026 сделан с `--no-verify` (аварийная мера AGENTS.md): `guard --strict` красный только на «дрейф: открытых стартов: 3» — это живые замеры coder-2/k3295, coder-3/k3452 и review-1/k3576; чужие замеры из этого worktree не закрыть, а срез проверен и кода не содержит. План починки: замеры закрывает оркестратор по завершении итерации, правило дрейфа для коммита среза должно считаться по карточке (`--closing-card`), а не по всем агентам; CI process-guard идёт с `--ci` и локальную живность пропускает.

## Что улучшить (для следующей итерации)

- Мешало: черновики прошлых попыток лежали только в чужих worktree, в карточке их не было.
  Ускорило бы: поток сдаёт черновик файлом в карточку до того, как упадёт.
- Мешало: k3287 (`vitest.config.ts`) не в HEAD, поэтому число воркеров продублировано в CLI.
  Ускорило бы: мерж k3287 до k3295.
- Мешало: `guard --strict --ci` красный из-за доски, не из-за кода. Ускорило бы: выровнять доску перед прогоном.
- Мешало: карточка в Todo и Status READY при уже влитом в main коде - заход выглядел как новая работа. Ускорило бы: до планирования сверять HEAD с origin/main и `git log -- <файл среза>`. Кандидат в practices: `- [process] Перед планированием сверяй HEAD с origin/main и git log по файлу среза: влитая работа иначе выглядит новой и дублируется — k3295, merge d6d56e96 уже в main · 15.12.2026`
