package com.provision.dto.trip;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/** Создание ручной позиции: dayId=null — на весь поход; amount — абсолют в единицах продукта. */
public record ManualItemRequest(
    Long dayId,

    @NotNull
    Long ingredientId,

    @NotNull
    @DecimalMin(value = "0.0", inclusive = false)
    BigDecimal amount,

    @Size(max = 255)
    String note
) {}
