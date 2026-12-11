package com.provision.dto.recipe;

/**
 * k698: категория блюда в API. {@code slug} — стабильный ключ (lower(name)),
 * {@code imageId} пока всегда null (media_assets — отдельная задача).
 *
 * <p>k1691: {@code imageUrl} — картинка плитки категории (null = fallback на клиенте);
 * {@code dishCount} — число глобальных блюд категории. Не колонка: считается одним
 * GROUP BY в {@code RecipeCategoryService.list()}, без запроса на каждую категорию.</p>
 */
public record RecipeCategoryDto(
        Long id,
        String name,
        String slug,
        Long imageId,
        Integer sortOrder,
        String imageUrl,
        long dishCount
) {}
