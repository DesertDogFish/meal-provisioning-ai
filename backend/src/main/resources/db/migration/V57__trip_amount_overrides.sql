-- k1681 (10.12.2026): «правка количества» в ② — переопределение рассчитанного
-- количества продукта в закупке (оверрайд «нужно»), отдельное от фактического
-- количества ③ (`checklist-actual-qty`) и от исключений.
--
-- Семантика: если строка есть — количество продукта в закупке/чеклисте/чеках/итоге
-- берётся из неё вместо расчётного (derived) количества всего похода; сброс —
-- DELETE строки («Сбросить к расчёту» в макете).
--
-- Безопасность: новая таблица, ALTER существующих нет; UNIQUE(trip_id, ingredient_id)
-- нужен для upsert'а. rollback: DROP TABLE IF EXISTS trip_amount_overrides;

CREATE TABLE IF NOT EXISTS trip_amount_overrides (
    id BIGSERIAL PRIMARY KEY,
    version BIGINT,
    trip_id BIGINT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
    ingredient_id BIGINT NOT NULL REFERENCES ingredients (id),
    amount NUMERIC(12, 3) NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT uq_trip_amount_overrides_trip_ingredient UNIQUE (trip_id, ingredient_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_amount_overrides_trip
    ON trip_amount_overrides (trip_id);

COMMENT ON TABLE trip_amount_overrides IS
    'k1681: оверрайд количества продукта в закупке похода (поверх derived-расчёта)';
