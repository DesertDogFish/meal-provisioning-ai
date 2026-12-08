package com.provision.service;

import com.provision.dto.integration.IntegrationDto;
import com.provision.dto.integration.SyncLogDto;
import com.provision.entity.Integration;
import com.provision.entity.SyncLog;
import com.provision.exception.NotFoundException;
import com.provision.integration.ConnectionStatus;
import com.provision.integration.PriceProvider;
import com.provision.repository.IntegrationRepository;
import com.provision.repository.SyncLogRepository;
import com.provision.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Карточка интеграции и чтение журнала синхронизаций.
 *
 * <p>Ответственность сужена намеренно: здесь только подключение/отключение провайдера,
 * чтение журнала и делегирование запуска синка. Ручной привязки товаров здесь больше нет —
 * продукт связывается с позицией локальной копии ЕМИСС в разделе «Продукты»
 * ({@code ingredients.emis_code}), а сам синк живёт в {@link PriceSyncService}.</p>
 *
 * <p>R8 (декомпозиция 08.12.2026): запуск синка, приём файла выгрузки и граница
 * {@code @Async} вынесены в {@link IntegrationSyncLauncher}; публичные методы ниже —
 * прежний API для контроллера и тестов.</p>
 */
@Service
@Slf4j
public class IntegrationService {

    private final Map<String, PriceProvider> providers;
    private final IntegrationRepository integrationRepository;
    private final SyncLogRepository syncLogRepository;
    /** Запуск синка, загрузка файла и {@code @Async}-граница — отдельный бин (R8). */
    private final IntegrationSyncLauncher syncLauncher;

    /** Конструктор для unit-тестов: launcher собирается на месте (без self-провайдера). */
    public IntegrationService(List<PriceProvider> providerList,
                              IntegrationRepository integrationRepository,
                              SyncLogRepository syncLogRepository,
                              UserRepository userRepository,
                              PriceSyncService priceSyncService,
                              SyncLogService syncLogService) {
        this(providerList, integrationRepository, syncLogRepository,
                new IntegrationSyncLauncher(providerList, integrationRepository, syncLogRepository,
                        userRepository, priceSyncService, syncLogService));
    }

    @Autowired
    public IntegrationService(List<PriceProvider> providerList,
                              IntegrationRepository integrationRepository,
                              SyncLogRepository syncLogRepository,
                              IntegrationSyncLauncher syncLauncher) {
        this.providers = new HashMap<>();
        for (PriceProvider provider : providerList) {
            this.providers.put(provider.code(), provider);
        }
        this.integrationRepository = integrationRepository;
        this.syncLogRepository = syncLogRepository;
        this.syncLauncher = syncLauncher;
        log.info("Loaded {} price providers: {}", providers.size(), providers.keySet());
    }

    @Transactional(readOnly = true)
    public List<IntegrationDto> getAllIntegrations() {
        return integrationRepository.findAll().stream()
                .map(this::toIntegrationDto)
                .toList();
    }

    @Transactional
    public IntegrationDto connect(String providerCode) {
        PriceProvider provider = providers.get(providerCode);
        if (provider == null) {
            throw new NotFoundException("Provider not found: " + providerCode);
        }

        ConnectionStatus status = provider.testConnection();

        Integration integration = integrationRepository.findByProvider(providerCode)
                .orElseGet(() -> Integration.builder()
                        .provider(providerCode)
                        .status("DISCONNECTED")
                        .build());

        integration.setStatus(status.available() ? "CONNECTED" : "ERROR");
        // FIX (баг «Ошибка: Connected successfully»): поле error_message семантически — текст
        // ошибки, и UI выводит его красным блоком на карточке интеграции, поэтому при
        // успешном подключении errorMessage должен быть очищен (null).
        integration.setErrorMessage(status.available() ? null : status.message());
        integration.setLastConnectedAt(status.available() ? LocalDateTime.now() : null);

        integration = integrationRepository.save(integration);
        log.info("Integration {} status: {}", providerCode, integration.getStatus());

        return toIntegrationDto(integration);
    }

    @Transactional
    public IntegrationDto disconnect(String providerCode) {
        Integration integration = integrationRepository.findByProvider(providerCode)
                .orElseThrow(() -> new NotFoundException("Integration not found: " + providerCode));

        integration.setStatus("DISCONNECTED");
        integration.setLastConnectedAt(null);
        integration.setErrorMessage(null);

        integration = integrationRepository.save(integration);
        log.info("Integration {} disconnected", providerCode);

        return toIntegrationDto(integration);
    }

    /** Запуск фонового синка (проверка «уже бежит» + 202-контракт) — см. {@link IntegrationSyncLauncher#startPriceSync}. */
    public SyncLog syncPrices(String providerCode, Long userId) {
        return syncLauncher.startPriceSync(providerCode, userId);
    }

    /** Приём файла выгрузки от админа — см. {@link IntegrationSyncLauncher#uploadSnapshot}. */
    public SyncLog uploadSnapshot(String providerCode, Long userId,
                                  Path payloadFile, long sizeBytes, String fileName) {
        return syncLauncher.uploadSnapshot(providerCode, userId, payloadFile, sizeBytes, fileName);
    }

    /** Guard «загрузку можно начинать» до чтения тела файла (AU-05) — см. {@link IntegrationSyncLauncher}. */
    public void assertUploadCanStart(String providerCode) {
        syncLauncher.assertUploadCanStart(providerCode);
    }

    @Transactional(readOnly = true)
    public List<SyncLogDto> getSyncLogs(String providerCode) {
        List<SyncLog> logs = providerCode != null
                ? syncLogRepository.findByProviderOrderByStartedAtDesc(providerCode)
                : syncLogRepository.findAllByOrderByStartedAtDesc();
        return logs.stream()
                .map(this::toSyncLogDto)
                .toList();
    }

    private IntegrationDto toIntegrationDto(Integration integration) {
        return new IntegrationDto(
                integration.getId(),
                integration.getProvider(),
                integration.getStatus(),
                integration.getBaseUrl(),
                integration.getLastConnectedAt(),
                integration.getLastSyncAt(),
                integration.getErrorMessage()
        );
    }

    private SyncLogDto toSyncLogDto(SyncLog syncLog) {
        return new SyncLogDto(
                syncLog.getId(),
                syncLog.getProvider(),
                syncLog.getType(),
                syncLog.getStatus(),
                syncLog.getStartedAt(),
                syncLog.getFinishedAt(),
                syncLog.getCreatedCount(),
                syncLog.getUpdatedCount(),
                syncLog.getErrorCount()
        );
    }
}
