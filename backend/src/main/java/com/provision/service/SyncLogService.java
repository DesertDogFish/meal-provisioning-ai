package com.provision.service;

import com.provision.dto.sync.SyncKpiResponse;
import com.provision.dto.sync.SyncLogResponse;
import com.provision.dto.PageResponse;
import com.provision.entity.SyncLog;
import com.provision.exception.NotFoundException;
import com.provision.repository.SyncLogRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.criteria.Predicate;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class SyncLogService {

    // FIX (P1, аудит): раньше метод markRunningAsFailedOnStartup существовал, но не вызывался
    // нигде — зависшие SYNC-логи вечно оставались в статусе RUNNING после рестарта.
    // Привязка к ApplicationReadyEvent гарантирует выполнение при каждом старте приложения.
    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        try {
            markRunningAsFailedOnStartup();
        } catch (Exception e) {
            // Не роняем старт приложения из-за гигиены логов синхронизаций.
            log.error("Failed to mark running syncs as failed on startup", e);
        }
    }


    private final SyncLogRepository syncLogRepository;

    @Transactional(readOnly = true)
    public PageResponse<SyncLogResponse> getSyncLogs(
            String provider,
            String type,
            String status,
            LocalDateTime from,
            LocalDateTime to,
            int page,
            int size
    ) {
        // Аудит 2026-12 (P1-3): журнал отдаётся страницами, как продукты.
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 200);
        Page<SyncLog> logs = syncLogRepository.findAll(
                filtersSpec(provider, type, status, from, to),
                PageRequest.of(safePage, safeSize));
        return PageResponse.of(
                logs.getContent().stream().map(this::toResponse).toList(),
                safePage,
                safeSize,
                logs.getTotalElements());
    }

    @Transactional(readOnly = true)
    public SyncLogResponse getSyncLog(Long id) {
        SyncLog syncLog = syncLogRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Sync log not found with id: " + id));
        return toResponse(syncLog);
    }

    // FIX (аудит 29.10.2026, подзадача 13, plans/done/2026-10-29-full-audit.md):
    // были удалены мёртвые startSync/completeSync/failSync — дубли жизненного цикла синка:
    //   • старт (проверка «уже бежит» + запись RUNNING) — единственная точка входа:
    //     IntegrationSyncLauncher.startSyncLog (в потоке запроса, 409 при конкурентном запуске);
    //   • финализация (SUCCESS/PARTIAL/FAILED из счётчиков + last_sync_at) — единственная
    //     точка: PriceSyncService.finalizeSyncLog (REQUIRES_NEW в фоне).
    // Локальный completeSync не знал про PARTIAL (контракт V25) и расходился с finalizeSyncLog.
    // Вызовов ни из кода, ни из контроллеров, ни из фронта не было (проверено grep 29.10.2026).

    // Намеренно БЕЗ @Transactional: каждая запись сохраняется отдельно, сбой одной
    // не мешает пометить остальные (старт приложения важнее атомарности).
    public void markRunningAsFailedOnStartup() {
        List<SyncLog> runningSyncs = syncLogRepository.findAllRunning();
        for (SyncLog syncLog : runningSyncs) {
            syncLog.setStatus("FAILED");
            syncLog.setFinishedAt(LocalDateTime.now());
            syncLog.setDetails(Map.of("fatalError", "Прерван перезапуском приложения"));
            syncLogRepository.save(syncLog);
            log.warn("Marked sync #{} as FAILED due to application restart", syncLog.getId());
        }
    }

    /**
     * Пометить запуск FAILED без изменения {@code last_sync_at} (синк не выполнялся).
     * Аудит 29.10.2026, подзадача 15: вызывается из IntegrationSyncLauncher.dispatch, когда
     * пул отклонил фоновую задачу (очередь полна) — журнал не должен оставаться в RUNNING.
     */
    @Transactional
    public void markRejected(Long syncLogId, String reason) {
        syncLogRepository.findById(syncLogId).ifPresentOrElse(syncLog -> {
            syncLog.setStatus("FAILED");
            syncLog.setFinishedAt(LocalDateTime.now());
            syncLog.setErrorCount(syncLog.getErrorCount() + 1);
            syncLog.setDetails(Map.of("fatalError", reason));
            syncLogRepository.save(syncLog);
            log.warn("Marked sync #{} as FAILED (rejected before execution): {}", syncLogId, reason);
        }, () -> log.warn("markRejected: SyncLog {} not found", syncLogId));
    }

    /**
     * Fix-12: фильтрация журнала синков через JPA Specification вместо JPQL
     * «(:param IS NULL OR col = :param)» — тот паттерн на Hibernate 6 +
     * PostgreSQL ронял оба эндпоинта (/admin/sync-logs и /kpi) в рантайме
     * (нетипизированные NULL-параметры). Здесь предикаты создаются только для
     * непустых фильтров — NULL-параметров в SQL не попадает вовсе.
     * Сортировка: свежие запуски сверху (startedAt DESC).
     */
    private static Specification<SyncLog> filtersSpec(String provider, String type, String status,
                                                      java.time.LocalDateTime from, java.time.LocalDateTime to) {
        return (root, query, cb) -> {
            List<Predicate> ps = new java.util.ArrayList<>();
            if (provider != null && !provider.isBlank()) {
                ps.add(cb.equal(root.get("provider"), provider));
            }
            if (type != null && !type.isBlank()) {
                ps.add(cb.equal(root.get("type"), type));
            }
            if (status != null && !status.isBlank()) {
                ps.add(cb.equal(root.get("status"), status));
            }
            if (from != null) {
                ps.add(cb.greaterThanOrEqualTo(root.get("startedAt"), from));
            }
            if (to != null) {
                ps.add(cb.lessThanOrEqualTo(root.get("startedAt"), to));
            }
            if (query != null) {
                // Стабильный порядок для страниц: startedAt часто совпадает.
                query.orderBy(cb.desc(root.get("startedAt")), cb.desc(root.get("id")));
            }
            return ps.isEmpty() ? cb.conjunction() : cb.and(ps.toArray(new Predicate[0]));
        };
    }

    @Transactional(readOnly = true)
    public SyncKpiResponse getKpi(String provider, Integer days) {
        LocalDateTime since = LocalDateTime.now().minusDays(days != null ? days : 7);

        // Аудит 2026-12 (P1-3): один агрегат в БД вместо findAll + stream по всем
        // сущностям (включая JSONB details). Пустой/пробельный провайдер = все.
        List<Object[]> rows = provider != null && !provider.isBlank()
                ? syncLogRepository.aggregateKpiByProviderSince(provider, since)
                : syncLogRepository.aggregateKpiSince(since);

        Object[] row = rows.isEmpty() ? new Object[] { 0L, 0L, 0L, 0L } : rows.get(0);
        long totalRuns = asLong(row[0]);
        long successfulRuns = asLong(row[1]);
        double successRate = totalRuns > 0 ? (double) successfulRuns / totalRuns * 100 : 0;

        return new SyncKpiResponse(totalRuns, successRate, asLong(row[2]), asLong(row[3]));
    }

    private static long asLong(Object value) {
        return value instanceof Number number ? number.longValue() : 0L;
    }

    private SyncLogResponse toResponse(SyncLog syncLog) {
        Double durationSeconds = null;
        if (syncLog.getFinishedAt() != null) {
            durationSeconds = (double) (syncLog.getFinishedAt().toEpochSecond(java.time.ZoneOffset.UTC) - 
                                       syncLog.getStartedAt().toEpochSecond(java.time.ZoneOffset.UTC));
        }

        SyncLogResponse.SyncDetails details = null;
        if (syncLog.getDetails() != null) {
            // Парсинг JSONB в структуру
            details = parseDetails(syncLog.getDetails());
        }

        return new SyncLogResponse(
                syncLog.getId(),
                syncLog.getProvider(),
                syncLog.getType(),
                syncLog.getStatus(),
                syncLog.getTriggeredBy(),
                syncLog.getTriggeredUser() != null ? syncLog.getTriggeredUser().getEmail() : null,
                syncLog.getStartedAt(),
                syncLog.getFinishedAt(),
                durationSeconds,
                syncLog.getCreatedCount(),
                syncLog.getUpdatedCount(),
                syncLog.getErrorCount(),
                details
        );
    }

    @SuppressWarnings("unchecked")
    private SyncLogResponse.SyncDetails parseDetails(Map<String, Object> detailsMap) {
        // FIX ("Не удалось загрузить журнал синков" сразу при открытии):
        // раньше здесь были слепые касты ((Integer) ...), ((Number) item.get("productId")).longValue(),
        // (Boolean) ... . Один неожиданный элемент в jsonb (item без productId -> NPE,
        // requestCount как Long/строка -> ClassCastException) ронял весь GET /admin/sync-logs в 500,
        // и страница не открывалась целиком. Теперь парсим defensively: битые поля => null,
        // битый элемент списка => skip + warning в лог.
        Integer requestCount = asInteger(detailsMap.get("requestCount"));

        List<Map<String, Object>> itemsList = (List<Map<String, Object>>) detailsMap.get("items");
        List<SyncLogResponse.SyncItem> items = null;
        if (itemsList != null) {
            items = new ArrayList<>();
            for (Map<String, Object> item : itemsList) {
                try {
                    Number productId = asNumber(item.get("productId"));
                    items.add(new SyncLogResponse.SyncItem(
                            productId != null ? productId.longValue() : null,
                            asString(item.get("productName")),
                            asString(item.get("externalCode")),
                            parseLocalDate(item.get("priceDate")),
                            asBigDecimal(item.get("oldPrice")),
                            asBigDecimal(item.get("newPrice")),
                            asString(item.get("action")),
                            asString(item.get("reason")),
                            asBoolean(item.get("anomaly"))
                    ));
                } catch (Exception e) {
                    log.warn("Skipping malformed sync log item: {}", e.getMessage());
                }
            }
        }

        List<Map<String, Object>> errorsList = (List<Map<String, Object>>) detailsMap.get("errors");
        List<SyncLogResponse.SyncError> errors = null;
        if (errorsList != null) {
            errors = new ArrayList<>();
            for (Map<String, Object> err : errorsList) {
                try {
                    errors.add(new SyncLogResponse.SyncError(
                            asString(err.get("externalCode")),
                            asString(err.get("message"))
                    ));
                } catch (Exception e) {
                    log.warn("Skipping malformed sync log error entry: {}", e.getMessage());
                }
            }
        }

        return new SyncLogResponse.SyncDetails(requestCount, items, errors,
                parseMirror(detailsMap.get("mirror")));
    }

    /** Блок локальной копии ЕМИСС: тот же defensive-подход, что и для items/errors. */
    @SuppressWarnings("unchecked")
    private static SyncLogResponse.Mirror parseMirror(Object raw) {
        if (!(raw instanceof Map<?, ?> map)) {
            return null;
        }
        try {
            Map<String, Object> m = (Map<String, Object>) map;
            return new SyncLogResponse.Mirror(
                    asString(m.get("regionCode")),
                    asInteger(m.get("catalogUpserted")),
                    asInteger(m.get("pricePoints")),
                    asInteger(m.get("pricesUpserted")),
                    asInteger(m.get("pricesDropped")),
                    asInteger(m.get("pricesDeleted")),
                    asInteger(m.get("yearFrom")),
                    asInteger(m.get("yearTo"))
            );
        } catch (Exception e) {
            log.warn("Skipping malformed sync log mirror block: {}", e.getMessage());
            return null;
        }
    }

    // --- defensive helpers для парсинга jsonb (см. FIX выше) ---
    private static String asString(Object v) {
        return v == null ? null : String.valueOf(v);
    }

    private static Number asNumber(Object v) {
        return v instanceof Number n ? n : null;
    }

    private static Integer asInteger(Object v) {
        if (v instanceof Number n) return n.intValue();
        if (v instanceof String s && !s.isBlank()) {
            try { return Integer.valueOf(s.trim()); } catch (NumberFormatException ignored) { }
        }
        return null;
    }

    private static Boolean asBoolean(Object v) {
        if (v instanceof Boolean b) return b;
        if (v instanceof String s) return Boolean.valueOf(s);
        return null;
    }

    private static BigDecimal asBigDecimal(Object v) {
        if (v == null) return null;
        if (v instanceof BigDecimal bd) return bd;
        if (v instanceof Number n) return new BigDecimal(n.toString());
        try { return new BigDecimal(v.toString().trim()); } catch (NumberFormatException e) { return null; }
    }

    private static LocalDate parseLocalDate(Object v) {
        if (v == null) return null;
        try { return LocalDate.parse(v.toString()); } catch (Exception e) { return null; }
    }
}
