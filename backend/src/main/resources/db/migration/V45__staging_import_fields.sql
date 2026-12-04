-- Задача recipe-import-sources, подзадача 2: staging под импорт рецептов.
--
-- Что уже было в staging_recipes (V-серия): source, raw_payload, status,
-- suggested_name, suggested_meal_type, suggested_ingredients, reviewed_at/by,
-- rejection_reason, created_at. Номер миграции V41/V42 из задачи заняты
-- (V41 — текст рецепта, V42 — ingredient_mapping), V44 занят синонимами,
-- поэтому импорт получает первый свободный номер.
--
-- ЗАЧЕМ новые поля. Текущая схема знает «откуда пришло» (source), но не знает
-- КОНКРЕТНОГО адреса, ВРЕМЕНИ и СТАДИИ обработки. Без этого:
--   - нельзя показать «Источник: eda.ru» со ссылкой (п.9 задачи, требование
--     атрибуции из раздела B);
--   - нельзя понять, почему строка висит: не скачалась (failed) или скачалась,
--     но не разобрана (pending);
--   - нельзя перепарсить из raw_payload после починки парсера, не зная, когда
--     конвейер её трогал.

-- ---------- источник и происхождение ----------

ALTER TABLE staging_recipes
    ADD COLUMN IF NOT EXISTS source_id VARCHAR(64),
    ADD COLUMN IF NOT EXISTS source_url VARCHAR(2048),
    ADD COLUMN IF NOT EXISTS source_name VARCHAR(255);

COMMENT ON COLUMN staging_recipes.source_id IS
    'Идентификатор импортёра: jsonld:eda.ru, csv, themealdb (recipe-import-sources).';
COMMENT ON COLUMN staging_recipes.source_url IS
    'Адрес оригинала. Обязателен для атрибуции в UI (раздел B задачи).';
COMMENT ON COLUMN staging_recipes.source_name IS
    'Человеческое имя источника для карточки: «eda.ru».';

-- Один и тот же URL не должен импортироваться дважды: повторная скачка того же
-- рецепта иначе плодит дубли в тамбуре, которые админ будет отклонять руками.
-- Индекс частичный: у ручных записей URL нет (NULL), и они не конфликтуют.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_staging_recipes_source_url
    ON staging_recipes (source_url)
    WHERE source_url IS NOT NULL;

-- ---------- стадия конвейера ----------

ALTER TABLE staging_recipes
    ADD COLUMN IF NOT EXISTS import_status VARCHAR(20) NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS imported_at TIMESTAMP,
    ADD COLUMN IF NOT EXISTS parse_warnings JSONB,
    ADD COLUMN IF NOT EXISTS steps TEXT;

COMMENT ON COLUMN staging_recipes.import_status IS
    'pending — скачано и ждёт разбора; mapped — ингредиенты сматчены; failed — импорт не удался.';
COMMENT ON COLUMN staging_recipes.parse_warnings IS
    'JSON-массив предупреждений разбора: что не сматчилось и почему. Пусто ≠ ошибка.';
COMMENT ON COLUMN staging_recipes.steps IS
    'Текст шагов рецепта из источника (структурный, не копия чужой страницы).';

-- Статус — ограниченный набор, чтобы опечатка в коде не создала «новую стадию».
ALTER TABLE staging_recipes
    DROP CONSTRAINT IF EXISTS staging_recipes_import_status_check;
ALTER TABLE staging_recipes
    ADD CONSTRAINT staging_recipes_import_status_check
    CHECK (import_status IN ('pending', 'mapped', 'failed'));

-- Конвейер выбирает «что разобрать дальше» именно по этой паре.
CREATE INDEX IF NOT EXISTS idx_staging_recipes_import_status
    ON staging_recipes (import_status, created_at DESC);

-- ---------- источник ROSSTAT не подходит для рецептов ----------
--
-- В check-констрейнте source разрешены MANUAL/ROSSTAT/API/AI. Для импорта
-- рецептов нужен свой вид, иначе всё придётся писать как API и терять
-- различие «из API» vs «скачано со страницы». Старое ограничение заменяем,
-- сохранив все прежние значения (ничего не ломаем).
ALTER TABLE staging_recipes
    DROP CONSTRAINT IF EXISTS staging_recipes_source_check;
ALTER TABLE staging_recipes
    ADD CONSTRAINT staging_recipes_source_check
    CHECK (source IN ('MANUAL', 'ROSSTAT', 'API', 'AI', 'IMPORT'));
