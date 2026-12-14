-- k3059 (§7а утверждён владельцем 14.12.2026): порядок и перенос блюд/продуктов
-- в меню похода.
--
-- position = явный порядок перетаскивания внутри дня (0..n-1). NULL = «не
-- переставляли»: порядок прежний (для блюд - sort_order, для ручных позиций -
-- порядок добавления). Тип приёма перетаскивание НЕ меняет.
--
-- Бэкфилл сразу: без него первое перетаскивание оставило бы соседей с NULL и
-- порядок дня стал бы неопределённым.
ALTER TABLE trip_meals ADD COLUMN IF NOT EXISTS position INTEGER;
ALTER TABLE trip_manual_items ADD COLUMN IF NOT EXISTS position INTEGER;

UPDATE trip_meals tm
SET position = src.rn
FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY trip_day_id ORDER BY sort_order, id) - 1 AS rn
    FROM trip_meals
) src
WHERE tm.id = src.id AND tm.position IS NULL;

-- Ручные позиции группируются по (поход, день); day_id NULL - позиция на весь поход.
UPDATE trip_manual_items mi
SET position = src.rn
FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY trip_id, day_id ORDER BY created_at, id) - 1 AS rn
    FROM trip_manual_items
) src
WHERE mi.id = src.id AND mi.position IS NULL;

ALTER TABLE trip_meals ADD CONSTRAINT trip_meals_position_non_negative
    CHECK (position IS NULL OR position >= 0);
ALTER TABLE trip_manual_items ADD CONSTRAINT trip_manual_items_position_non_negative
    CHECK (position IS NULL OR position >= 0);
