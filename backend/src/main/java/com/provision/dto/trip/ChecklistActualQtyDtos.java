package com.provision.dto.trip;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

/** Контракт серверного фактического количества в чеклисте: PUT — идемпотентная полная замена; amount в человеческой единице. */
public final class ChecklistActualQtyDtos {

    private ChecklistActualQtyDtos() {}

    /** Одна фактическая позиция: продукт + количество + человеческая единица. */
    public record Item(
            @NotNull Long ingredientId,
            @NotNull @Positive BigDecimal amount,
            @NotBlank @Size(max = 16) String unit,
            /** Версия набора для If-Match при PUT. */
            Long version
    ) {
        /** Совместимый конструктор прежней формы из трёх полей. */
        public Item(Long ingredientId, BigDecimal amount, String unit) {
            this(ingredientId, amount, unit, null);
        }
    }

    /** Тело PUT: полный желаемый набор фактов. Пустой список — очистка. */
    public record ItemsBody(
            @NotNull @Size(max = 2000) List<@Valid Item> items
    ) {}
}
