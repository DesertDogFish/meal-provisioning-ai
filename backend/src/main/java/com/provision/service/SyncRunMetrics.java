package com.provision.service;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;

import java.time.Duration;

/**
 * Метрики одного запуска синка: {@code emis.sync.runs{provider,status}},
 * {@code emis.sync.duration{provider}}, {@code emis.sync.items{provider,outcome}}.
 *
 * <p>Реестр может быть {@code null} в unit-тестах — запись тогда пропускается.
 */
class SyncRunMetrics {

    private final MeterRegistry meterRegistry;

    SyncRunMetrics(MeterRegistry meterRegistry) {
        this.meterRegistry = meterRegistry;
    }

    void record(String providerCode, String status, Duration duration,
                int created, int updated, int errors) {
        if (meterRegistry == null) {
            return;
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
