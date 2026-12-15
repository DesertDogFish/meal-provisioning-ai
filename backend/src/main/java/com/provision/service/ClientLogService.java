package com.provision.service;

import com.provision.dto.log.ClientLogBatch;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.stream.Collectors;

/**
 * Приём логов фронтенда: пишет их в серверный лог теми же уровнями. Ничего не
 * хранит в БД - задача логов в том, чтобы агент читал `tmp/backend.log` и видел
 * клиентский сценарий рядом с серверными строками (correlationId уже в MDC от
 * TraceIdFilter).
 */
@Service
public class ClientLogService {

    private static final Logger log = LoggerFactory.getLogger("com.provision.client");
    private static final int MAX_VALUE = 500;

    public void ingest(ClientLogBatch batch) {
        if (batch == null || batch.entries() == null) {
            return;
        }
        for (ClientLogBatch.ClientLogEntry entry : batch.entries()) {
            String message = sanitize(entry.message());
            String context = contextOf(entry.context());
            String error = entry.error() == null
                    ? ""
                    : " | " + sanitize(entry.error().name()) + ": " + sanitize(entry.error().message());
            switch (entry.level()) {
                case "error" -> log.error("[client] {} {}{}", message, context, error);
                case "warn" -> log.warn("[client] {} {}{}", message, context, error);
                case "info" -> log.info("[client] {} {}{}", message, context, error);
                default -> log.debug("[client] {} {}{}", message, context, error);
            }
        }
    }

    private static String contextOf(Map<String, String> context) {
        if (context == null || context.isEmpty()) {
            return "";
        }
        return context.entrySet().stream()
                .map((e) -> sanitize(e.getKey()) + "=" + sanitize(e.getValue()))
                .collect(Collectors.joining(" ", "{", "}"));
    }

    /** Log-injection: без переводов строк и с ограниченной длиной. */
    private static String sanitize(String value) {
        if (value == null) {
            return "";
        }
        String flat = value.replace('\r', ' ').replace('\n', ' ');
        return flat.length() > MAX_VALUE ? flat.substring(0, MAX_VALUE) + "…" : flat;
    }
}
