package com.provision.controller;

import com.provision.service.MediaAssetService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.concurrent.TimeUnit;

/**
 * Публичная отдача байтов картинки блюда (шаг 6, ADR 17): читать может каждый,
 * писать — только админ через {@code POST/PUT /api/v1/admin/recipes}.
 *
 * <p>Данные берутся из {@link MediaAssetService}; JPA-сущность {@code MediaAsset}
 * в web-слой не попадает (ADR 18).</p>
 */
@RestController
@RequestMapping("/api/v1/media")
@RequiredArgsConstructor
public class MediaController {

    private final MediaAssetService mediaAssetService;

    @GetMapping("/{id}")
    public ResponseEntity<byte[]> get(@PathVariable Long id) {
        MediaAssetService.Image image = mediaAssetService.find(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(image.mime()))
                .cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic().immutable())
                .eTag("\"" + image.sha256() + "\"")
                .body(image.bytes());
    }
}
