package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * k698: категория блюда — сущность вместо свободной строки {@code Recipe.category}.
 *
 * <p>Уникальность по регистру держит БД ({@code uq_recipe_categories_name_lower}):
 * «Выпечка» и «ВЫПЕЧКА» — одна запись. {@code imageId} заложен под будущую
 * {@code media_assets} (см. {@code recipe-image-sources}) и пока не заполняется.</p>
 */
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

    /** lower(name): детерминированный ключ без транслитерации (см. миграцию V51). */
    @Column(nullable = false, length = 60)
    private String slug;

    /** Будущая картинка категории (media_assets); NULL = без картинки. */
    @Column(name = "image_id")
    private Long imageId;

    /**
     * k1691: ссылка на картинку категории (V58, {@code VARCHAR(512)}). NULL = картинки
     * нет — клиент показывает fallback (иконка/подпись), а не битую картинку.
     * {@code imageId} пока не заполняется: байтовое хранилище — отдельная задача.
     */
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
