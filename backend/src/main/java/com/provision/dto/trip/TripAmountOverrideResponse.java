package com.provision.dto.trip;

import java.math.BigDecimal;

/** k1681: оверрайд количества в закупке (GET /amount-overrides). */
public record TripAmountOverrideResponse(
        Long ingredientId,
        BigDecimal amount
) {}
