-- Задача product-nomenclature (tasks/product-nomenclature.md), подзадача 3.
--
-- 1) Множественные категории у продукта. Владелец выбрал (03.12.2026), что продукт
--    может быть в нескольких категориях сразу («Заморозка» + «Овощи»). Сейчас это
--    одиночный FK ingredients.category_id.
--
--    Решение: связующая таблица + флаг is_primary для «главной» категории (нужна
--    для сортировки в закупке). Старая колонка НЕ удаляется сразу — по плану её
--    удаление отдельной миграцией после проверки, иначе откат будет болезненным.
--
-- 2) Новые категории по решению владельца:
--    - «Яйца» отдельно (не в «Молочное»): в магазине отдельный отдел, иначе
--      закупка не группируется по фактическому маршруту;
--    - «Птица» отдельно от «Мясо»: курица/индейка ищутся иначе, чем говядина.
--    «Хозтовары» уже есть (Vitrina-п.), бытовая химия войдёт в неё.

-- ---------- новые категории ----------
--
-- ВНИМАНИЕ: у product_categories есть обязательный slug (NOT NULL) — первая
-- версия этой миграции падала с 23502, потому что вставляла только name.
-- Проверено на живой БД: без slug Flyway откатывает всю миграцию.

INSERT INTO product_categories (name, slug)
SELECT 'Яйца', 'eggs'
WHERE NOT EXISTS (SELECT 1 FROM product_categories WHERE name = 'Яйца');

INSERT INTO product_categories (name, slug)
SELECT 'Птица', 'poultry'
WHERE NOT EXISTS (SELECT 1 FROM product_categories WHERE name = 'Птица');

-- ---------- связующая таблица ----------

CREATE TABLE IF NOT EXISTS ingredient_categories (
    ingredient_id BIGINT  NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    category_id   BIGINT  NOT NULL REFERENCES product_categories(id) ON DELETE CASCADE,
    is_primary    BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (ingredient_id, category_id)
);

-- Второй категорией у продукта обычно ищут, поэтому индекс нужен в обе стороны.
CREATE INDEX IF NOT EXISTS idx_ingredient_categories_category
    ON ingredient_categories (category_id);

-- «Главная» категория у продукта ровно одна: иначе сортировка в закупке
-- становится недетерминированной. Уникальность только по primary.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_ingredient_categories_primary
    ON ingredient_categories (ingredient_id) WHERE is_primary;

-- ---------- бэкфилл из одиночного FK ----------

-- Переносим текущую категорию каждого продукта как primary. Идемпотентно:
-- повторный запуск ничего не дублирует (ON CONFLICT).
INSERT INTO ingredient_categories (ingredient_id, category_id, is_primary)
SELECT i.id, i.category_id, TRUE
FROM ingredients i
WHERE i.category_id IS NOT NULL
ON CONFLICT (ingredient_id, category_id) DO UPDATE SET is_primary = TRUE;

COMMENT ON TABLE ingredient_categories IS
  'Множественные категории продукта (product-nomenclature). is_primary — для сортировки в закупке.';
COMMENT ON COLUMN ingredients.category_id IS
  'DEPRECATED: оставлен для обратной совместимости, источник истины — ingredient_categories.';
