package com.provision.service;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;

import java.time.Duration;

/**
 * Метрики одного запуска синка (R8: вынесено из {@link PriceSyncService}; аудит 29.10.2026,
 * подзадача 18): {@code emis.sync.runs{provider,status}}, {@code emis.sync.duration{provider}},
 * {@code emis.sync.items{provider,outcome}}.
 *
 * <p>Реестр может быть {@code null} в unit-тестах — запись тогда просто пропускается.</p>
 */
class SyncRunMetrics {

    private final MeterRegistry meterRegistry;

    SyncRunMetrics(MeterRegistry meterRegistry) {
        this.meterRegistry = meterRegistry;
    }

    void record(String providerCode, String status, Duration duration,
                int created, int updated, int errors) {
        if (meterRegistry == null) {
            return; // unit-тесты без реестра
        }
        meterRegistry.counter("emis.sync.runs", "provider", providerCode, "status", status).increment();
        Timer.builder("emis.sync.duration")
                .tag("provider", providerCode)
                .register(meterRegistry)
                .record(duration);
        meterRegistry.counter("emis.sync.items", "provider", providerCode, "outcome", "created").increment(created);
        meterRegistry.counter("emis.sync.items", "provider", providerCode, "outcome", "updated").increment(updated);
        meterRegistry.counter("emis.sync.items", "provider", providerCode, "outcome", "error").increment(errors);
    }
}
