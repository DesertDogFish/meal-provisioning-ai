package com.provision.dto.recipe;

import com.provision.entity.MealType;
import com.provision.entity.RecipeSource;
import com.provision.entity.UnitOfMeasure;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record RecipeResponse(
    Long id,
    String name,
    MealType mealType,
    // k698: легаси-алиас имени категории (deprecated); используйте categoryId
    String category,
    // k698: id категории (null — категория не задана)
    Long categoryId,
    // k698: имя категории (то же, что category; читать удобнее)
    String categoryName,
    Integer cookMinutes,
    Integer baseServings,
    Integer caloriesPerServing,
    BigDecimal calculatedCaloriesPerServing,
    List<String> missingKcalIngredients,
    RecipeSource source,
    // V41: описание и текст рецепта (null = не заполнено)
    String description,
    String instructions,
    // V46 (recipe-import-sources п.9): атрибуция. NULL у собственных рецептов.
    // Требование раздела B: у импортированного рецепта ОБЯЗАТЕЛЬНА ссылка на
    // оригинал и подпись источника — это условие правовой чистоты импорта.
    String sourceUrl,
    String sourceName,
    List<RecipeIngredientResponse> ingredients,
    LocalDateTime createdAt,
    /** k694: ссылка-источник; заполняется ТОЛЬКО для ADMIN, остальным null. */
    String imageUrl,
    /**
     * ADR 17: id строки media_assets с байтами картинки (null — без картинки).
     * k1735: отдаётся ВСЕМ (байты публичны по /api/v1/media/{id}); в отличие от
     * {@link #imageUrl}, который видит только ADMIN.
     */
    Long imageAssetId,
    /** k1735: картинка загружена и доступна по /api/v1/media/{imageAssetId} — для всех ролей. */
    Boolean imageReady,
    /** k2112: сложность 1..10 (в UI не выводится). */
    Short complexity,
    /** k2112: походное блюдо - в списках подписано «Имя (поход)». */
    Boolean isTrip,
    /**
     * k2926: блюдо в любимых у ТЕКУЩЕГО пользователя. Персональная отметка,
     * поэтому в ответах без пользователя (аноним, служебные вызовы) — false,
     * а не null: клиенту не нужно различать «нет данных» и «не любимое».
     */
    Boolean favorite
) {
    public record RecipeIngredientResponse(
        Long ingredientId,
        String ingredientName,
        UnitOfMeasure unit,
        String unitLabel,
        BigDecimal amount,
        // Fix-2 (список 26.10, п.3/4): категория и фасовка продукта — нужны фронту
        // для группировки чека/чеклиста и расчёта упаковок в real-режиме без
        // админского /admin/products. Паритет: mock отдаёт их вложенным объектом
        // ingredient (category/packSize/roundToPacks/pieceWeightG/kcalPer100g),
        // фронтовая normalizeRecipe собирает из плоских полей тот же объект.
        String categoryName,
        BigDecimal packSize,
        Boolean roundToPacks,
        BigDecimal pieceWeightG,
        BigDecimal kcalPer100g
    ) {}
}
