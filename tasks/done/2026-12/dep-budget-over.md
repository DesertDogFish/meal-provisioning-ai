# Задача: dep-budget превышен - no-circular 11 > 10, components-not-to-api 21 > 18

Status: DONE
Created: 2026-12-14
Closed: 2026-12-14
Источник: pre-commit 14.12.2026: `node scripts/dep-budget.mjs` блокирует коммит.

## Факт
- `no-circular: 11 > бюджета 10` (+1)
- `components-not-to-api: 21 > бюджета 18` (+3)

Полный список нарушителей (`dependency-cruiser src --output-type json`, 14.12.2026):

### no-circular (11)
- mockServer -> mockCatalog -> mockRecipeRoutes -> data/mockRecipeCategories -> recipeCategories -> client
- mockCatalog -> mockRecipeRoutes -> data/mockRecipeCategories -> recipeCategories -> client -> mockServer -> mockComposition
- mockCompositionPut -> mockCatalog -> ... -> mockServer -> mockComposition
- recipeCategories -> client -> mockServer -> mockRecipeRoutes
- data/mockRecipeCategories -> recipeCategories -> client -> mockServer -> mockRecipeRoutes
- mockCatalog -> ... -> mockServer -> mockResolution
- mockTrips -> mockTripsPart1 -> mockCatalog -> ... -> client -> mockServer
- mockTripsPart2 -> mockCatalog -> ... -> mockServer -> mockTrips
- **mockTripsPart3 -> mockTrips** (прямой 2-узел)
- mockCatalog -> ... -> mockServer -> mockTrips -> mockTripsPart1 -> mockTripsMeals
- client -> mockServer -> mockCatalog -> mockRecipeRoutes -> recipeCategories

### components-not-to-api (21)
- components/AddMealModal.tsx -> api/client
- components/AuthProvider.tsx -> api/client
- components/CatalogImportTab.tsx -> api/client
- components/ConflictDialog.tsx -> api/conflictSignal
- components/EmisLinkPicker.tsx -> api/client
- components/FreeProductCreate.tsx -> api/client
- components/ManualItemsModal.tsx -> api/tripManualItems
- components/ProductFormModal.tsx -> api/client
- components/RecipeEditorModal.tsx -> api/client
- components/RecipeUrlImportModal.tsx -> api/client
- components/SyncLogsTab.tsx -> api/client
- components/TripActions.tsx -> api/client
- components/composition/CompositionTotals.tsx -> api/client
- components/compositionRowModel.ts -> api/client
- components/integrations/CatalogImportPanel.tsx -> api/client
- components/mealCompositionModel.ts -> api/client
- components/productFormSave.ts -> api/client
- components/recipeEditor/useRecipeForm.ts -> api/client
- components/recipes/sendRecipesToMeal.ts -> api/meals
- components/shell/SidebarTrips.tsx -> api/client
- components/useMealCompositionModal.tsx -> api/client

## План
1. Циклы: `recipeCategoryKey` вынести в `src/utils/recipeCategoryKey.ts` (чистый ключ без client);
   `asRouteResult` вынести в `mockTripsShared`. Бюджет не трогать.
2. components -> api: чистые форматтеры (`humanizeWeight`, `humanize`) перенести в `utils/format`;
   `conflictSignal` перенести из api в utils (это шина событий, не API); хуки
   `useRecipeForm`, `useMealCompositionModal` перенести в `src/hooks/`.
3. Остаток components -> api - исторический долг: причина и срок в «Результатах», бюджет
   остаётся 18 (не поднимаем).

## Что сделать
- [x] 1. `node scripts/dep-budget.mjs` - полный список нарушителей (выше).
- [x] 2. Циклы: разорвать импорт (вынести общий тип/хелпер), а не поднимать бюджет.
- [x] 3. components -> api: вынести вызов в хук/страницу или разрешить только через слой.
- [x] 4. Бюджет не поднимать; если часть - исторический долг, записать с причиной и сроком.
- [x] 5. Прогон: dep-budget зелёный, npm run test, typecheck.

## Приёмка
- dep-budget соблюдён без повышения бюджета; pre-commit проходит на журнальном коммите.

## Заметки
- Карточка: k2841
- Связано: CI, линт-бюджет (та же болезнь роста).

## Результаты

### Сделано (k2841, 14.12.2026)
1. Циклы (11 -> 0):
   - `src/utils/recipeCategoryKey.ts` - новый чистый модуль ключа категорий; `data/mockRecipeCategories` и `api/mockRecipeRoutes` импортируют его, а не `api/recipeCategories` (реэкспорт из recipeCategories сохранён).
   - `asRouteResult` перенесён в `src/api/mockTripsShared.ts`; `mockTripsPart3` больше не импортирует баррель `mockTrips` (прямой цикл из 2 узлов).
2. components -> api (21 -> 17):
   - `utils/format.ts` получил `humanizeWeight`; `api/client` реэкспортирует. `composition/CompositionTotals.tsx` и `compositionRowModel.ts` берут форматтер из utils.
   - `api/conflictSignal.ts` -> `utils/conflictSignal.ts` (шина событий, не API); импорты обновлены (client, sync/replay, sync/syncFailure, ConflictDialog, тест).
   - `hooks/useRecipeApi.ts` - новые `fetchAdminProducts`/`saveRecipe`; `recipeEditor/useRecipeForm.ts` больше не импортирует api.
   - `MealCompositionModalView.tsx` - убраны неиспользуемые импорты humanize/humanizeWeight.
3. Бюджет НЕ менялся: `scripts/dep-budget.json` не тронут.

### Числа прогонов (14.12.2026)
- `node scripts/dep-budget.mjs`: факт `{"components-not-to-api":17}` (no-circular отсутствует = 0), бюджет `{"no-circular":10,"components-not-to-api":18,"components-not-to-pages":0}` - **бюджет соблюдён**, exit 0.
- `npm run typecheck`: exit 0, ошибок нет.
- `npm run test` (vitest run): 295 файлов, 2350 тестов: **18 failed | 2332 passed**. Все 18 - `RecipeEditorModal*.test.tsx`, падают и на HEAD без моих правок (базовая линия тех же двух файлов: 18 failed | 4 passed) - исторический красный, не регрессия k2841.

### Исторический долг (components -> api, 17)
Почему не в этом срезе: это настоящие сетевые вызовы внутри компонентов/провайдеров (модалки, табы, `AuthProvider`, `useMealCompositionModal`) - правильный фикс требует фичевого хука + прокидывания пропсов и тестов на каждую фичу; 17 таких правок в одном срезе рискованны.
Срок: каждое - отдельной карточкой до **2027-01-31**; бюджет 18 не повышать.
Список: AddMealModal, AuthProvider, CatalogImportTab, EmisLinkPicker, FreeProductCreate, ManualItemsModal, ProductFormModal, RecipeEditorModal, RecipeUrlImportModal, SyncLogsTab, TripActions, integrations/CatalogImportPanel, mealCompositionModel, productFormSave, recipes/sendRecipesToMeal, shell/SidebarTrips, useMealCompositionModal.

### Не проверено
- e2e/Playwright, `npm run lint`, `npm run build` - не запускались.
- Коммит НЕ делался (без прямой просьбы).
