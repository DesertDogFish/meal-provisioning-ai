package com.provision.dto.trip;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/** Тело PUT оверрайда количества продукта; 0 — «не брать». */
public record TripAmountOverrideRequest(
        @NotNull
        @DecimalMin(value = "0.0")
        @Digits(integer = 8, fraction = 3)
        BigDecimal amount
) {}
