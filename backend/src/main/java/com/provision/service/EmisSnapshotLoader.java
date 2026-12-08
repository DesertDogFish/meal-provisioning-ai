package com.provision.service;

import com.provision.integration.EmisDataSource;
import com.provision.integration.EmisSnapshot;
import lombok.extern.slf4j.Slf4j;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Получение слепка ЕМИСС для синка (R8: вынесено из {@link PriceSyncService}).
 *
 * <p>Два пути к одному типу: скачать с портала ({@link EmisDataSource#downloadSnapshot()})
 * или разобрать файл, который админ загрузил сам ({@link EmisDataSource#parseSnapshot}).
 * Файл читается потоком с диска — в heap он не копируется (AU-05).</p>
 *
 * <p>Сеть и разбор — вне транзакции БД: тяжёлый HTTP не должен держать соединение пула.</p>
 */
@Slf4j
class EmisSnapshotLoader {

    private final Map<String, EmisDataSource> sources = new HashMap<>();

    EmisSnapshotLoader(List<EmisDataSource> sourceList) {
        for (EmisDataSource source : sourceList) {
            this.sources.put(source.code(), source);
        }
    }

    /**
     * Слепок для провайдера: файл (если передан) или свежая выгрузка с портала.
     *
     * @param providerCode код провайдера (= {@code integrations.provider}, например ROSSTAT)
     * @param payloadFile  путь к файлу выгрузки; {@code null} — скачивать с портала
     * @param fileName     исходное имя файла (для сообщений и {@code details.mirror})
     */
    EmisSnapshot load(String providerCode, Path payloadFile, String fileName) throws IOException {
        EmisDataSource source = sources.get(providerCode);
        if (source == null) {
            throw new IllegalStateException("Нет источника данных ЕМИСС с кодом " + providerCode
                    + " (доступны: " + sources.keySet() + ")");
        }
        if (payloadFile == null) {
            return source.downloadSnapshot();
        }
        // AU-05: читаем потоком с диска, в heap файл не копируется.
        long size = Files.size(payloadFile);
        try (InputStream in = new BufferedInputStream(Files.newInputStream(payloadFile))) {
            return source.parseSnapshot(in, size, fileName);
        }
    }
}
