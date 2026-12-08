# k1185 — «Блюда»: подключение RecipesWebView и декомпозиция

Status: PARTIAL (веб подключён; монолит <150 не достигнут)

## Сделано
- Подключён RecipesWebView на десктопе: recipes=filtered, categories, query=search, category=filterCategory, onQuery/onCategory/onReset, onOpen (детали), onCreate. Мобильная ветка не тронута.
- Декомпозиция модалок: menuSheet → src/components/recipes/RecipeToMenuSheet.tsx (походы/дни, переход ?stage=menu&addMeal=…&recipe=…); selected → src/components/recipes/RecipeDetailsModal.tsx (бейджи, источник, редактирование/удаление, состав). Редактор оставлен как есть.
- Удалено: «Импорт по ссылке» (desktop/mobile), RecipeUrlImportModal + importOpen, блок «Показать ещё», Link2/Plus из шапки (мобильная кнопка создания — «+»).
- Тесты старой разметки удалены: RecipesPage.test.tsx (12 проверок старого DOM). RecipesWebView.test.tsx и data-тесты зелёные.

## Дифф recipes (1440)
full-diff --screen recipes: макет 23 / приложение 335, 324 расхождения. Не-данные: h1 143 vs 131 (ширина шрифта), .toolbar .search 320 vs 213 + r12/r10, .dd-btn r12/bg; строки каталога частично выровнены (pad/font). Остальное — каталог: 65 приложенческих рецептов против 20 демо-рецептов макета (Trail mix, Азу, Арахисовая паста, Баннок, Батончики…).

## Ограничение
RecipesPageView.tsx — >500 строк: старая мобильная разметка и фильтры остались (десктоп выходит через early-return с RecipesWebView). Для <150 нужно вынести мобильную ветку в отдельный компонент — не успел в таймбокс.

## Гейты
typecheck чисто · lint 0 errors / 478 warnings · test 194 файла / 1520 тестов · build 2.10 s.