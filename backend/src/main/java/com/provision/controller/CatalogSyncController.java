package com.provision.controller;

import com.provision.dto.catalog.CatalogSyncDtos.CatalogChanges;
import com.provision.dto.catalog.CatalogSyncDtos.CatalogVersion;
import com.provision.service.CatalogSyncService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/**
 * Задача offline-first-mobile, подзадача 2: REST дельта-синхронизации каталога.
 *
 * Доступ: любой аутентифицированный пользователь, а НЕ только админ.
 * Каталог рецептов и продуктов — общий справочник; мобильному клиенту он нужен
 * на каждом запуске ещё до того, как человек откроет свой поход.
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
