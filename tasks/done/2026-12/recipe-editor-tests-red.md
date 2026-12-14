# Задача: RecipeEditorModal - 18 красных тестов после переноса редактора (k2479)

Status: DONE
Created: 2026-12-14
Closed: 2026-12-14
Источник: полный прогон 14.12.2026 после k2479: `npx vitest run src/components/RecipeEditorModal*.test.tsx` → 2 файла failed / 1 passed, **18 failed | 11 passed (29)**.

## Факт
Первый красный: `RecipeEditorModal.test.tsx > создание (веб) > рендерит форму в двух колонках…`
`TestingLibraryElementError: Unable to find an element with the text: Состав`.

## Диагностика (14.12.2026, coder-51)
- [x] 1. Файл задачи обновлён до первой правки.
- [x] 2. Корень найден: **регресс рендера, а не устаревшие тесты**.
  - k2479 (bde65c38) развёл редактор: `RecipeEditorModal` = контейнер (`useRecipeForm` + `useIsMobile`) над `RecipeEditorWeb` (#recipe-editor) и `RecipeEditorMobile` ([data-recipe-editor]); тесты тогда же переписаны под новый контракт (29/29 в отчёте k2479).
  - f4ebf32f («fix(k2562,k2566): lint exit 0…») вернул `src/components/RecipeEditorModal.tsx` к домонолитной версии (+510 строк): контейнер потерян, а `useRecipeForm`/шеллы остались в `src/components/recipeEditor/` и никем не используются (grep по импортам).
  - Поэтому jsdom рендерил старую модалку: нет `#recipe-editor`, нет постоянного поля «Найти и добавить продукт», заголовок «Состав (количество на N порц.)» вместо «Состав» + «на 1 порцию» — 18 красных.
  - Ветка `useIsMobile` в jsdom: happy-dom отдаёт `matchMedia().matches = true` на любой запрос; тесты явно stub'ят matchMedia (по умолчанию false = веб), поэтому обе ветки проверяемы.

## Что сделать
- [x] 1. Файл задачи обновить до первой правки.
- [x] 2. Определить корень.
- [x] 3. Починить компонент: вернуть контейнер k2479 (тесты не менялись).
- [x] 4. Оба вида: веб и мобильный (useIsMobile mock).
- [x] 5. Полный `npm run test`: числа до/после ниже.

## Приёмка
- 29/29 редактора зелёные, полный прогон без красных (кроме доказанных чужих флейков с карточкой).
- Ни один тест не удалён и не ослаблен без причины в файле. (Тесты не менялись вообще.)

## Заметки
- Карточка: k2857
- Связано: k2479 (перенос редактора), k2582 (датозависимый тест - отдельно).
- Не трогать: main checkout, .dsh-kanban.json, backend/**, provisions/design-lab, чужие незакоммиченные файлы. Не коммитить.

## Результаты (14.12.2026)
### Изменение
- `src/components/RecipeEditorModal.tsx`: восстановлен контейнер из bde65c38 (17 строк):
  `useRecipeForm(props)` + `useIsMobile()` → `RecipeEditorWeb` / `RecipeEditorMobile`.
- Тесты не менялись: `git status` — только компонент и этот файл задачи.

### Проверки (реальные прогоны)
- `npx vitest run src/components/RecipeEditorModal*.test.tsx`:
  - до: 2 files failed | 1 passed, **18 failed | 11 passed (29)**;
  - после: **3 files passed, 29 passed (29)**.
- Веб-ветка (matchMedia=false): `#recipe-editor`, `.re-col--info`, `.re-col--content` — зелёные.
- Мобильная ветка (matchMedia=true, `RecipeEditorModal.test.tsx:287`): `[data-recipe-editor]`, `#recipe-editor` = null, «Назад», нет «Отмена», одна «Сохранить блюдо» — зелёный.
- Полный `npm run test` (295 файлов, 1867 тестов):
  - до правки: **77 failed files | 218 passed; 49 failed | 1818 passed**;
  - после правки: **75 failed files | 220 passed; 31 failed | 1836 passed**;
  - разница ровно 18 тестов / 2 файла = набор редактора, других регрессий нет.
- `npx tsc --noEmit`: 5 ошибок, все TS2307 `Cannot find module '../utils/conflictSignal'`; 0 ошибок в recipeEditor.
- `npx eslint src/components/RecipeEditorModal.tsx`: exit 0.

### Остаток красного в полном прогоне (не моя карточка, не трогал)
31 тест в 75 файлах, причина одна: в коммите c09094c4 (k2841) импорты переведены на
`src/utils/conflictSignal`, но сам файл не закоммичен (старый `src/api/conflictSignal.ts` на месте).
Трассируется в логе как `Failed to resolve import "../utils/conflictSignal"` из `src/api/client.ts`,
`src/sync/replay.ts`, `src/sync/syncFailure.ts`, `src/components/ConflictDialog.tsx`; остальное
(включая 26 в `src/api/mode.test.ts`) падает по той же цепочке импортов. Чинить в отдельной карточке.

### Не проверено
- Живой бэкенд, ручные С1–С9, 409 на реальном API, паритет с макетом, e2e — вне рамок карточки.
- Полный прогон не зелёный из-за чужого отсутствующего модуля (см. выше); «зелёно» по редактору и отсутствию новых регрессий.
