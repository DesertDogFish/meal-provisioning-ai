package com.provision.dto.recipe;

import com.provision.entity.MealType;

/** Фильтры каталога блюд одним значением.
 *
 * @param favoriteOnly только блюда, отмеченные текущим пользователем
 * @param userId чей набор любимых читать; null — пользователь неизвестен
 */
public record RecipeCatalogQuery(
    MealType mealType,
    String category,
    Long categoryId,
    Integer cookMinutes,
    String search,
    boolean favoriteOnly,
    Long userId
) {}
