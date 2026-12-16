package com.provision.dto.summary;

import java.math.BigDecimal;
import java.util.List;

public record ShoppingListResponse(
    List<ShoppingItemResponse> items,
    BigDecimal totalPlannedCost,
    BigDecimal totalActualCost,
    BigDecimal deltaPercent,
    Integer overriddenCount,
    boolean hasMissingPrices,
    List<String> missingIngredients,
    /** Сумма приблизительная (есть позиции без введённой/каталоговой цены); как hasMissingPrices. */
    boolean estimated,
    /** Сумма закупки с подстановкой средних цен; при estimated=false равна totalPlannedCost. */
    BigDecimal estimatedTotal
) {
    /** Компактный конструктор прежней формы (аддитивные поля в конце). */
    public ShoppingListResponse(
            List<ShoppingItemResponse> items, BigDecimal totalPlannedCost,
            BigDecimal totalActualCost, BigDecimal deltaPercent, Integer overriddenCount,
            boolean hasMissingPrices, List<String> missingIngredients) {
        this(items, totalPlannedCost, totalActualCost, deltaPercent, overriddenCount,
                hasMissingPrices, missingIngredients, hasMissingPrices, totalPlannedCost);
    }
}
