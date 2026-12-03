-- Задача recipe-ingredient-resolution, подзадача 3.
--
-- Кэш «внешнее имя ингредиента → наш продукт». Нужен, чтобы повторный разбор
-- того же названия («3/4 стакана сахара» из 20 рецептов) был мгновенным и
-- не создавал дублей-близнецов.
--
-- source — откуда пришло имя: RECIPE_TEXT (из строки рецепта), IMPORT_JSONLD,
-- IMPORT_CSV, MANUAL. Разные источники могут по-разному писать одно и то же,
-- поэтому уникальность — по паре (source, name_norm), а не глобально.
--
-- confidence — уверенность матча (1.0 = точное совпадение). Для ручных решений
-- всегда 1.0: человек подтвердил.

CREATE TABLE IF NOT EXISTS ingredient_mapping (
    id            BIGSERIAL PRIMARY KEY,
    source        VARCHAR(32)  NOT NULL,
    external_name VARCHAR(255) NOT NULL,
    name_norm     VARCHAR(255) NOT NULL,
    ingredient_id BIGINT       NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
    confidence    NUMERIC(3,2) NOT NULL DEFAULT 1.00,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Повторный разбор того же имени в рамках источника — одна запись.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_ingredient_mapping_source_name
    ON ingredient_mapping (source, name_norm);

-- Поиск «какие имена указывают на этот продукт» (переименование/удаление продукта).
CREATE INDEX IF NOT EXISTS idx_ingredient_mapping_ingredient
    ON ingredient_mapping (ingredient_id);

COMMENT ON TABLE ingredient_mapping IS
  'Кэш сопоставления внешних названий ингредиентов на продукты (recipe-ingredient-resolution).';
COMMENT ON COLUMN ingredient_mapping.confidence IS
  'Уверенность матча 0..1; 1.0 для точного совпадения и ручных подтверждений.';
