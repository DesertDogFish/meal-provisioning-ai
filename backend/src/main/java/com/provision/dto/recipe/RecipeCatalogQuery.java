package com.provision.dto.recipe;

import com.provision.entity.MealType;

/**
 * k2926: фильтры каталога блюд одним значением.
 *
 * <p>Зачем запись, а не длинный список параметров: у сервиса действует правило
 * «не больше пяти параметров», а фильтров уже семь (включая «только любимые»
 * и пользователя, чьи отметки читаются). Запись держит их вместе и не даёт
 * перепутать порядок аргументов на вызове.</p>
 *
 * @param favoriteOnly только блюда, отмеченные текущим пользователем
 * @param userId       чей набор любимых читать; null — пользователь неизвестен
 *                     (тогда favoriteOnly даёт пустую выдачу, а не чужие отметки)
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
