package com.provision.exception;

/**
 * Step 4/5/6: клиент прислал If-Match с устаревшей версией объекта.
 * Отличается от {@code OptimisticLockingFailureException} (409, физическая гонка
 * между UPDATE): здесь конфликт логический — клиент читал данные раньше и шлёт
 * правку на основе устаревшей версии. Маппится в 412 VERSION_CONFLICT.
 */
public class VersionConflictException extends RuntimeException {

    private final long expected;
    private final long current;

    public VersionConflictException(long expected, long current) {
        super("VERSION_CONFLICT: версия устарела (ожидалась " + expected
                + ", сейчас " + current + "). Перечитайте данные и повторите правку.");
        this.expected = expected;
        this.current = current;
    }

    public long getExpected() {
        return expected;
    }

    public long getCurrent() {
        return current;
    }
}
