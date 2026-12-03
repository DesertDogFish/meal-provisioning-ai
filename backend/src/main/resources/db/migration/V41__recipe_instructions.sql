-- Задача tasks/recipe-instructions-ui.md, подзадача 1.
-- Текст рецепта у блюда: один блок текста, НЕ таблица шагов (решение владельца 03.12.2026).
--
-- instructions — сам рецепт как есть; переводы строк значимы (нумерация строк — в UI).
-- description  — короткое описание/заметка к блюду.
--
-- Backfill не делаем: у существующих рецептов текста нет, честное «пусто».
-- NULL означает «рецепт не заполнен» — UI показывает заглушку, а не пустой блок.
--
-- Снепшоты походов (V20, recipes.trip_id != null) получают эти же колонки по общей
-- схеме таблицы: при создании похода RecipeService.snapshotForTrip копирует значения.
-- Отличие от состава: текст у снепшота РЕДАКТИРУЕМ (осознанное отступление владельца),
-- см. ARCHITECTURE.md.

ALTER TABLE recipes ADD COLUMN IF NOT EXISTS description  TEXT NULL;
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS instructions TEXT NULL;

COMMENT ON COLUMN recipes.instructions IS
  'Текст рецепта (переводы строк значимы). Редактируется и у снепшота похода.';
COMMENT ON COLUMN recipes.description IS 'Короткое описание блюда; показывается в карточке.';
