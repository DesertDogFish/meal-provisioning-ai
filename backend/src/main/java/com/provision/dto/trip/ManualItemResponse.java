package com.provision.dto.trip;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Ручная позиция закупки; unit — имя enum. */
public record ManualItemResponse(
    Long id,
    Long tripId,
    /** null = позиция на весь поход. */
    Long dayId,
    /** Явный порядок перетаскивания; null — не переставляли. */
    Integer position,
    Long ingredientId,
    String ingredientName,
    String unit,
    BigDecimal amount,
    String note,
    LocalDateTime createdAt
) {}
