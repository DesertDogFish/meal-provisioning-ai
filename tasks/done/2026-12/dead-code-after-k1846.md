# Задача: мёртвый код после k1846

Status: DONE
Closed: 2026-12-12
Created: 2026-12-12
Closed:
Источник: отчёт coder-b2 по k1846 (12.12.2026).

## Цель
Убрать остатки, которые стали неиспользуемыми после удаления RecipesWebView/RecipesMobile, не ломая поведение.

## Кандидаты
- src/pages/mobile/RecipeListRow.tsx - не импортируется нигде.
- RecipesPageVm (src/pages/RecipesPage.tsx:26) - больше не используется.

## Подзадачи
- [x] 1. Подтверждено 12.12: ops_grep по src+e2e — RecipeListRow только своё определение (src/pages/mobile/RecipeListRow.tsx:7), RecipesPageVm только объявление (src/pages/RecipesPage.tsx:26). Импортов нет.
- [x] 2. Удалить подтверждённое; если используется косвенно (тест, экспорт) - оставить с причиной в этом файле.
- [x] 3. typecheck + полный набор + market-гейт.

## Заметки
- Карточка: k1891

## План (12.12.2026, coder-a)

**Вердикт по кандидатам: ОБА ПОДТВЕРЖДЕНЫ МЁРТВЫМИ** (проверил сам, не по записи).

| кандидат | доказательство |
|---|---|
| `src/pages/mobile/RecipeListRow.tsx` | `grep -rn RecipeListRow src/ e2e/ scripts/` → единственное вхождение — своё определение `:7`. Импортов нет, динамических `import()` нет, barrel-экспортов нет. |
| `RecipesPageVm` (`src/pages/RecipesPage.tsx:26`) | `grep -rn RecipesPageVm src/ e2e/ scripts/` → единственное вхождение — объявление `:26`. |

**Что делаю:** удаляю оба. `RecipeRowModel` (интерфейс в том же файле `:4`) больше нигде не
используется — уходит вместе с файлом.

**Что НЕ делаю (вне этого среза, отдельной карточкой):** CSS `.m-recipes .recipe-row*`
(`web-shell.css:990-994`, 5 правил) тоже осиротел — класс `.m-recipes` был у удалённого
`RecipesMobile`. Стили без разметки не ломают ничего, поэтому трогать их в этом срезе не буду:
правка CSS — другой класс риска (паритет), а карточка про код.

## Результаты (12.12.2026, coder-a)

**Удалено подтверждённое мёртвое. Дифф — 2 файла, 23 удалённые строки, 0 добавленных.**

```
src/pages/mobile/RecipeListRow.tsx | 21 ---------------------   (файл удалён)
src/pages/RecipesPage.tsx          |  2 --                        (строка export type RecipesPageVm)
```

### Доказательства до удаления (проверил сам, не по записи в задаче)

| кандидат | как проверено | результат |
|---|---|---|
| `RecipeListRow` | `grep -rn RecipeListRow src/ e2e/ scripts/` | одно вхождение — своё определение `:7` |
| `RecipeRowModel` | `grep -rn RecipeRowModel src/` | только объявление `:4` в том же файле |
| `RecipesPageVm` | `grep -rn RecipesPageVm src/ e2e/ scripts/` | одно вхождение — объявление `RecipesPage.tsx:26` |
| динамический импорт | `grep -rn "import(" src/` по имени | нет |
| barrel-экспорт | `grep -rn RecipeListRow src/**/index.ts` | нет |
| CSS компонента | `grep -rn recipe-row src/styles/` | только `.m-recipes .recipe-row*` (см. ниже) |

После удаления: `grep -rn 'RecipesPageVm\|RecipeListRow\|RecipeRowModel' src/ e2e/ scripts/` → **пусто**.

`useRecipesPage` остался нужен (`RecipesPage.tsx:29` вызывает хук) — импорт не тронут, удалён
только неиспользуемый экспорт типа.

### Гейты

| проверка | результат |
|---|---|
| `npm run typecheck:all` | **0 ошибок** |
| `npm run test` | **256 файлов / 2093 теста passed**, 0 failed |
| `npx eslint src/pages/RecipesPage.tsx` | **0 errors** (exit 0) |
| `npx eslint src/pages/mobile/` | **0 errors**, 37 warnings — предсуществующие, мои файлы чистые |
| `--screen market` | **0** (`пропусков 0; расхождений 0; наложений 0`, exit 0) |
| `--screen recipes` | **24** (не изменился) |

**Про 2096 → 2093.** Это не мой срез: `git diff HEAD --stat -- 'src/**/*.test.*'` — **пусто**,
тестовых файлов я не касался. Разница объясняется коммитом `8dc59e05` (k1846 удалил
`RecipesWebView` вместе с его `RecipesWebView.test.tsx`, 48 строк / 3 теста) — он был ДО моего
захода. Мой полный дифф: 2 файла, 23 удаления.

### Не проверял / не применимо

- **CSS `.m-recipes .recipe-row*`** (`src/styles/web-shell.css:990-994`, 5 правил) тоже осиротел:
  класс `.m-recipes` был у удалённого `RecipesMobile`. **Не удалял** — правка CSS в этом срезе
  не входила (карточка про код) и затрагивает паритет. Записано как кандидат на отдельную карточку.
- `polygon.mjs --reset` — **не применим**: гейты ходят по фикстуре 50 только на чтение.
- Интерактив — **не применим**: поведение UI не менялось (удалён только недостижимый код).
