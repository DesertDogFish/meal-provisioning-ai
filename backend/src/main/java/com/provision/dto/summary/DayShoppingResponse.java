package com.provision.dto.summary;

import java.math.BigDecimal;
import java.util.List;

public record DayShoppingResponse(
    String dayDate,
    List<ShoppingItemResponse> items,
    BigDecimal plannedCost,
    BigDecimal actualCost,
    boolean hasMissingPrices,
    /** k706: в сумме дня есть оценка по средней (см. {@code ShoppingListResponse.estimated}). */
    boolean estimated,
    /** k706: плановая сумма дня + оценки по позициям без цены (целые рубли). */
    BigDecimal estimatedTotal
) {
    /** Компактный конструктор прежней формы (k706 — аддитивные поля в конце). */
    public DayShoppingResponse(String dayDate, List<ShoppingItemResponse> items,
                               BigDecimal plannedCost, BigDecimal actualCost,
                               boolean hasMissingPrices) {
        this(dayDate, items, plannedCost, actualCost, hasMissingPrices,
                hasMissingPrices, plannedCost);
    }
}
