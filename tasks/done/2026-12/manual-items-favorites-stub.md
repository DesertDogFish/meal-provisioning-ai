# Задача: «Только любимые» в ManualItemsModal не фильтрует (у продуктов нет бэкенда избранного)

Status: IN_PROGRESS
Created: 2026-12-15
Источник: k3456 (coder-3ae): кнопка #p-fav не фильтрует список, у продуктов нет API избранного - фича k2926 для продуктов осталась заглушкой.

## Что сделать
- Решить: прятать кнопку «Только любимые» в ManualItemsModal, пока избранного продуктов нет, ИЛИ реализовать избранное продуктов (API + фронт).
- Если прятать - убрать кнопку и её состояние, тест «кнопки нет».
- Если делать - бэкенд-эндпоинт избранного продуктов, Dexie-очередь как у рецептов, тест фильтра.

## Приёмка
- Кнопка либо фильтрует, либо её нет (никаких заглушек в UI).
- Тест на поведение.

## Файлы среза
файлы: src/components src/pages backend/src/main/java/com/provision tasks/manual-items-favorites-stub.md

## Заметки
- k3766 (coder-3ah, 15.12.2026): выбран вариант «спрятать» — избранного продуктов нет ни в API, ни в UI каталога; бэкенд знает только `recipe_favorites`. Удалены кнопка `#p-fav` («Только любимые») и её состояние `favOnly` из ManualItemsModal. Добавлен компонентный тест «кнопки „Только любимые“ нет».
- Проверки: `src/components/ManualItemsModal.test.tsx` 7/7 passed; полный `vitest run` 313 files / 2469 tests passed; `eslint` по изменённым файлам 0 errors (4 pre-existing warnings); `typecheck-scope.mjs` — 7 pre-existing errors в src/api/client.ts и src/components/Button.tsx, ошибок в изменённых файлах 0.
