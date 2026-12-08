-- k968: картинка продукта. По образцу recipes.image_url (V52).
--
-- В API и UI продукт называется «product», но физическая таблица — ingredients
-- (единая сущность для глобального каталога и trip-снепшотов). Колонку добавляем
-- именно туда, иначе картинка не доехала бы до снепшотов похода.
--
-- rollback: ALTER TABLE ingredients DROP COLUMN image_url;

ALTER TABLE ingredients ADD COLUMN IF NOT EXISTS image_url VARCHAR(2048);
