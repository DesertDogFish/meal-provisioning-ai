package com.provision.controller;

import com.provision.entity.MediaAsset;
import com.provision.exception.NotFoundException;
import com.provision.repository.MediaAssetRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.concurrent.TimeUnit;

/**
 * Публичная отдача байтов картинки блюда (шаг 6, ADR 17): читать может каждый,
 * писать — только админ через {@code POST/PUT /api/v1/admin/recipes}.
 */
@RestController
@RequestMapping("/api/v1/media")
@RequiredArgsConstructor
public class MediaController {

    private final MediaAssetRepository mediaAssetRepository;

    @GetMapping("/{id}")
    public ResponseEntity<byte[]> get(@PathVariable Long id) {
        MediaAsset asset = mediaAssetRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Media asset not found with id: " + id));
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(asset.getMime()))
                .cacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic().immutable())
                .eTag("\"" + asset.getSha256() + "\"")
                .body(asset.getBytes());
    }
}
