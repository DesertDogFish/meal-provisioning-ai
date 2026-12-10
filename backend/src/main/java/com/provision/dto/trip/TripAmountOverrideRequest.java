package com.provision.dto.trip;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/**
 * k1681: тело {@code PUT /api/v1/trips/{id}/amount-overrides/{ingredientId}} —
 * количество продукта в единицах продукта (0 разрешён: «не брать»).
 */
public record TripAmountOverrideRequest(
        @NotNull
        @DecimalMin(value = "0.0")
        @Digits(integer = 8, fraction = 3)
        BigDecimal amount
) {}
