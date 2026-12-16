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
    // Легаси-алиас имени категории (deprecated); используйте categoryId
    String category,
    // id категории; null — не задана
    Long categoryId,

    String categoryName,
    Integer cookMinutes,
    Integer baseServings,
    Integer caloriesPerServing,
    BigDecimal calculatedCaloriesPerServing,
    List<String> missingKcalIngredients,
    RecipeSource source,
    // Описание и текст рецепта; null — не заполнено
    String description,
    String instructions,
    // Атрибуция импорта: ссылка на оригинал и источник; null — собственный рецепт.
    String sourceUrl,
    String sourceName,
    List<RecipeIngredientResponse> ingredients,
    LocalDateTime createdAt,
    /** Ссылка-источник; заполняется только для ADMIN, остальным null. */
    String imageUrl,
    /** id строки media_assets с байтами картинки (null — без картинки); отдаётся всем ролям. */
    Long imageAssetId,
    /** Картинка загружена и доступна по /api/v1/media/{imageAssetId} для всех ролей. */
    Boolean imageReady,
    /** Сложность 1..10 (в UI не выводится). */
    Short complexity,
    /** Походное блюдо: в списках подписано «Имя (поход)». */
    Boolean isTrip,
    /** Блюдо в любимых у текущего пользователя; без пользователя — false. */
    Boolean favorite
) {
    public record RecipeIngredientResponse(
        Long ingredientId,
        String ingredientName,
        UnitOfMeasure unit,
        String unitLabel,
        BigDecimal amount,
        // Категория и фасовка продукта для группировки чека и расчёта упаковок.
        String categoryName,
        BigDecimal packSize,
        Boolean roundToPacks,
        BigDecimal pieceWeightG,
        BigDecimal kcalPer100g
    ) {}
}
