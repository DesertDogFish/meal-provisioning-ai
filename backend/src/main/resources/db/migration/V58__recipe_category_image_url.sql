-- k1691 (recipe-categories-marketplace, срез 1): картинка категории блюд.
--
-- Что храним: URL картинки категории (абсолютный или относительный). Нужен, чтобы
-- плитка категории в витрине каталога имела «лицо». По образцу V52 у recipes:
-- image_id (под будущую media_assets) НЕ трогаем, файловое хранилище — отдельная задача.
--
-- NULL = картинки нет, клиент рисует fallback (иконка/подпись), а не битую картинку.
--
-- rollback: ALTER TABLE recipe_categories DROP COLUMN image_url;
--
-- rerun-safe: IF NOT EXISTS.

ALTER TABLE recipe_categories ADD COLUMN IF NOT EXISTS image_url VARCHAR(512);
