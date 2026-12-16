# Задача: ci-red - покрытие RecipeCategoryScreen.tsx 77.77% < 80%

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: CI job Frontend Tests (прогон 49802732783): все тесты зелёные (313 файлов / 2475 passed), упал coverage-гейт:
`ERROR: Coverage for lines (77.77%) does not meet global threshold (80%) for src/components/recipes/RecipeCategoryScreen.tsx`

## Проблема
Порог покрытия по файлу (perFile 80%) не выполнен для src/components/recipes/RecipeCategoryScreen.tsx. Локально `npm run test` зелёный, потому что порог проверяется отдельным шагом покрытия (в CI он после тестов).

## Что сделать
1. Прогнать покрытие локально и найти непокрытые строки этого файла: `npm run test -- --coverage` (или штатная команда из skills/testing.md), открыть `coverage/coverage-summary.json`/lcov по файлу.
2. Написать критичные тесты на непокрытые ветки (пустое состояние, ошибка загрузки, выбор категории, отмена) - не убирать код ради процента, если он нужен.
3. Если часть строк мёртвая - удалить их (K1), тогда покрытие честное.
4. Проверить, что другие файлы не просели: полный coverage-гейт зелёный.

## Файлы среза
файлы: src/components/recipes/RecipeCategoryScreen.tsx src/components/recipes/RecipeCategoryScreen.test.tsx tasks/ci-red-coverage-recipe-category.md

## Проверки
- npm run test - зелёный
- coverage-гейт: perFile для RecipeCategoryScreen.tsx >= 80%
- npm run typecheck:all; npx eslint по изменённым
- node scripts/guard.mjs --strict
