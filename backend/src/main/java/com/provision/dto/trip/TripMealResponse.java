package com.provision.dto.trip;

import com.provision.entity.MealType;

public record TripMealResponse(
    Long id,
    MealType mealType,
    Long recipeId,
    String recipeName,
    Integer peopleOverride,
    Integer sortOrder,
    /** k3059 (§7а): явный порядок перетаскивания в дне; null = не переставляли. */
    Integer position,
    /** Состав приёма отличается от рецепта (плашка «изменено» на карточке). */
    Boolean edited
) {}
