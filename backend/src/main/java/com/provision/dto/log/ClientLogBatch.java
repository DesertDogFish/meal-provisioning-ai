package com.provision.dto.log;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;

/**
 * Пачка логов фронтенда: не больше 50 записей за запрос, поля ограничены по
 * длине, чтобы открытый клиентский лог не стал каналом для мусора.
 */
public record ClientLogBatch(
    @NotNull
    @Size(max = 50)
    @Valid
    List<ClientLogEntry> entries
) {
    public record ClientLogEntry(
        @Size(max = 40)
        String ts,
        @NotBlank
        @Pattern(regexp = "debug|info|warn|error")
        String level,
        @NotBlank
        @Size(max = 2000)
        String message,
        @Size(max = 20)
        Map<String, String> context,
        @Valid
        ClientLogError error
    ) {}

    public record ClientLogError(
        @Size(max = 120)
        String name,
        @Size(max = 2000)
        String message,
        @Size(max = 4000)
        String stack
    ) {}
}
