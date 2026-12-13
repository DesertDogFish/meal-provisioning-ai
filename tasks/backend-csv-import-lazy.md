# Задача: CSV-импорт рецептов падает на lazy ProductCategory (self-invocation обходит @Transactional)

Status: READY
Created: 2026-12-13
Closed:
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
- [ ] 1. Красный тест: csv05 создаёт 1 рецепт (или прямой тест на 1-арг `createRecipe` с lazy category).
- [ ] 2. Фикс: `@Transactional` на 1-арг `createRecipe` или на `importRows`; не дублировать аннотацию.
- [ ] 3. `RecipeCsvImportTest`: 3 падения → 0, числа до/после в файл.
- [ ] 4. Проверить, что csv01 `failed`=0.

## Приёмка
- `RecipeCsvImportTest` зелёный, числа до/после.
- В `RecipeService` не осталось self-invocation, обходящего `@Transactional` (проверить остальные методы).

## Заметки
- Карточка: kXXXX
- Родитель: k2312 (`tasks/backend-red-suite.md`).
- Docker/Testcontainers на хосте доступен (docker 29.10.1) — прогон можно делать полным per-class.

## Результаты
