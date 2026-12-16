package com.provision.dto.trip;

import java.math.BigDecimal;

/** Оверрайд количества в закупке. */
public record TripAmountOverrideResponse(
        Long ingredientId,
        BigDecimal amount
) {}
