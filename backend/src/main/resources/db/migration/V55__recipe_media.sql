-- Картинка блюда в БД (ADR 17, tasks/recipe-image-manual-url.md).
--
-- Байты хранятся в media_assets, recipes.image_url (V52) остаётся только источником
-- для сравнения URL: совпал -> no-op, изменился -> скачать и записать новый ассет.
-- recipe_categories.image_id НЕ трогаем: у категорий пока локальные SVG-заглушки.
--
-- Повторный прогон безопасен: IF NOT EXISTS / DO $$ с проверкой_constraint.
-- rollback: DROP INDEX IF EXISTS idx_recipes_image_asset_id;
--           ALTER TABLE recipes DROP COLUMN IF EXISTS image_asset_id;
--           DROP TABLE IF EXISTS media_assets;

CREATE TABLE IF NOT EXISTS media_assets (
    id BIGSERIAL PRIMARY KEY,
    sha256 VARCHAR(64) NOT NULL UNIQUE,
    mime VARCHAR(64) NOT NULL,
    bytes BYTEA NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    source_url VARCHAR(2048),
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

ALTER TABLE recipes ADD COLUMN IF NOT EXISTS image_asset_id BIGINT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_recipes_image_asset' AND conrelid = 'recipes'::regclass
    ) THEN
        ALTER TABLE recipes
            ADD CONSTRAINT fk_recipes_image_asset
            FOREIGN KEY (image_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_recipes_image_asset_id
    ON recipes (image_asset_id) WHERE image_asset_id IS NOT NULL;
