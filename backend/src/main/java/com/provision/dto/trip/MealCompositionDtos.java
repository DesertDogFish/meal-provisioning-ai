package com.provision.dto.trip;

import com.provision.entity.MealType;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * FORM-meal-composition-spec §4.2: контракт эндпоинтов состава приёма пищи.
 * GET /trips/{t}/meals/{m}/composition и PUT того же пути (атомарный batch-коммит модалки B).
 */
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
            /**
             * Fix-2 (список 26.10, п.7): id блюда в ГЛОБАЛЬНОМ каталоге.
             * recipeId приёма может указывать на trip-scoped снепшот (V20), которого
             * нет в GET /recipes — навигация «Изменить блюдо в справочнике»
             * (/recipes?edit=…) обязана использовать catalogRecipeId.
             */
            Long catalogRecipeId,
            String recipeName,
            List<Item> items,
            List<Substitution> substitutions,
            Totals totals,
            /** Версия агрегата TripMeal — клиент шлёт её в If-Match при PUT (step 4). */
            Long version
    ) {
        /**
         * Строка состава. state: RECIPE | SCALED | EXTRA | EXCLUDED.
         *  - baseAmountPerServing — из рецепта (null для EXTRA);
         *  - derivedAmount — base/baseServings×people×ratio (null для EXTRA/EXCLUDED);
         *  - effectiveAmount — итог на приём (0 для EXCLUDED);
         *  - ratio — только для SCALED; substitutedFrom — имя from-продукта для строки-получателя замены.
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

    /**
     * Step 6: тело PATCH composition — частичные правки по ключам вместо полного
     * снапшота. {@code version} — версия из последнего GET (If-Match дублируется
     * в теле, чтобы клиенту не нужно было дублировать значение в заголовке).
     */
    public record CompositionPatchRequest(
            @NotNull Long version,
            @NotNull @Size(min = 1, max = 500) List<@Valid Op> ops
    ) {
        /**
         * Одна операция. Ключ строки — {@code ingredientId} (позиция/EXTRA/SCALE/
         * EXCLUDE) либо {@code fromIngredientId} (замена). Для add/update замены
         * дополнительно требуется {@code toIngredientId}; self-substitution запрещена.
         */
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
