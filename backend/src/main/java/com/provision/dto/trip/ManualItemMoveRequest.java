package com.provision.dto.trip;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** Перенос ручной позиции: tripDayId=null — на весь поход; position — место с нуля. */
public record ManualItemMoveRequest(
    Long tripDayId,

    @NotNull
    @Min(0)
    Integer position
) {}
