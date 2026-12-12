-- k1672: домашний режим - тип события. Старые походы остаются HIKE (default + backfill одним default).
ALTER TABLE trips ADD COLUMN kind VARCHAR(10) NOT NULL DEFAULT 'HIKE';
ALTER TABLE trips ADD CONSTRAINT trips_kind_check CHECK (kind IN ('HIKE', 'HOME'));
