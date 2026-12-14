-- Задача product-nomenclature (tasks/product-nomenclature.md), подзадача 2:
-- бэкфилл веса штуки для PCS/PACK.
--
-- Демо-каталог k1688 (scripts/seed-mock-catalog.mjs) создал три позиции через
-- /admin/products без pieceWeightG: «Батон нарезной» (PCS), «Газ в баллоне» (PCS),
-- «Салфетки» (PACK). Без веса UnitOfMeasure.gramsPerOne() возвращает null, и
-- конвертация шт→граммы ломается молча. Здесь проставляем разумные значения по
-- факту каталога (хлеб — 400 г, как bread_white/Батон пшеничный; газовый баллон —
-- 350 г, как gas_canister; салфетки — 100 г, как napkins).
UPDATE ingredients
SET piece_weight_g = CASE name
        WHEN 'Батон нарезной' THEN 400
        WHEN 'Газ в баллоне'  THEN 350
        WHEN 'Салфетки'       THEN 100
    END,
    updated_at = CURRENT_TIMESTAMP
WHERE unit IN ('PCS', 'PACK')
  AND (piece_weight_g IS NULL OR piece_weight_g <= 0)
  AND name IN ('Батон нарезной', 'Газ в баллоне', 'Салфетки');

-- Страховка для любых прочих исторических PCS/PACK без веса: явный дефолт 100 г,
-- чтобы конвертация не осталась неизвестной; фактический вес человек поправит в карточке.
-- Повторный запуск ничего не меняет: строки с положительным весом не выбираются.
UPDATE ingredients
SET piece_weight_g = 100,
    updated_at = CURRENT_TIMESTAMP
WHERE unit IN ('PCS', 'PACK')
  AND (piece_weight_g IS NULL OR piece_weight_g <= 0);
