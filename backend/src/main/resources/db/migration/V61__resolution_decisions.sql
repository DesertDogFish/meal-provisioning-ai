-- k1697: решения админа по разбору названий (отклонить / отложить / «по вкусу»).
--
-- Зачем отдельная таблица, а не ingredient_mapping: это НЕ связь с продуктом.
-- Отклонённая связь не должна попадать в кэш маппинга (иначе следующий прогон
-- станет RESOLVED и связь применится молча), а отложенное название продукта
-- ещё не имеет. Хранить их в ingredient_mapping нельзя: ingredient_id NOT NULL.
--
-- Уникальность по (name_norm, decision), а не только name_norm: одно название
-- может быть одновременно отложено и помечено «по вкусу»; отклонение живёт
-- рядом и не затирает их.

CREATE TABLE IF NOT EXISTS ingredient_resolution_decision (
    id            BIGSERIAL PRIMARY KEY,
    name_norm     VARCHAR(255) NOT NULL,
    external_name VARCHAR(255) NOT NULL,
    decision      VARCHAR(16)  NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_resolution_decision_name_decision
    ON ingredient_resolution_decision (name_norm, decision);

CREATE INDEX IF NOT EXISTS idx_resolution_decision_decision
    ON ingredient_resolution_decision (decision);

COMMENT ON TABLE ingredient_resolution_decision IS
  'Решения админа по названиям разбора: REJECTED / DEFERRED / TASTE (k1697).';
COMMENT ON COLUMN ingredient_resolution_decision.decision IS
  'REJECTED — не предлагать связь снова; DEFERRED — отложено; TASTE — продукт нужен без граммов.';
