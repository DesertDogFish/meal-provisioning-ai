package com.provision.service;

import com.provision.exception.NotFoundException;
import com.provision.repository.MediaAssetRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Чтение байтов картинки блюда для публичной выдачи {@code GET /api/v1/media/{id}} (ADR 18).
 *
 * <p>Владеет доступом к {@link MediaAssetRepository}: web-слой знает только этот сервис
 * и компактный {@link Image} вместо JPA-сущности {@code MediaAsset}. HTTP-контракт
 * (MIME, ETag по sha256, байты) собирается в контроллере из полей записи.</p>
 */
@Service
public class MediaAssetService {

    private final MediaAssetRepository mediaAssetRepository;

    public MediaAssetService(MediaAssetRepository mediaAssetRepository) {
        this.mediaAssetRepository = mediaAssetRepository;
    }

    /**
     * MIME-тип, sha256 и байты ассета. id намеренно не включаем: контроллеру он не нужен,
     * а наружу отдаются только HTTP-заголовки и тело ответа.
     */
    public record Image(String mime, String sha256, byte[] bytes) {}

    /** @throws NotFoundException с тем же сообщением, что и раньше в контроллере. */
    @Transactional(readOnly = true)
    public Image find(long id) {
        return mediaAssetRepository.findById(id)
                .map(asset -> new Image(asset.getMime(), asset.getSha256(), asset.getBytes()))
                .orElseThrow(() -> new NotFoundException("Media asset not found with id: " + id));
    }
}
