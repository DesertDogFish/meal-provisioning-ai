package com.provision.dto.recipe;

/** Категория блюда в API: slug — стабильный ключ, imageUrl — картинка плитки, dishCount — число глобальных блюд. */
public record RecipeCategoryDto(
        Long id,
        String name,
        String slug,
        Long imageId,
        Integer sortOrder,
        String imageUrl,
        long dishCount
) {}
