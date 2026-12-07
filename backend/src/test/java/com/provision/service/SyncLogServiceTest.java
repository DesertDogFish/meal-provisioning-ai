package com.provision.service;

import com.provision.dto.sync.SyncKpiResponse;
import com.provision.repository.SyncLogRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Аудит 2026-12 (P1-3): KPI журнала синков считается одним агрегатом в БД
 * (без загрузки всех SyncLog и их JSONB details в память).
 */
class SyncLogServiceTest {

    private final SyncLogRepository repository = mock(SyncLogRepository.class);
    private final SyncLogService service = new SyncLogService(repository);

    @Test
    @DisplayName("KPI по провайдеру: агрегат и процент успеха")
    void kpiByProvider() {
        when(repository.aggregateKpiByProviderSince(eq("EMIS"), any()))
                .thenReturn(List.<Object[]>of(new Object[] { 4L, 3L, 10L, 2L }));

        SyncKpiResponse kpi = service.getKpi("EMIS", 7);

        assertThat(kpi.totalRuns()).isEqualTo(4);
        assertThat(kpi.successRate()).isEqualTo(75.0);
        assertThat(kpi.totalUpdated()).isEqualTo(10);
        assertThat(kpi.totalErrors()).isEqualTo(2);
        verify(repository).aggregateKpiByProviderSince(eq("EMIS"), any());
    }

    @Test
    @DisplayName("пустой/пробельный провайдер → агрегат по всем логам")
    void kpiAllProviders() {
        when(repository.aggregateKpiSince(any()))
                .thenReturn(List.<Object[]>of(new Object[] { 0L, 0L, 0L, 0L }));

        SyncKpiResponse kpi = service.getKpi("  ", 7);

        assertThat(kpi.totalRuns()).isZero();
        assertThat(kpi.successRate()).isZero();
        verify(repository).aggregateKpiSince(any());
    }

    @Test
    @DisplayName("пустой результат агрегата → нули без NPE")
    void kpiDefensive() {
        when(repository.aggregateKpiSince(any(LocalDateTime.class)))
                .thenReturn(List.<Object[]>of());

        SyncKpiResponse kpi = service.getKpi(null, 7);

        assertThat(kpi.totalRuns()).isZero();
        assertThat(kpi.successRate()).isZero();
        assertThat(kpi.totalUpdated()).isZero();
        assertThat(kpi.totalErrors()).isZero();
    }
}
