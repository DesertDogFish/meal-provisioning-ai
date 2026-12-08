-- k698 (recipe-categories): категории блюд — сущность вместо свободной строки.
--
-- Что делает:
--   1) создаёт справочник recipe_categories (name + slug, image_id заложен под media_assets);
--   2) добавляет recipes.category_id (FK);
--   3) бэкфилл: 7 существующих значений -> строки справочника, дубли по регистру
--      схлопываются (ключ — upper(btrim(category))), канонические написание — самое
--      частое, при равенстве — первое по id (детерминированно);
--   4) проставляет category_id всем рецептам с непустой строковой категорией.
--
-- Колонка recipes.category НЕ удаляется: это зеркало для старого API/офлайн-синка
-- (фильтры findWithFilters/findCatalogIdPage идут по строке); при записи сервис
-- держит её в синхроне с именем категории.
--
-- rollback: ALTER TABLE recipes DROP COLUMN category_id; DROP TABLE recipe_categories;
--
-- rerun-safe: IF NOT EXISTS по таблице/колонке/индексам, backfill — INSERT ... ON CONFLICT,
-- UPDATE — только для category_id IS NULL.

CREATE TABLE IF NOT EXISTS recipe_categories (
    id         BIGSERIAL PRIMARY KEY,
    name       VARCHAR(40) NOT NULL,
    -- slug = lower(name): транслитерация кириллицы — отдельная задача, а ключ нужен
    -- детерминированный и совпадающий с миграцией.
    slug       VARCHAR(60) NOT NULL,
    -- image_id: под будущую media_assets (recipe-image-sources). NULL = без картинки,
    -- FK намеренно не ставим, пока таблицы нет.
    image_id   BIGINT,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Дубли по регистру схлопываются не только бэкфиллом, но и схемой:
CREATE UNIQUE INDEX IF NOT EXISTS uq_recipe_categories_name_lower
    ON recipe_categories (lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS uq_recipe_categories_slug
    ON recipe_categories (slug);

ALTER TABLE recipes ADD COLUMN IF NOT EXISTS category_id BIGINT
    REFERENCES recipe_categories(id);

CREATE INDEX IF NOT EXISTS idx_recipes_category_id ON recipes(category_id);

-- Бэкфилл: каноническое написание — самое частое, при равенстве — с минимальным id.
WITH ranked AS (
    SELECT upper(btrim(category)) AS key,
           btrim(category)        AS spelling,
           count(*)               AS cnt,
           min(id)                AS first_id
    FROM recipes
    WHERE category IS NOT NULL AND btrim(category) <> ''
    GROUP BY upper(btrim(category)), btrim(category)
), canonical AS (
    SELECT DISTINCT ON (key) key, spelling
    FROM ranked
    ORDER BY key, cnt DESC, first_id
)
INSERT INTO recipe_categories (name, slug, sort_order)
SELECT c.spelling,
       lower(c.spelling),
       row_number() OVER (ORDER BY upper(c.spelling))
FROM canonical c
ON CONFLICT DO NOTHING;

UPDATE recipes r
SET category_id = c.id
FROM recipe_categories c
WHERE r.category_id IS NULL
  AND r.category IS NOT NULL
  AND btrim(r.category) <> ''
  AND lower(btrim(r.category)) = lower(c.name);
