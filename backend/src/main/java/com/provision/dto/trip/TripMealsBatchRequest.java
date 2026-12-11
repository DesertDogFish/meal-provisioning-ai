package com.provision.dto.trip;

import com.provision.entity.MealType;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * k1691 (11.12.2026): тело {@code POST /api/v1/trips/{t}/days/{d}/meals:batch} —
 * пакетная засылка блюд в приём похода (ADR 19).
 *
 * <p>Отличия от {@link TripMealRequest}: нет {@code recipeId} (список {@code recipeIds})
 * и нет {@code sortOrder} — порядок задаёт сам список: первое блюдо встаёт на
 * следующий свободный номер дня. {@code peopleOverride} общий на пачку.</p>
 *
 * <p>Границы: 1..20 id ({@code @Size}), дубли внутри пачки — 400 из сервиса
 * (валидацией аннотациями не выразить «уникальность коллекции» без своего
 * валидатора, а правило нужно ровно одно).</p>
 */
public record TripMealsBatchRequest(
        @NotNull
        MealType mealType,

        @NotEmpty
        @Size(max = 20, message = "cannot add more than 20 meals at once")
        List<@NotNull Long> recipeIds,

        @Min(1)
        Integer peopleOverride
) {}
