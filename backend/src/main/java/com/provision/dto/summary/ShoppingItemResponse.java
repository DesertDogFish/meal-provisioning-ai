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

    BigDecimal packSize,
    Integer packsToBuy,
    BigDecimal buyAmount,
    BigDecimal leftoverAmount,

    String substitutedFrom,
    /** Средняя цена за единицу по последним трём срезам, если нет каталоговой цены и факта; null — оценить нечем. */
    BigDecimal avgUnitPrice,
    /** Стоимость посчитана по средней цене. */
    boolean estimated
) {
    /** Компактный конструктор прежней формы (аддитивные поля в конце). */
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
