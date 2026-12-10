-- k1679 (10.12.2026): «общая сумма чека» — сохраняемый факт похода, а не локальный
-- стейт экрана. Владелец: «ввожу общий оверрайд в чеки, а в итогах он не учитывается».
--
-- Семантика: если значение задано — оно главный факт закупки (moneyTotals.total),
-- быстрые чеки по позициям остаются детализацией и НЕ суммируются с ним.
-- NULL = режима общей суммы нет, считаем по позициям.
--
-- Безопасность: ADD COLUMN без NOT NULL/DEFAULT — мгновенная операция без переписывания
-- таблицы и без блокировки записи на боевой БД.
-- rollback: ALTER TABLE trips DROP COLUMN IF EXISTS checks_grand_total;

ALTER TABLE trips
    ADD COLUMN IF NOT EXISTS checks_grand_total NUMERIC(14, 2);

COMMENT ON COLUMN trips.checks_grand_total IS
    'k1679: общая сумма чека (₽), главнее построчных price-overrides; NULL = по позициям';
