package com.provision;

/**
 * k765: до миграции здесь регистрировался Jackson 2 {@code ObjectMapper} — Spring Boot 4
 * авто-конфигурировал только Jackson 3, и тестам нужен был бин Jackson 2.
 *
 * <p>После перехода main и тестов на {@code tools.jackson.*} отдельный бин не нужен:
 * Boot 4.2 сам создаёт {@code JsonMapper} (он же {@code tools.jackson.databind.ObjectMapper}),
 * и все тесты инжектят его. Класс оставлен пустым, чтобы не менять component scan;
 * удалить файл целиком — при следующей уборке (в этой среде удаление файла заблокировано).</p>
 */
final class TestJacksonConfig {

    private TestJacksonConfig() {
    }
}
