package com.provision.dto.ingredient;

import com.provision.entity.UnitOfMeasure;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record IngredientRequest(
    @Size(min = 1, max = 64)
    String code,
    
    @NotBlank @Size(min = 1, max = 255)
    String name,
    
    @NotNull
    UnitOfMeasure unit,
    
    @NotBlank @Size(min = 1, max = 100)
    String category,
    
    BigDecimal kcalPer100g,
    
    BigDecimal pieceWeightG,

    // Fix-4 (чеклист/чек в real-режиме): фасовка нужна не только в ProductRequest —
    // ингредиент, созданный через /admin/ingredients, обязан уметь нести pack_size.
    BigDecimal packSize,

    Boolean roundToPacks
) {
    /**
     * Задача product-nomenclature (п.1): правило «PCS/PACK ⇒ piece_weight_g».
     *
     * Почему это валидация контракта, а не проверка в сервисе: правило относится
     * к САМОЙ сущности запроса, и ошибка должна приходить как обычный
     * 400 VALIDATION_ERROR с указанием поля, а не как ручной throw, который
     * легко забыть в одном из двух путей (create/update).
     *
     * Без веса штуки {@code UnitOfMeasure.gramsPerOne()} возвращает null, и
     * конвертация «шт → граммы» ломается молча: закупка посчитает неверно.
     */
    @AssertTrue(message = "Для единиц PCS и PACK нужен вес штуки (pieceWeightG > 0)")
    public boolean isPieceWeightValid() {
        if (unit != UnitOfMeasure.PCS && unit != UnitOfMeasure.PACK) {
            return true;
        }
        return pieceWeightG != null && pieceWeightG.signum() > 0;
    }
}
