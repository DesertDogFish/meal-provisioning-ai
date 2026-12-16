package com.provision.dto.trip;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** Перенос блюда: dayId — целевой день, position — место с нуля; сервер зажимает и перенумеровывает. */
public record MealMoveRequest(
    @NotNull
    Long dayId,

    @NotNull
    @Min(0)
    Integer position
) {}
