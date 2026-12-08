package com.provision.dto.summary;

import com.provision.entity.UnitOfMeasure;

import java.math.BigDecimal;

public record ShoppingItemResponse(
    Long ingredientId,
    String ingredientName,
    UnitOfMeasure unit,
    BigDecimal totalAmount,
    BigDecimal plannedUnitPrice,
    BigDecimal actualUnitPrice,
    BigDecimal plannedCost,
    BigDecimal actualCost,
    boolean overridden,
    boolean hasPlannedPrice,
    // Поля для упаковок
    BigDecimal packSize,
    Integer packsToBuy,
    BigDecimal buyAmount,
    BigDecimal leftoverAmount,
    // Поля для замен
    String substitutedFrom,
    /**
     * k706: средняя цена за единицу из последних срезов {@code ingredient_prices}
     * (до 3 самых свежих), если у позиции нет каталоговой цены и нет введённого факта.
     * null — истории нет, оценить нечем.
     */
    BigDecimal avgUnitPrice,
    /** k706: стоимость позиции посчитана ПО СРЕДНЕЙ (введённой цены/каталога нет). */
    boolean estimated
) {
    /** Компактный конструктор прежней формы (k706 — аддитивные поля в конце). */
    public ShoppingItemResponse(
            Long ingredientId, String ingredientName, UnitOfMeasure unit,
            BigDecimal totalAmount, BigDecimal plannedUnitPrice, BigDecimal actualUnitPrice,
            BigDecimal plannedCost, BigDecimal actualCost, boolean overridden,
            boolean hasPlannedPrice, BigDecimal packSize, Integer packsToBuy,
            BigDecimal buyAmount, BigDecimal leftoverAmount, String substitutedFrom) {
        this(ingredientId, ingredientName, unit, totalAmount, plannedUnitPrice, actualUnitPrice,
                plannedCost, actualCost, overridden, hasPlannedPrice, packSize, packsToBuy,
                buyAmount, leftoverAmount, substitutedFrom, null, false);
    }
}
