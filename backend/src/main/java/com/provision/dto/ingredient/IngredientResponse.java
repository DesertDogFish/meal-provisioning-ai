package com.provision.dto.ingredient;

import com.provision.entity.UnitOfMeasure;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record IngredientResponse(
    Long id,
    String code,
    String name,
    UnitOfMeasure unit,
    String unitLabel,
    String category,
    BigDecimal kcalPer100g,
    BigDecimal pieceWeightG,
    LocalDateTime createdAt,
    /** product-nomenclature п.3: все категории продукта (главная входит в список). */
    List<String> categories,
    /** Главная категория продукта; совпадает с {@link #category}. */
    Long primaryCategoryId
) {
    /** Тот же ответ с дозаполненными категориями. */
    public IngredientResponse withCategories(List<String> categories, Long primaryCategoryId) {
        return new IngredientResponse(id, code, name, unit, unitLabel, category, kcalPer100g,
                pieceWeightG, createdAt, categories, primaryCategoryId);
    }
}
