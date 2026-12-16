package com.provision.dto.trip;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Контракт серверных отметок «взято» в чеклисте; PUT — идемпотентная полная замена набора. */
public final class ChecklistBoughtDtos {

    private ChecklistBoughtDtos() {}

    /**
     * Отметка «взято»: neededStamp = round(needed * 1000) в базовых единицах;
     * ноль легитимен, отрицательные невалидны.
     */
    public record Item(
            @NotNull Long ingredientId,
            @NotNull @PositiveOrZero Long neededStamp,
            /** Версия набора для If-Match при PUT; поле добавлено совместимо. */
            Long version
    ) {
        /** Совместимый конструктор прежней формы из двух полей. */
        public Item(Long ingredientId, Long neededStamp) {
            this(ingredientId, neededStamp, null);
        }
    }

    /** Тело PUT: полный набор отметок; не больше 2000 элементов, пустой список — очистка. */
    public record ItemsBody(
            @NotNull @Size(max = 2000) List<@Valid Item> items
    ) {}
}
