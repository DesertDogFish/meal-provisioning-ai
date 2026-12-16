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


    BigDecimal packSize,

    Boolean roundToPacks
) {
    /** PCS/PACK требуют положительный weight: иначе конвертация в граммы вернёт null и сломается молча. */
    @AssertTrue(message = "Для единиц PCS и PACK нужен вес штуки (pieceWeightG > 0)")
    public boolean isPieceWeightValid() {
        if (unit != UnitOfMeasure.PCS && unit != UnitOfMeasure.PACK) {
            return true;
        }
        return pieceWeightG != null && pieceWeightG.signum() > 0;
    }
}
