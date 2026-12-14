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

    /**
     * Код позиции локального справочника ЕМИСС — «откуда брать цену» (V26).
     * {@code null}/пустая строка = отвязать (цену ведёт человек). Сервис проверяет,
     * что код есть в локальной копии: опечатка не должна молча ломать синхронизацию.
     */
    @Size(max = 16)
    String emisCode,

    /**
     * k968: картинка продукта — только http(s) или пусто. Длина ограничена 2048
     * (как колонка); {@code null}/пустая строка = без картинки, а не ошибка.
     */
    @Size(max = 2048)
    @Pattern(regexp = "^https?://\\S+$|^$",
            message = "imageUrl: только http(s)-ссылка или пусто")
    String imageUrl
) {
    /**
     * product-nomenclature п.1: «PCS/PACK ⇒ piece_weight_g > 0». Правило то же, что
     * в IngredientRequest, и не зависит от kcalPer100g: без веса штуки
     * UnitOfMeasure.gramsPerOne() возвращает null и конвертация шт→граммы ломается молча.
     */
    @AssertTrue(message = "Для единиц PCS и PACK нужен вес штуки (pieceWeightG > 0)")
    public boolean isPieceWeightValid() {
        if (unit != UnitOfMeasure.PCS && unit != UnitOfMeasure.PACK) {
            return true;
        }
        return pieceWeightG != null && pieceWeightG.signum() > 0;
    }
}
