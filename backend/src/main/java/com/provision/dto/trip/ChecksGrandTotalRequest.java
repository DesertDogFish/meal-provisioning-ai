package com.provision.dto.trip;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/** Тело PUT общей суммы чека: одно число; 0 снимает сумму, null не принимается. */
public record ChecksGrandTotalRequest(
        @NotNull
        @DecimalMin(value = "0.0")
        @Digits(integer = 12, fraction = 2)
        BigDecimal amount
) {}
