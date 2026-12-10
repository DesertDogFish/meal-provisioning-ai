package com.provision.util;

import com.provision.exception.VersionConflictException;

/**
 * Step 4/5/6: разбор и проверка заголовка {@code If-Match} для оптимистичных
 * FULL-PUT/PATCH-операций досылки. Заголовок — числовая версия объекта, которую
 * клиент получил в последнем GET (pole version из CompositionResponse / version
 * в DTO чеклиста). Поддерживается также кавычная форма ETag ({@code "3"},
 * {@code W/"3"}), чтобы клиент мог скопировать значение как есть.
 */
public final class IfMatchVersion {

    private IfMatchVersion() {}

    /** Старый клиент без заголовка: обратная совместимость — проверки версии нет. */
    public static Long optional(String header) {
        if (header == null || header.isBlank()) return null;
        return require(header);
    }

    /** Требовать числовую версию: отсутствие/невалид → 400 через IllegalArgumentException. */
    public static long require(String header) {
        if (header == null || header.isBlank()) {
            throw new IllegalArgumentException("If-Match header is required: send the version from the last GET");
        }
        String value = header.trim();
        if (value.startsWith("W/")) {
            value = value.substring(2).trim();
        }
        if (value.length() >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
            value = value.substring(1, value.length() - 1);
        }
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("If-Match must be a numeric version: " + header);
        }
    }

    /** Сравнить ожидаемую версию с текущей; при расхождении — 412 VERSION_CONFLICT. */
    public static void verify(long expected, Long current) {
        long actual = current == null ? 0L : current;
        if (expected != actual) {
            throw new VersionConflictException(expected, actual);
        }
    }
}
