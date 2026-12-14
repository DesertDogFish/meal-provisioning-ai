package com.provision.dto.trip;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/**
 * k3059 (§7а): перенос/перестановка ручной позиции закупки.
 *
 * <p>{@code tripDayId} — целевой день; {@code null} значит «на весь поход»
 * (у ручной позиции день необязателен, TripManualItem.day). {@code position} -
 * место внутри целевой группы с нуля.</p>
 */
public record ManualItemMoveRequest(
    Long tripDayId,

    @NotNull
    @Min(0)
    Integer position
) {}
