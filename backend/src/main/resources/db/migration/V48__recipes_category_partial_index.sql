-- Аудит 2026-12 (performance, P2-2): фильтр только по категории не мог
-- использовать композитный idx_recipes_meal_category (meal_type, category) —
-- нет ведущей колонки meal_type. Partial index только по глобальному каталогу:
-- trip-снапшоты в каталожных запросах не участвуют (r.tripId IS NULL).
CREATE INDEX IF NOT EXISTS idx_recipes_category ON recipes (category) WHERE trip_id IS NULL;
