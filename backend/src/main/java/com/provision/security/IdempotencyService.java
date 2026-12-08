package com.provision.security;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

/**
 * k939: хранилище ключей идемпотентности (таблица {@code idempotency_keys}).
 *
 * <p>Почему БД, а не in-memory кэш: повтор приходит и после рестарта пода, а
 * уникальный PRIMARY KEY даёт атомарный захват без распределённых блокировок —
 * {@code INSERT ... ON CONFLICT DO NOTHING} выигрывает ровно один запрос.</p>
 *
 * <p>Строка живёт TTL (по умолчанию 24 ч); просроченные удаляются лениво при
 * следующем захвате, отдельный планировщик не нужен (таблица маленькая).</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class IdempotencyService {

    private final JdbcTemplate jdbc;

    /** Сохранённый ответ: ровно то, что надо отдать повтору. */
    public record Stored(int status, String body, String contentType, OffsetDateTime expiresAt) {
        public boolean isExpired() {
            return expiresAt.isBefore(OffsetDateTime.now());
        }
    }

    /**
     * Попытка захватить ключ. true — этот запрос первый и должен выполнить операцию;
     * false — ключ уже занят (результат или параллельное выполнение).
     */
    public boolean tryClaim(String key, Long userId, String method, String path, Duration ttl) {
        deleteExpired();
        int inserted = jdbc.update("""
                INSERT INTO idempotency_keys (key, user_id, method, path, expires_at)
                VALUES (?, ?, ?, ?, now() + (? || ' milliseconds')::interval)
                ON CONFLICT (key) DO NOTHING
                """, key, userId, method, path, ttl.toMillis());
        return inserted == 1;
    }

    /** Записать результат захваченного ключа (вызывается после выполнения операции). */
    public void complete(String key, int status, String body, String contentType) {
        jdbc.update("""
                UPDATE idempotency_keys
                   SET status = ?, response_body = ?, content_type = ?
                 WHERE key = ?
                """, status, body, contentType, key);
    }

    /**
     * Снять захват при ошибке (5xx/не-2xx): повтор должен иметь возможность
     * выполнить операцию заново, иначе одна ошибка «залипнет» на весь TTL.
     */
    public void release(String key) {
        jdbc.update("DELETE FROM idempotency_keys WHERE key = ? AND status IS NULL", key);
    }

    public Optional<Stored> find(String key) {
        List<Stored> rows = jdbc.query("""
                SELECT status, response_body, content_type, expires_at
                  FROM idempotency_keys
                 WHERE key = ?
                """, (rs, i) -> {
            int status = rs.getInt("status");
            boolean wasNull = rs.wasNull();
            return new Stored(wasNull ? -1 : status, rs.getString("response_body"),
                    rs.getString("content_type"), rs.getObject("expires_at", OffsetDateTime.class));
        }, key);
        return rows.stream().findFirst();
    }

    /** user/method/path захвата — для проверки, что ключ не переиспользован на другом запросе. */
    public Optional<Claim> findClaim(String key) {
        List<Claim> rows = jdbc.query("""
                SELECT user_id, method, path FROM idempotency_keys WHERE key = ?
                """, (rs, i) -> new Claim(rs.getLong("user_id"), rs.getString("method"),
                rs.getString("path")), key);
        return rows.stream().findFirst();
    }

    public record Claim(Long userId, String method, String path) {}

    private void deleteExpired() {
        int deleted = jdbc.update("DELETE FROM idempotency_keys WHERE expires_at < now()");
        if (deleted > 0) {
            log.debug("Idempotency: удалено просроченных ключей {}", deleted);
        }
    }
}
