# Задача: красный бэкенд-набор

Status: IN_PROGRESS
Created: 2026-12-13
Closed:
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

## Заметки
- Карточка: k2312
- Связано: k2209 (backend-гейт).

## Результаты
