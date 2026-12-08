-- k694 (recipe-import-sources, остаток): картинка рецепта и источника.
--
-- Что храним: URL картинки (абсолютный или относительный к источнику). Файловое
-- хранилище (media_assets) — отдельная задача; здесь достаточно ссылки, чтобы
-- карточка блюда могла показать изображение, а импорт — не терять его.
--
-- rollback: ALTER TABLE recipes DROP COLUMN image_url;
--           ALTER TABLE staging_recipes DROP COLUMN image_url;

ALTER TABLE recipes ADD COLUMN IF NOT EXISTS image_url VARCHAR(2048);
ALTER TABLE staging_recipes ADD COLUMN IF NOT EXISTS image_url VARCHAR(2048);
