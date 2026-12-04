-- Задача recipe-import-sources, подзадача 9: атрибуция импортированных рецептов.
--
-- Требование раздела B: «Храним не копию, а структуру... + обязательная ссылка
-- source_url на оригинал. Атрибуция в UI: источник и ссылка».
--
-- Без этих полей атрибуция невозможна: в тамбуре (staging_recipes) адрес есть,
-- но после approve он теряется — рецепт попадает в каталог безымянным, и
-- доказать происхождение нельзя. Это не «поле на будущее», а выполнение
-- условия, на котором держится правовая сторона импорта.

ALTER TABLE recipes
    ADD COLUMN IF NOT EXISTS source_url VARCHAR(2048),
    ADD COLUMN IF NOT EXISTS source_name VARCHAR(255);

COMMENT ON COLUMN recipes.source_url IS
    'Адрес оригинала для импортированного рецепта. NULL у собственных рецептов.';
COMMENT ON COLUMN recipes.source_name IS
    'Домен/имя источника для подписи в карточке: «eda.ru».';

-- Поиск «что пришло из этого источника» для отчётов и отзыва импорта.
CREATE INDEX IF NOT EXISTS idx_recipes_source_name
    ON recipes (source_name)
    WHERE source_name IS NOT NULL;

-- ---------- source = IMPORT ----------
--
-- V45 добавила IMPORT в staging_recipes, но в recipes своё ограничение со
-- старым списком. Поймано прогоном PL-06: approve импортированного рецепта
-- падал бы с DataIntegrityViolation уже в бою. Прежние значения сохраняем.
ALTER TABLE recipes
    DROP CONSTRAINT IF EXISTS recipes_source_check;
ALTER TABLE recipes
    ADD CONSTRAINT recipes_source_check
    CHECK (source IN ('MANUAL', 'ROSSTAT', 'API', 'AI', 'IMPORT'));
