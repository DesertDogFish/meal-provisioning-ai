package com.provision.dto.trip;

import com.provision.entity.MealType;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Пакетная засылка блюд в приём: порядок задаёт список recipeIds, peopleOverride общий; 1..20 id. */
public record TripMealsBatchRequest(
        @NotNull
        MealType mealType,

        @NotEmpty
        @Size(max = 20, message = "cannot add more than 20 meals at once")
        List<@NotNull Long> recipeIds,

        @Min(1)
        Integer peopleOverride
) {}
