-- k939: серверная идемпотентность mutation по заголовку Idempotency-Key.
--
-- Зачем таблица, а не кэш в памяти: повтор приходит не только от одного клиента в
-- пределах сессии, но и после перезапуска пода/рестарта контейнера; ответ должен
-- пережить рестарт. Плюс уникальный PRIMARY KEY (key) бесплатно даёт атомарный
-- «захват» — конкурентный повтор не выполнит операцию дважды.
--
-- response_body TEXT, а не JSONB: ответы бывают 204 (пустое тело) и не-JSON
-- (CSV-выгрузка/текст); JSONB заставил бы хранить маркер и content_type отдельно
-- для каждого случая. Формат тела фиксируется в content_type и отдаётся как есть.
--
-- rollback: DROP TABLE idempotency_keys;

CREATE TABLE IF NOT EXISTS idempotency_keys (
    key          VARCHAR(128) PRIMARY KEY,
    user_id      BIGINT       NOT NULL,
    method       VARCHAR(10)  NOT NULL,
    path         VARCHAR(1024) NOT NULL,
    -- NULL = запрос ещё выполняется (захват есть, результата нет).
    status       INTEGER,
    response_body TEXT,
    content_type VARCHAR(255),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ  NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires_at
    ON idempotency_keys (expires_at);
