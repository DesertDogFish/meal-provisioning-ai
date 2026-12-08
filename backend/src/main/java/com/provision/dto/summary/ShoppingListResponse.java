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
    /**
     * k706: сумма приблизительная — есть позиции без введённой/каталоговой цены
     * (UI показывает «≈»). Семантика совпадает с {@code hasMissingPrices}.
     */
    boolean estimated,
    /**
     * k706: сумма закупки с подстановкой средних цен по позициям без цены
     * ({@code totalPlannedCost + Σ оценок}), целые рубли. При {@code estimated=false}
     * совпадает с {@code totalPlannedCost}.
     */
    BigDecimal estimatedTotal
) {
    /** Компактный конструктор прежней формы (k706 — аддитивные поля в конце). */
    public ShoppingListResponse(
            List<ShoppingItemResponse> items, BigDecimal totalPlannedCost,
            BigDecimal totalActualCost, BigDecimal deltaPercent, Integer overriddenCount,
            boolean hasMissingPrices, List<String> missingIngredients) {
        this(items, totalPlannedCost, totalActualCost, deltaPercent, overriddenCount,
                hasMissingPrices, missingIngredients, hasMissingPrices, totalPlannedCost);
    }
}
