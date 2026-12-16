package com.provision.dto.trip;

import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
import java.util.List;

/** Контракт исключений закупки: PUT принимает items (канон) и ingredientIds (legacy), полная идемпотентная замена. */
public final class ShoppingExclusionDtos {

    private ShoppingExclusionDtos() {}

    /** Одна исключённая позиция: ingredientId + dayDate (null = весь поход). */
    public record ExclusionItem(
            @NotNull Long ingredientId,
            LocalDate dayDate
    ) {}

    /** Тело PUT: ingredientIds (legacy) и/или items (канон). */
    public record ExclusionsBody(
            List<Long> ingredientIds,
            List<ExclusionItem> items
    ) {}
}
