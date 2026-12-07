-- A1 (аудит 2026-12): soft-delete в JPA (Recipe/Ingredient, @SQLRestriction).
-- Уникальные ключи должны освобождаться у удалённых строк, иначе повторное
-- создание продукта с тем же code / name_norm+unit упадёт на старом unique.
ALTER TABLE ingredients DROP CONSTRAINT IF EXISTS ingredients_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_ingredients_code_alive
    ON ingredients (code) WHERE deleted_at IS NULL;

DROP INDEX IF EXISTS uniq_product_identity_global;
CREATE UNIQUE INDEX uniq_product_identity_global
    ON ingredients (name_norm, unit) WHERE trip_id IS NULL AND deleted_at IS NULL;
