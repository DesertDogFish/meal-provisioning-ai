package com.provision.dto.recipe;

/**
 * k698: категория блюда в API. {@code slug} — стабильный ключ (lower(name)),
 * {@code imageId} пока всегда null (media_assets — отдельная задача).
 */
public record RecipeCategoryDto(
        Long id,
        String name,
        String slug,
        Long imageId,
        Integer sortOrder
) {}
