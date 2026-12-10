package com.provision.dto.trip;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/**
 * k1679 (10.12.2026): тело PUT /api/v1/trips/{id}/checks-grand — «общая сумма чека».
 *
 * <p>Одна сумма на поход; главнее построчных price-overrides (те остаются
 * детализацией и не суммируются с ней). {@code null} не принимается: снять
 * общую сумму — это DELETE /checks-grand, а не PUT null (как и с чеками по
 * позициям, k1644: бэкенд отклонял null-PUT, строка оставалась).</p>
 */
public record ChecksGrandTotalRequest(
        @NotNull
        @DecimalMin(value = "0.0", inclusive = false)
        @Digits(integer = 12, fraction = 2)
        BigDecimal amount
) {}
