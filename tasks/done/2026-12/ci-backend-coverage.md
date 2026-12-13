# Задача: CI Backend Tests - падает шаг «Backend tests + coverage gate (JaCoCo LINE >= 0.60)»

Status: DONE
Created: 2026-12-14
Closed: 2026-12-14
Источник: CI #391 на de6bf59b (job Backend Tests) - failure.

## Что сделать
- [x] 1. Достать хвост лога CI: какой класс/тест упал или это гейт покрытия (LINE < 0.60).
  Лог недоступен без авторизации; по публичному API — падение в фазе test, не гейт (см. Результаты).
- [x] 2. Воспроизвести локально per-class (`cmd.exe /c "mvn -B -o test -DforkCount=0 -Dtest=<Класс>"` из backend/, с `.env`).
- [x] 3. Если это гейт: найти непокрытые классы (JaCoCo отчёт) и либо тесты, либо baseline по k2438.
  Гейт не виноват: LINE 82.46% > 0.60, baseline не нужен.
- [x] 4. Если падает тест: RED → GREEN по`skills/fix-bug.md`.
- [x] 5. Числа: `Tests run: N, Failures: 0` и LINE-покрытие.

## Приёмка
- Job Backend Tests зелёный, покрытие ≥ порога или явный baseline.

## Заметки
- Карточка: k2579
- Связано: k2438 (baseline), CI #391.
- 2026-12-14 coder-37, worktree wt-coder-37: начал разбор. План: воспроизвести полным
  `mvn -B -o test` (а затем `-P coverage-gate verify`), отделить красный тест от гейта
  покрытия, посмотреть JaCoCo-отчёт по пакетам. Локально Maven 4.0.0-rc-6 (в CI — Maven
  из setup-java), это надо держать в уме при расхождении.

## Результаты

### Воспроизведение (2026-12-14, coder-37, worktree wt-coder-37)
- Хвост лога CI достать не удалось: GitHub отдаёт логи и артефакты только с авторизацией
  (`403 Must have admin rights`, `401 Requires authentication`); gh CLI и токена в окружении нет.
  Из публичного API видно: job Backend Tests красный во ВСЕХ завершённых прогонах (390-396),
  падает шаг «Backend tests + coverage gate»; артефакт `backend-surefire` загружен, а
  `backend-jacoco` НЕТ → сборка падает на фазе test (surefire), а не на гейте покрытия.
- Полный прогон локально (до правок): Tests run 772, Failures 0, Errors 1, Skipped 1;
  JaCoCo LINE 82.46% (6340/7689) → гейт 0.60 не является причиной.
- `TripServiceBatchIntegrationTest` был единственным @SpringBootTest без @ContainerSuite и
  ходил в application.yml на dev-БД `localhost:5432/provision`. В CI такой БД нет (PostgreSQL
  ставится только для LocalPgFallback, порт 5433) → контекст не поднимается (доказано локально:
  с URL на мёртвый порт flywayInitializer падает с Connection refused) → вечный красный.
- На dev-БД тест падал иначе: tearDown удалял поход → FK `recipe_ingredients_ingredient_id_fkey`
  RESTRICT. Это настоящий баг `DELETE /api/v1/trips/{id}` для похода с блюдами (TripService.deleteTrip).

### Что сделано
- `TripServiceBatchIntegrationTest`: @ContainerSuite + SharedPostgres (своя БД
  `provision_test_trip_batch`) + TestDataIsolation.reset; пользователь создаётся в тесте, а не
  берётся из dev-сида; tearDown идёт через `tripService.deleteTrip` (боевой путь).
- `TripService.deleteTrip`: явное удаление по порядку блюда → рецепты → ручные позиции → поход
  (порядок каскадов БД не гарантирован, а `recipe_ingredients.ingredient_id` и
  `trip_meals.recipe_id` держат RESTRICT).
- `TripMealRepository` / `RecipeRepository` / `TripManualItemRepository`: bulk-delete по tripId.
- 4 юнит-теста TripService: в конструктор добавлен `mock(TripManualItemRepository.class)`.

### Числа
- до (полный `-P coverage-gate`, dev-БД): Tests run 772, Failures 0, Errors 1
  (`TripServiceBatchIntegrationTest.tearDown`), Skipped 1; LINE 82.46% (6340/7689);
  BUILD FAILURE на surefire (гейт не дошёл).
- после (полный `mvn -B -o -P coverage-gate verify`): **Tests run 772, Failures 0, Errors 0,
  Skipped 1** (SdmxStreamParserTest, не связан), **LINE 82.46% (6343/7692)**,
  `jacoco:check@coverage-gate`: All coverage checks have been met, **BUILD SUCCESS**.
- per-class: TripServiceBatchIntegrationTest 1/1 (реально исполняется, не skip);
  затронутые юниты TripService + ArchitectureBoundariesTest 34/34 (12 ArchUnit).

### Что не проверено
- Реальный прогон GitHub Actions: локально Maven 4.0.0-rc-6 против Maven 3.x в CI и Windows против
  Linux; полный `verify` в CI не воспроизводим без логина на GitHub. Логика: единственный класс,
  ходивший в dev-БД, теперь изолирован, как остальные 55 интеграционных.
- Docker-независимый путь (LocalPgFallback) на Windows не запускается: проверен только контейнерный.
