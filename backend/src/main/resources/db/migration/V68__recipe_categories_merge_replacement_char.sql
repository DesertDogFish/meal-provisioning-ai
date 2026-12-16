-- k4245 (recipe-categories): склейка категории с U+FFFD ("U+FFFD U+FFFD упы") с каноном «СУПЫ».
--
-- Причина. Сид scripts/dish-library/recipes-batch9.json до k2140 содержал битую
-- кодировку в поле category (два U+FFFD + «упы»), импорт k2112 создал из неё отдельную
-- категорию и привязал к ней рецепт. Файл сида починен в b246abe9, но строки в БД
-- остались: GET /api/v1/recipe-categories отдавал категорию с U+FFFD рядом с «СУПЫ».
--
-- Что делает:
--   1) гарантирует канон «СУПЫ» (из сида V3/V18 он есть; в чужой БД может отсутствовать);
--   2) переводит рецепты битой категории на канон;
--   3) удаляет битую строку справочника;
--   4) чинит легаси-зеркало recipes.category у рецептов с U+FFFD;
--   5) предупреждает, если остались ДРУГИЕ категории с U+FFFD (их разбирать вручную).
--
-- rollback: не разворачивается (удалённая строка - дубль канона, её рецепты переехали);
-- до выкатки - бэкап.
-- rerun-safe: после первого прогона строк с U+FFFD не остаётся, все шаги - no-op.

-- 1. Канон. В обычной БД «СУПЫ» уже есть (сид V3/V18).
INSERT INTO recipe_categories (name, slug, sort_order)
SELECT 'СУПЫ', 'супы', coalesce((SELECT max(sort_order) FROM recipe_categories), 0) + 10
WHERE NOT EXISTS (
    SELECT 1 FROM recipe_categories WHERE lower(btrim(name)) = 'супы'
);

-- 2. Рецепты битой категории - на канон. Отдельным стейтментом ДО удаления:
--    data-modifying CTE под DELETE не гарантирует порядок (урок V60).
UPDATE recipes r
SET category_id = canon.id
FROM recipe_categories broken
JOIN recipe_categories canon ON lower(btrim(canon.name)) = 'супы'
WHERE r.category_id = broken.id
  AND broken.name LIKE '%' || chr(65533) || '%'
  AND lower(btrim(broken.name)) = lower(btrim(chr(65533) || chr(65533) || 'упы'));

-- 3. Битая строка справочника - удалить.
DELETE FROM recipe_categories rc
WHERE rc.name LIKE '%' || chr(65533) || '%'
  AND lower(btrim(rc.name)) = lower(btrim(chr(65533) || chr(65533) || 'упы'));

-- 4. Легаси-зеркало = имя категории (инвариант V60) у рецептов с битым зеркалом.
UPDATE recipes r
SET category = c.name
FROM recipe_categories c
WHERE c.id = r.category_id
  AND r.category LIKE '%' || chr(65533) || '%';

-- 5. Другие битые имена не трогаем молча: они видны в логе миграции.
DO $k4245$
BEGIN
    IF EXISTS (SELECT 1 FROM recipe_categories WHERE name LIKE '%' || chr(65533) || '%') THEN
        RAISE WARNING 'k4245: остались категории с U+FFFD (разобрать вручную): %',
            (SELECT string_agg(id || '=' || name, ', ') FROM recipe_categories
             WHERE name LIKE '%' || chr(65533) || '%');
    END IF;
END $k4245$;
