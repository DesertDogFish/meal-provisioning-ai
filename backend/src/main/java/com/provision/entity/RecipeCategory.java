package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/** Категория блюда; уникальность имени без регистра и пробелов держит БД. */
@Entity
@Table(name = "recipe_categories")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RecipeCategory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 40)
    private String name;

    /** lower(trim(name)): детерминированный ключ без транслитерации. */
    @Column(nullable = false, length = 60)
    private String slug;

    /** id картинки категории в media_assets; {@code null} — без картинки. */
    @Column(name = "image_id")
    private Long imageId;

    /** Ссылка на картинку категории; {@code null} — клиент показывает fallback. */
    @Column(name = "image_url", length = 512)
    private String imageUrl;

    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
