package com.provision.dto.trip;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/**
 * k3059 (§7а): перенос/перестановка блюда в меню похода.
 *
 * <p>{@code dayId} — ЦЕЛЕВОЙ день (может совпадать с днём в пути: тогда это
 * только смена позиции). {@code position} — место в дне с нуля; сервер
 * зажимает его в границы списка и перенумеровывает день.</p>
 */
public record MealMoveRequest(
    @NotNull
    Long dayId,

    @NotNull
    @Min(0)
    Integer position
) {}
