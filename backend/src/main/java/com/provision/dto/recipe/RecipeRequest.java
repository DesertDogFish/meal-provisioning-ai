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
    
    // CR-1: caloriesPerServing deprecated, считается из продуктов
    // @Deprecated
    Integer caloriesPerServing,

    // Задача recipe-instructions-ui (п.3): короткое описание блюда. null допустим.
    @Size(max = 2000)
    String description,

    // Текст рецепта одним блоком (не шаги). null допустим — «рецепт не заполнен».
    // 20000 символов ≈ 60–80 шагов подробного рецепта с запасом; предел защищает
    // от случайной вставки мегабайта текста в TEXT-колонку.
    @Size(max = 20000)
    String instructions,

    @NotEmpty @Valid
    List<RecipeIngredientItem> ingredients,

    /**
     * k698: id категории блюда. Если задан — главнее строкового {@code category};
     * строка остаётся для обратной совместимости старых клиентов.
     */
    Long categoryId,

    /** k694: картинка блюда (ссылка); null — без картинки. */
    String imageUrl,

    /** k2112: сложность 1..10 (в UI не выводится); null - 1. */
    Short complexity,

    /** k2112: походное блюдо - в списках подписано «Имя (поход)»; null - false. */
    Boolean isTrip
) {
    /**
     * k2112: прежняя каноническая форма (11 полей) — complexity/isTrip по умолчанию.
     * Нужна старым вызовам (тесты, импортёры) без правки каждого места.
     */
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

    /**
     * Совместимый конструктор без текста рецепта (V41).
     *
     * Поля {@code description}/{@code instructions} добавлены в контракт, но для
     * большинства существующих вызовов (тесты, seed-скрипты, старые клиенты)
     * текст не нужен. Компактный конструктор сохраняет прежний вид вызова
     * {@code new RecipeRequest(name, mealType, ...)} и не заставляет править
     * десятки мест ради двух необязательных полей.
     */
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

    /**
     * k698: компактный конструктор прежней канонической формы (9 полей без categoryId) —
     * чтобы существующие вызовы (тесты, импортёры, сид-скрипты) не переписывать.
     */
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