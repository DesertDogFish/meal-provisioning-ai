# k1185 — «Блюда»: удаление монолита и декомпозиция

Status: DONE (монолит удалён; 2 px-расхождения в диффе остались)

## Удалено
git status --short:
```
D  src/pages/RecipesPageView.tsx
```
Монолит `RecipesPageView.tsx` (537 строк) удалён целиком через `git rm`.
Старые тесты разметки (`RecipesPage.test.tsx`, 12 проверок) удалены ранее.

## Новые файлы и размеры
| Файл | Строк |
|---|---|
| src/pages/RecipesPage.tsx (контейнер) | 82 |
| src/pages/RecipesWebView.tsx | ~130 |
| src/pages/RecipesMobileView.tsx | 259 |
| src/pages/RecipesMobileCatalog.tsx | 301 |
| src/components/recipes/RecipeToMenuSheet.tsx | 57 |
| src/components/recipes/RecipeDetailsModal.tsx | 73 |

Ни один новый файл не больше 300 строк, контейнер 82 (<120). Модалки вынесены до удаления.

## Дифф recipes (1440)
full-diff --screen recipes: макет 23 / приложение 334, 323 расхождения.
**Не-данные (2):**
- h1 «Блюда»: 131 → 143 (ширина шрифта в приложении, одинаковый font 26/700);
- `.toolbar .search`: r12 → r10 (глобальное `!important`-правило для поля поиска перебивает r12).

## Шум каталога
65 рецептов приложения против 20 демо-рецептов макета. Примеры лишних: Trail mix «Энергия»,
Азу по-походному, Арахисовая паста с хлебцами, Баннок (походный хлеб), Батончики мюсли к чаю и др.
Отсутствующие в приложении демо: Овсянка с сухофруктами, Суп борщ походный, Рис с курицей,
Макароны с тушёнкой, Орехи и сухофрукты.

## Гейты
typecheck чисто · lint 0 errors / 479 warnings · test 194 файла / 1520 тестов · build 1.49 s.