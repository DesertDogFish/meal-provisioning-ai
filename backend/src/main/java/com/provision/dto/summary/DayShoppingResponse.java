package com.provision.dto.summary;

import java.math.BigDecimal;
import java.util.List;

public record DayShoppingResponse(
    String dayDate,
    List<ShoppingItemResponse> items,
    BigDecimal plannedCost,
    BigDecimal actualCost,
    boolean hasMissingPrices,
    /** В сумме дня есть оценка по средней (см. ShoppingListResponse.estimated). */
    boolean estimated,
    /** Плановая сумма дня + оценка по позициям без цены (целые рубли). */
    BigDecimal estimatedTotal
) {
    /** Компактный конструктор прежней формы (аддитивные поля в конце). */
    public DayShoppingResponse(String dayDate, List<ShoppingItemResponse> items,
                               BigDecimal plannedCost, BigDecimal actualCost,
                               boolean hasMissingPrices) {
        this(dayDate, items, plannedCost, actualCost, hasMissingPrices,
                hasMissingPrices, plannedCost);
    }
}
