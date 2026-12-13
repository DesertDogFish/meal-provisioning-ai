# Задача: CSV-импорт рецептов падает на lazy ProductCategory (self-invocation обходит @Transactional)

Status: IN PROGRESS
Created: 2026-12-13
Closed: 2026-12-13
Источник: остаток k2312 (красный бэкенд-набор), coder-2, 13.12.2026.

## Симптом
`RecipeCsvImportTest`: csv01 `failed`=4 вместо 0, csv05/csv06 `created`=0 вместо 1.
В ответе строки: `Could not initialize proxy [com.provision.entity.ProductCategory#N] - no session`.

## Причина (доказана чтением кода)
`RecipeService.java:180-181`: `createRecipe(RecipeRequest)` без `@Transactional` вызывает
`createRecipe(request, true)` через `this` → прокси не участвует, `@Transactional` на 2-арг
методе не применяется. `toResponse` трогает `ing.getCategory().getName()` (LAZY) уже без
сессии → LazyInitializationException.

## Подзадачи
- [x] 1. Красный тест: csv05 создаёт 1 рецепт (отдельный тест не заводил — csv05 уже красный на этом баге; дубль не нужен).
- [x] 2. Фикс: `@Transactional` на 1-арг `createRecipe` (не на `importRows`).
- [x] 3. `RecipeCsvImportTest`: 3 падения → 0 (7/7), числа ниже.
- [x] 4. csv01 `failed`=0 проверено.

## Приёмка
- `RecipeCsvImportTest` зелёный, числа до/после.
- В `RecipeService` не осталось self-invocation, обходящего `@Transactional` (проверить остальные методы).

## Заметки
- Карточка: k2377 (оркестратор lead, кодер coder-6, worktree wt-coder-6).
- Режим: баг (RED → GREEN), минимальный фикс, без расширения плана.
- Родитель: k2312 (`tasks/backend-red-suite.md`).
- Docker/Testcontainers на хосте доступен (docker 29.10.1) — прогон можно делать полным per-class.

## План и ход
- [x] 1. RED: `RecipeCsvImportTest#csv05_vagueNotAdded` (created=1) до фикса.
- [x] 2. Фикс: `@Transactional` на 1-арг `createRecipe` (внешний вход из `RecipeCsvImportService`).
- [x] 3. GREEN: `RecipeCsvImportTest` 7/7 + соседи по рецептам 14/14.
- [x] 4. Аудит остальных self-invocation в `RecipeService`.

## Результаты

### Что изменено (2 строки, оба — возврат аннотации из регрессии c05e6910)
- `backend/src/main/java/com/provision/service/RecipeService.java:180` — `@Transactional` на 1-арг `createRecipe`. Причина: c05e6910 перенёс аннотацию на 2-арг перегрузку, а 1-арг (вход CSV-импорта) осталась без неё; `this.createRecipe(request, true)` не проходит через прокси → транзакции нет → `toResponse` трогает LAZY `ing.getCategory()` вне сессии.
- `backend/src/main/java/com/provision/service/RecipeService.java:226` — `@Transactional` на 1-арг `updateRecipe`: та же регрессия того же коммита (вызовов в проде нет, но это тот же обход @Transactional; п.4 приёмки).

### RED (до фикса)
`RecipeCsvImportTest` — Tests run: 7, Failures: 3.
- csv01: expected `failed`=0, but was 4
- csv05: expected `created`=1, but was 0
- csv06: expected `created`=1, but was 0
- в ответе строки: `Could not initialize proxy [com.provision.entity.ProductCategory#N] - no session`

### GREEN (после фикса)
- `RecipeCsvImportTest`: Tests run: 7, Failures: 0, Errors: 0 (csv01 failed=0; csv05/csv06 created=1).
- Соседи по рецептам: `RecipeCategoryIntegrationTest` 11/11 + `RecipeUpdateInUseIntegrationTest` 3/3 = 14/14, 0 падений.

### Аудит self-invocation в RecipeService
Все публичные обёртки, зовущие перегрузку через `this`, теперь под собственной транзакцией: `getAllRecipes`, `getRecipesWithFilters`, `getRecipesPage`, `getRecipe` (readOnly) и `createRecipe`, `updateRecipe` (write). Других self-invocation нет.

### Не проверено
- Полный backend-набор не гонялся: только `RecipeCsvImportTest` + 2 соседних класса.
- `updateRecipe` 1-арг не имеет вызова в проде и своего теста; проверен компиляцией и общим зелёным прогоном соседей.


