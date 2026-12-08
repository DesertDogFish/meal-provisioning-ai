# k1175 — Веб: поход, вкладка «Меню» по trip-web.html

Status: IN PROGRESS (на ревью лида)
Источник: `provisions/design-lab/trip-web.html` (renderMenu, строки 670–683)

## Что переписано
| Блок | Макет | Приложение |
|---|---|---|
| обёртка дней | `.days` → `.day` | **.days / .day** |
| подпись дня | `.section-label.day-label` «День N · 1 мая, пт» + `.day-label-right` | **так же, 1100×38, 11.5px/700, padding 12/4/8** |
| панель | `.panel.day-panel`, r16 | **1100×405, r16, padding 0** |
| строка приёма | `.meal`: 96px / 1fr / auto / 44px, padding 12/18 | **1098×68, grid 96/1fr/auto/44, padding 12/18** |
| тип | 12px/700, uppercase, text-3 | **96×18, 12px/700** |
| блюдо | 14px/600, ellipsis | **14px/600** |
| удалить | 44×44, r10, opacity .5 → 1, danger-soft | **44×44, r10** |
| футер | `.day-foot` 10/14, `.day-ctrl` 999px, btn-sm 32 | **1098×59; ctrl 130×38; кнопка 133×32** |
| пусто | `.empty` «Блюд нет — добавьте первое» | **так же** |
| шапка | h1 + подзаголовок + Поделиться/PDF/⋮ | 1100×55 (без изменений) |
| табы | 5 шт, 36px | 392×46 (padding 4), кнопка 72×36 |

Замеры на :5173 (mock, 1440): горизонтального скролла **0**.
Клик по строке `.meal` открывает состав (как `data-comp` в макете); удаление — `.meal-del` с `stopPropagation`.

## Удалено (на ревью)
1. **Строки ручных продуктов в дне** (`.day-manual__row`: «Продукт · Название — кол-во», ×). Было в
   `TripDaysList` desktop; показывало продукты, добавленные вручную к дню. В макете меню их нет —
   удалено, чтобы день содержал только приёмы пищи.
2. **Ссылка на рецепт из названия блюда** (`.meal-name` как кнопка, `data-testid=meal-recipe-link`,
   `onViewRecipe`). Было в `TripMealCard` desktop; открывало read-only sheet рецепта. В макете
   название — обычный текст, клик по строке ведёт в состав — удалено; тест
   `TripDetailPage.recipeSheet.test.tsx` удалён.
3. **Иконка «Состав приёма»** (`.meal-compose`, ListChecks). Дублировала клик по строке — удалена.
4. **Порции «× N порций»** (`.meal-servings`). В макете строки нет — удалено.
5. **Блок «Весь поход / Продукты и товары на весь поход»** (`.trip-day-desktop` + кнопка
   «Добавить продукт»). В макете меню такого блока нет — удалено; добавление продукта на весь
   поход остаётся на вкладке «Состав».
6. **Старые обёртки и классы**: `.trip-days`, `.trip-day-desktop`, `.day-cap`,
   `.day-cap__count`, `.meal-row--web`, `.meal-body`, `.meal-edits`, `.day-stepper`,
   `.day-foot__actions` — заменены на классы макета.

Ничего «на сохранение» не оставлено.

## Grep старого
`grep -rE 'trip-days|trip-day-desktop|day-cap|meal-row--web|meal-servings|meal-compose|day-manual|day-empty|day-foot__actions|meal-recipe-link' src` → **0**.
(Мобильная ветка не менялась: `.day-stepper` там — отдельный мобильный класс, в веб-меню не используется.)

## Проверки
| Проверка | Результат |
|---|---|
| typecheck | чисто |
| lint | 0 errors / 489 warnings |
| test | 202 файла / 1620 тестов — passed |
| build | успешно (1.58 s) |
