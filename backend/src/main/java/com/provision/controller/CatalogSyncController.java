package com.provision.controller;

import com.provision.dto.catalog.CatalogSyncDtos.CatalogChanges;
import com.provision.dto.catalog.CatalogSyncDtos.CatalogVersion;
import com.provision.service.CatalogSyncService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/**
 * REST дельта-синхронизации каталога.
 *
 * <p>Доступ: любой аутентифицированный пользователь, а НЕ только админ: каталог
 * рецептов и продуктов — общий справочник, нужный мобильному клиенту на каждом запуске.
 */
@RestController
@RequestMapping("/api/v1/catalog")
@RequiredArgsConstructor
public class CatalogSyncController {

    private final CatalogSyncService catalogSyncService;

    /**
     * Лёгкий запрос версии: клиент делает его на каждом старте и, если версия
     * совпала с локальной, не качает ничего.
     */
    @GetMapping("/version")
    public CatalogVersion version() {
        return catalogSyncService.currentVersion();
    }

    /**
     * Дельта после версии {@code since}. Без параметра — полная выдача
     * (первичная загрузка на новом устройстве).
     */
    @GetMapping("/changes")
    public CatalogChanges changes(@RequestParam(required = false) String since) {
        return catalogSyncService.changes(since);
    }
}
