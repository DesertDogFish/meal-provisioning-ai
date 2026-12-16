package com.provision.dto.trip;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Факт-цена похода: actualPrice за одну учётную единицу (unit — имя UnitOfMeasure, null у удалённого продукта). */
public record TripPriceOverrideResponse(
    Long id,
    Long ingredientId,
    String ingredientName,
    String unit,
    BigDecimal actualPrice,
    String currency,
    String comment,
    String updatedByEmail,
    LocalDateTime updatedAt
) {}
