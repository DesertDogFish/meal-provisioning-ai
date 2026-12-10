package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Картинка блюда как байты в БД (tasks/recipe-image-manual-url, ADR 17).
 *
 * <p>Один ряд на уникальный sha256: повторный URL с тем же содержимым не создаёт копию.
 * {@code sourceUrl} — исходный адрес, откуда байты были скачаны (для диагностики);
 * рендер идёт через {@code GET /api/v1/media/{id}}, а не по этой ссылке.</p>
 */
@Entity
@Table(name = "media_assets")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MediaAsset {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 64)
    private String sha256;

    @Column(nullable = false, length = 64)
    private String mime;

    @Column(nullable = false)
    private byte[] bytes;

    @Column(nullable = false)
    private Integer width;

    @Column(nullable = false)
    private Integer height;

    @Column(name = "source_url", length = 2048)
    private String sourceUrl;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
