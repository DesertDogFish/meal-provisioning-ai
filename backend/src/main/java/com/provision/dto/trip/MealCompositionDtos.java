package com.provision.dto.trip;

import com.provision.entity.MealType;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Контракт эндпоинтов состава приёма пищи: GET и атомарный PUT. */
public final class MealCompositionDtos {

    private MealCompositionDtos() {}

    /** Ответ GET composition: всё масштабирование считает сервер, клиент не делит и не умножает. */
    public record CompositionResponse(
            Long mealId,
            LocalDate dayDate,
            MealType mealType,
            int people,
            int baseServings,
            Long recipeId,
            /** id блюда в глобальном каталоге; recipeId может указывать на trip-scoped снепшот. */
            Long catalogRecipeId,
            String recipeName,
            List<Item> items,
            List<Substitution> substitutions,
            Totals totals,
            /** Версия агрегата TripMeal для If-Match при PUT. */
            Long version
    ) {
        /**
         * Строка состава: state = RECIPE | SCALED | EXTRA | EXCLUDED.
         * baseAmountPerServing — из рецепта; derivedAmount — расчёт; effectiveAmount — итог (0 для EXCLUDED);
         * ratio — только для SCALED; substitutedFrom — имя from-продукта для получателя замены.
         */
        public record Item(
                Long ingredientId,
                String name,
                String unit,
                BigDecimal packSize,
                BigDecimal pieceWeightG,
                BigDecimal kcalPer100g,
                BigDecimal baseAmountPerServing,
                BigDecimal derivedAmount,
                BigDecimal effectiveAmount,
                String state,
                BigDecimal ratio,
                String substitutedFrom,
                BigDecimal kcalTotal
        ) {}

        public record Substitution(
                Long id,
                Long fromIngredientId,
                String fromName,
                Long toIngredientId,
                String toName,
                BigDecimal ratio
        ) {}

        /** kcal — ккал на приём; weightGrams — вес позиций кг/L→г, PCS/PACK через piece_weight_g; ₽ scale 2. */
        public record Totals(BigDecimal kcal, BigDecimal weightGrams, BigDecimal plannedCost) {}
    }

    /** Тело PATCH composition: частичные правки по ключам; version — версия из GET. */
    public record CompositionPatchRequest(
            @NotNull Long version,
            @NotNull @Size(min = 1, max = 500) List<@Valid Op> ops
    ) {
        /** Операция: ключ ingredientId или fromIngredientId; для замены нужен toIngredientId, self-замена запрещена. */
        public record Op(
                @NotNull @Pattern(regexp = "add|update|delete") String op,
                Long ingredientId,
                Long fromIngredientId,
                Long toIngredientId,
                /** RECIPE | SCALED | EXTRA | EXCLUDED — только для операций над позицией. */
                String state,
                BigDecimal amount,
                BigDecimal ratio
        ) {}
    }

    /** Тело PUT composition: полный желаемый диф-состав (сервер сам удалит лишние правки). */
    public record CompositionPutRequest(
            @Valid List<@NotNull ItemDto> items,
            @Valid List<SubstitutionDto> substitutions
    ) {
        public record ItemDto(
                @NotNull Long ingredientId,
                /** RECIPE | SCALED | EXTRA | EXCLUDED */
                @NotNull String state,
                /** обязательно (>0) для EXTRA */
                BigDecimal amount,
                /** обязательно (>0) для SCALED */
                BigDecimal ratio
        ) {}

        public record SubstitutionDto(
                @NotNull Long fromIngredientId,
                @NotNull Long toIngredientId,
                BigDecimal ratio
        ) {}
    }
}
