package com.provision.dto.product;

import com.provision.entity.UnitOfMeasure;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;

public record ProductRequest(
    @NotBlank @Size(max = 255)
    String name,
    
    @NotNull
    Long categoryId,
    
    @NotNull
    UnitOfMeasure unit,
    
    @DecimalMin(value = "0.0001", inclusive = false)
    BigDecimal packSize,
    
    Boolean roundToPacks,
    
    @DecimalMin("0")
    BigDecimal kcalPer100g,
    
    @DecimalMin(value = "0.01", inclusive = false)
    BigDecimal pieceWeightG,
    
    @Size(max = 1000)
    String description,

    /** Код позиции ЕМИСС; null/пустая строка — отвязать (цену ведёт человек). Сервис проверяет код по локальной копии. */
    @Size(max = 16)
    String emisCode,

    /** Картинка продукта: только http(s) или пусто; длина до 2048. */
    @Size(max = 2048)
    @Pattern(regexp = "^https?://\\S+$|^$",
            message = "imageUrl: только http(s)-ссылка или пусто")
    String imageUrl
) {
    /** PCS/PACK требуют pieceWeightG > 0: иначе конвертация в граммы возвращает null и ломается молча. */
    @AssertTrue(message = "Для единиц PCS и PACK нужен вес штуки (pieceWeightG > 0)")
    public boolean isPieceWeightValid() {
        if (unit != UnitOfMeasure.PCS && unit != UnitOfMeasure.PACK) {
            return true;
        }
        return pieceWeightG != null && pieceWeightG.signum() > 0;
    }
}
