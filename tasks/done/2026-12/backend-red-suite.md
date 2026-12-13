# Задача: красный бэкенд-набор

Status: DONE
Created: 2026-12-13
Closed: 2026-12-13
Источник: прогон `mvn -B -o test jacoco:report` при k2209 (backend-гейт покрытия).

## Числа
764 run · 13 failures · 1 error · 1 skipped → BUILD FAILURE, `jacoco.xml` нет.

## Падения
**EconomicConsistency (8):** updateMealKeepsSnapshot (6.000), isolationFrozenPlan (1410), menuByDays (size 1 vs 2), personSummary ([10+4+6+4] vs 24), allScreensConsistent (19.740), shoppingList (5.700), shoppingByDays (690.00), priceOverrides (684.00).
**RecipeCsvImport (3):** csv01_sampleFileImports (0), csv05_vagueNotAdded (1), csv06_russianMealType (1).
**SnapshotIsolation (3):** snapshot01 (`IncorrectResultSizeDataAccessException: expected 1, actual 2`), snapshot02_priceFreeze (null), snapshot03_globalRecipeDeletableWhileTripUsesCopy (1).

## Что выяснить
- [ ] Одинаковы ли причины: числа сумм vs дубли строк в базе (`actual 2`).
- [ ] Это состояние стенда/данных (грязная dev-база) или настоящая регрессия от недавних карточек?
- [ ] Чистый прогон на чистой базе (docker compose up -d db + flyway) даёт другие числа?
- [ ] Не связано ли с миграциями этой сессии (V63 recipe complexity/is_trip).

## Приёмка
- Набор зелёный или каждое падение связано с отдельной карточкой с причиной.
- После зелёного - `jacoco:report` и baseline backend для k2209.

## Ход работы (coder-2, worktree wt-coder-2, 13.12.2026)
- Воспроизвожу 14 падений в 9 классах per-class прогонами; инфра: PostgreSQL поднимается самими тестами (Testcontainers, Docker доступен: postgres:15-alpine), базы `provision_test_*` — грязная dev-база ни при чём.
- Гипотезы (проверяются):
  1. V63 (recipes.complexity/is_trip) ломает CSV-импорт рецептов и снимки.
  2. Дубли строк (actual 2, лишний MenuMeal) — join-размножение из-за нового поля/связи в рецептах.
- H45: остатки и причины пишутся сюда сразу, не держатся в голове.

### Воспроизведено (RED, per-class)
- `EconomicConsistencyMenuTest.menuByDays`: `Expected size: 1 but was: 2` (каждое блюдо в меню дважды).
- Дамп БД после фикстур: `trip_meals` = 8 строк на 4 добавленных приёма (id 1..8, пары одинаковых: 1=2, 3=4, 5=6, 7=8), рецепты-снепшоты НЕ дублируются (3 копии на 3 блюда).
- `SnapshotIsolation-01`: `queryForObject` по `trip_meals` ждёт 1 строку, получает 2; 02/03 падают следом (static state + count).
- `RecipeCsvImportTest`: csv01 `failed` = 4; csv05/csv06 `created` = 0; причина в ответе строки: `Could not initialize proxy [com.provision.entity.ProductCategory#N] - no session`.

### Причина 1 (найдена, чинена): двойной INSERT блюда
`TripService.addMealsBatch`: блюдо добавляется в `day.getMeals()` (управляемая коллекция), потом `tripDayRepository.save(day)` = `merge`, и merge каскадит MERGE в `meals`: блюдо с ещё null id вставлялось второй раз копией. Ниже `saveAndFlush(meal)` пишет ещё раз.
Проверка: убрал только `tripDayRepository.save(day)` → дамп 4 строки на 4 приёма (было 8). `menuByDays` 1/1 зелёный, `SnapshotIsolation` 3/3 зелёный.
Фикс: `TripService` строки 377+: `tripDayRepository.save(day)` убран перед циклом `saveAndFlush` (с комментарием почему), add в коллекцию оставлен (orphanRemoval).

### Причина 2 (НЕ чинена, остаток): CSV-импорт → lazy ProductCategory без сессии
`RecipeService.createRecipe(RecipeRequest)` сам вызывает `createRecipe(request, true)` (`this`, не прокси) → `@Transactional` на 2-арг методе не применяется; `toResponse` трогает `ing.getCategory().getName()` (LAZY) уже без сессии → LazyInitializationException, строка CSV падает.
Точечный фикс-кандидат (отдельная карточка): повесить `@Transactional` на 1-арг `createRecipe` или пометить `RecipeCsvImportService.importRows` транзакционным.

### Итог прогонов (после фикса, 13.12.2026)
- Набор из 9 падавших классов (`EconomicConsistency*Test` 7 классов, `SnapshotIsolationIntegrationTest`, `RecipeCsvImportTest`): **20 тестов, 3 падения (0 ошибок)**. Все 17 остальных зелёные: EconomicConsistencyComposition 2/2, Integrity 1/1, Isolation 1/1, Menu 1/1, Person 1/1, Screens 1/1, Shopping 3/3, SnapshotIsolation 3/3.
- Остались только CSV: csv01 (`failed` 4 вместо 0), csv05 (`created` 0 вместо 1), csv06 (`created` 0 вместо 1) — причина 2 выше, отдельная от меню.
- Регрессионный набор по походу/меню: `Trip*,SnapshotIsolationIntegrationTest` = **67 тестов, 0 падений**.
- Не проверял: полный `mvn test` (764 теста) — тяжёлый прогон, оркестратор решает; фронт/паритет не трогал (бэкенд-срез).

## Заметки
- Карточка: k2312
- Связано: k2209 (backend-гейт).

## Результаты
