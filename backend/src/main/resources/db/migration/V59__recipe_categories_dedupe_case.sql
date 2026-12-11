-- k1692 (recipe-categories): чистка дублей категорий по регистру.
--
-- Проблема. Справочник recipe_categories может накопить «Выпечка» и «ВЫПЕЧКА» двумя
-- строками: уникальность держит SQL-индекс uq_recipe_categories_name_lower (lower(name)),
-- а нормализация входа живёт только в Java-сервисе RecipeCategoryService.resolve.
-- Данные, попавшие в справочник другим путём (ручная вставка, старый код,
-- локале-зависимый lower в JVM), ничем не лечились. Эта миграция — одноразовая
-- сверка данных + ключ схемы, который не даёт дублю появиться снова.
--
-- Опорный факт: сиды V3/V18 — ровно 7 значений (КАШИ, ВТОРОЕ, ВЫПЕЧКА, БУТЕРБРОДЫ,
-- СУПЫ, ПЕРЕКУСЫ, НАПИТКИ), поэтому после бэкфилла V51 групп-дублей нет и шаг 2 — no-op.
--
-- Что делает (порядок важен):
--   1) диагностика: сколько групп будет склеено (NOTICE, без правок);
--   2) merge: группы lower(btrim(name)) с >1 строкой склеиваются в одну; канон — самое
--      частое написание группы, при равенстве — минимальный id (как бэкфилл V51);
--      рецепты переводятся на канон, легаси-зеркало recipes.category — на канон,
--      лишние строки справочника удаляются;
--   3) UNIQUE (lower(btrim(name))) — ключ склейки становится ключом схемы;
--   4) slug догоняется до lower(btrim(name)) (так пишут Service.slugOf и бэкфилл V51).
--
-- Колонка recipes.category остаётся (легаси-зеркало для старого API и фильтров).
--
-- rollback: DROP INDEX IF EXISTS uq_recipe_categories_name_norm. Склейка данных обратно
-- не разворачивается — до выкатки снимайте бэкап; справочник засевается бэкфиллом V51.
--
-- rerun-safe: merge — DELETE по списку дублей (на повторе список пуст), UPDATE зеркала
-- идемпотентен, slug — UPDATE по расхождению, индекс — IF NOT EXISTS.
--
-- Проверено: RecipeCategoryMigrationTest#duplicatesByCaseAreMerged.

-- 1. Диагностика: что будет склеено (только лог, данных не меняет).
DO $k1692$
DECLARE
    groups INT;
BEGIN
    SELECT count(*) INTO groups
    FROM (SELECT 1 FROM recipe_categories
          GROUP BY lower(btrim(name)) HAVING count(*) > 1) g;
    IF groups > 0 THEN
        RAISE NOTICE 'k1692: склеиваю % групп категорий (дубли по регистру/пробелам)', groups;
    END IF;
END $k1692$;

-- 2. Merge: рецепты и легаси-зеркало на канон, затем удаление дублей.
--    Канон группы: самое частое написание, при равенстве — минимальный id.
WITH grouped AS (
    SELECT id, lower(btrim(name)) AS key, btrim(name) AS spelling
    FROM recipe_categories
    WHERE lower(btrim(name)) IN (
        SELECT lower(btrim(name)) FROM recipe_categories
        GROUP BY lower(btrim(name)) HAVING count(*) > 1)
), ranked AS (
    SELECT g.id, g.key, g.spelling,
           row_number() OVER (
               PARTITION BY g.key
               ORDER BY (SELECT count(*) FROM grouped x
                         WHERE x.key = g.key AND x.spelling = g.spelling) DESC,
                        g.id
           ) AS rn
    FROM grouped g
), canon AS (
    SELECT key, spelling, id FROM ranked WHERE rn = 1
), merged AS (
    SELECT r.id AS duplicate_id, c.id AS canon_id, c.spelling AS canon_name
    FROM ranked r JOIN canon c ON c.key = r.key
    WHERE r.id <> c.id
), update_recipes AS (
    -- Один UPDATE и на связь, и на легаси-зеркало: два отдельных CTE не работают —
    -- второй видел бы снимок ДО первого (data-modifying CTE не видят друг друга) и
    -- не нашёл бы уже переехавшую строку, оставив category_id на удаляемой категории.
    UPDATE recipes rec
    SET category_id = m.canon_id,
        category = CASE
                       WHEN rec.category IS NULL OR btrim(rec.category) = '' THEN rec.category
                       ELSE m.canon_name
                   END
    FROM merged m
    WHERE rec.category_id = m.duplicate_id
    RETURNING rec.id
)
DELETE FROM recipe_categories rc
USING merged m
WHERE rc.id = m.duplicate_id;

-- 3. Ключ схемы: тот же нормализованный ключ, что у склейки и бэкфилла V51.
--    uq_recipe_categories_name_lower (V51) — только lower(name): «ВЫПЕЧКА» и
--    «выпечка » для него разные записи. Нормированный ключ закрывает и пробелы.
CREATE UNIQUE INDEX IF NOT EXISTS uq_recipe_categories_name_norm
    ON recipe_categories (lower(btrim(name)));

-- 4. slug = lower(btrim(name)): так пишут и сервис, и бэкфилл V51.
UPDATE recipe_categories
SET slug = lower(btrim(name))
WHERE slug IS DISTINCT FROM lower(btrim(name));
