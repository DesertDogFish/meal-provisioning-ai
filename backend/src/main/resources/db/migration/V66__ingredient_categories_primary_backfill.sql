-- Задача product-nomenclature (tasks/product-nomenclature.md), подзадача 3:
-- довести ingredient_categories до согласованного состояния после V43.
--
-- V43 создала связку и перенесла в неё старую одиночную category_id как primary.
-- После неё каталог рос импортом и демо-сидом в обход связки (317 продуктов без
-- primary на 14.12.2026), а category_id остаётся путём записи до отдельной
-- миграции удаления. Поэтому здесь:
--   1) каждому продукту с category_id заводится строка связки;
--   2) primary приводится к category_id (пока он пишется приложением) —
--      второстепенные категории при этом не теряются, они лишь перестают быть primary;
--   3) ровно одна primary у каждого продукта.
--
-- Идемпотентно: повторный запуск ничего не меняет (ON CONFLICT / условные UPDATE).

INSERT INTO ingredient_categories (ingredient_id, category_id, is_primary)
SELECT i.id, i.category_id, FALSE
FROM ingredients i
WHERE i.category_id IS NOT NULL
ON CONFLICT (ingredient_id, category_id) DO NOTHING;

-- Снимаем primary там, где он расходится с одиночным FK (исторические расхождения).
UPDATE ingredient_categories ic
SET is_primary = FALSE
FROM ingredients i
WHERE ic.ingredient_id = i.id
  AND ic.is_primary
  AND ic.category_id <> i.category_id;

-- Восстанавливаем primary у категории из FK, если у продукта его нет.
UPDATE ingredient_categories ic
SET is_primary = TRUE
FROM ingredients i
WHERE ic.ingredient_id = i.id
  AND ic.category_id = i.category_id
  AND NOT ic.is_primary
  AND NOT EXISTS (
      SELECT 1 FROM ingredient_categories p
      WHERE p.ingredient_id = i.id AND p.is_primary
  );
