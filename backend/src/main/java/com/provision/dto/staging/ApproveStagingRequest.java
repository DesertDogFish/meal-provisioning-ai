package com.provision.dto.staging;

import com.provision.entity.MealType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.List;

public record ApproveStagingRequest(
    @NotBlank
    String name,
    
    @NotNull
    MealType mealType,
    
    @NotNull
    Integer baseServings,
    
    Integer caloriesPerServing,

    /**
     * Шаги рецепта (V46, recipe-import-sources п.9). Необязательное: если админ
     * не правил текст, берётся `steps` из тамбура — импорт их уже принёс, и
     * заставлять вводить заново значит терять данные.
     */
    String instructions,

    @NotEmpty @Valid
    List<ApprovedIngredient> ingredients
) {
    public record ApprovedIngredient(
        @NotNull
        Long ingredientId,
        
        @NotNull
        BigDecimal amount
    ) {}
}
