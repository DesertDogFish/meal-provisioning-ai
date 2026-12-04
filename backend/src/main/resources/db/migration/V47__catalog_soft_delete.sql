-- Задача offline-first-mobile, подзадача 2: контракт дельта-синхронизации каталога.
--
-- Зачем soft-delete. Дельта «что изменилось с версии N» не может сообщить об
-- УДАЛЕНИИ, если строка просто исчезла: клиент не отличит «удалено на сервере»
-- от «ещё не скачали». Он будет держать удалённый продукт в офлайн-кэше вечно.
-- Поэтому удаление = пометка deleted_at, а полная чистка — отдельной задачей.
--
-- Почему это не ломает существующие запросы: deleted_at проставляется только
-- новым кодом удаления; текущие DELETE в ProductService/RecipeService пока
-- работают как раньше. Таблица остаётся совместимой, а дельта уже корректна.

ALTER TABLE recipes
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;

ALTER TABLE ingredients
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;

-- Дельта выбирает «изменено с версии X» по updated_at; без индекса это
-- seq scan на каждый синк клиента.
CREATE INDEX IF NOT EXISTS idx_recipes_updated_at ON recipes (updated_at);
CREATE INDEX IF NOT EXISTS idx_ingredients_updated_at ON ingredients (updated_at);

COMMENT ON COLUMN recipes.deleted_at IS
    'Soft-delete для дельта-синхронизации каталога (offline-first-mobile п.2). NULL = запись жива.';
COMMENT ON COLUMN ingredients.deleted_at IS
    'Soft-delete для дельта-синхронизации каталога (offline-first-mobile п.2). NULL = запись жива.';
