package com.provision.dto.recipe;

import com.provision.entity.MealType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

public record RecipeRequest(
    @NotBlank @Size(min = 1, max = 255)
    String name,
    
    @NotNull
    MealType mealType,
    
    @Size(min = 1, max = 40)
    String category,
    
    @Min(0)
    Integer cookMinutes,
    
    @NotNull @Min(1)
    Integer baseServings,
    

    Integer caloriesPerServing,

    // Короткое описание блюда; null допустим.
    @Size(max = 2000)
    String description,

    // Текст рецепта одним блоком; null — не заполнен. Предел 20000 — защита от мегабайтного TEXT.
    @Size(max = 20000)
    String instructions,

    @NotEmpty @Valid
    List<RecipeIngredientItem> ingredients,

    /** id категории блюда; если задан — главнее строкового {@code category}. */
    Long categoryId,

    /** Картинка блюда (ссылка); null — без картинки. */
    String imageUrl,

    /** Сложность 1..10 (в UI не выводится); null — 1. */
    Short complexity,

    /** Походное блюдо: в списках подписано «Имя (поход)»; null — false. */
    Boolean isTrip
) {
    /** Прежняя каноническая форма (11 полей); complexity/isTrip по умолчанию. */
    public RecipeRequest(
            String name,
            com.provision.entity.MealType mealType,
            String category,
            Integer cookMinutes,
            Integer baseServings,
            Integer caloriesPerServing,
            String description,
            String instructions,
            List<RecipeIngredientItem> ingredients,
            Long categoryId,
            String imageUrl) {
        this(name, mealType, category, cookMinutes, baseServings, caloriesPerServing,
                description, instructions, ingredients, categoryId, imageUrl, null, null);
    }

    /** Совместимый конструктор без текста рецепта. */
    public RecipeRequest(
            String name,
            com.provision.entity.MealType mealType,
            String category,
            Integer cookMinutes,
            Integer baseServings,
            Integer caloriesPerServing,
            List<RecipeIngredientItem> ingredients) {
        this(name, mealType, category, cookMinutes, baseServings, caloriesPerServing,
                null, null, ingredients, null, null, null, null);
    }

    /** Совместимый конструктор прежней формы без categoryId. */
    public RecipeRequest(
            String name,
            com.provision.entity.MealType mealType,
            String category,
            Integer cookMinutes,
            Integer baseServings,
            Integer caloriesPerServing,
            String description,
            String instructions,
            List<RecipeIngredientItem> ingredients) {
        this(name, mealType, category, cookMinutes, baseServings, caloriesPerServing,
                description, instructions, ingredients, null, null, null, null);
    }

    public record RecipeIngredientItem(
        @NotNull
        Long ingredientId,
        
        @NotNull
        BigDecimal amount
    ) {}
}